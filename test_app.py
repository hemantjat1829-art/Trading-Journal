import os

import pytest
from fastapi import HTTPException, Request
from fastapi.testclient import TestClient

# Ensure importing the module-level ASGI app never reaches the configured Neon database.
os.environ["APP_ENV"] = "test"
os.environ["DATABASE_URL"] = "sqlite://"
os.environ["CLERK_SECRET_KEY"] = "test-secret"

from app import ClerkIdentity, create_app

HEADER = '"Info","Profit","ID","Open time","Open Price","Close Time","Close Price","Type","Amount","Income"\n'


def csv_file(*trades):
    body = "".join(
        f'"NZD/JPY (OTC)","85%","{trade_id}","2026-11-03 11:24:02","89.477","2026-11-03 11:26:00",'
        f'"89.458","Down","200","{income}"\n'
        for trade_id, income in trades
    )
    return {"file": ("export.csv", (HEADER + body).encode(), "text/csv")}


def fake_clerk_identity(request: Request) -> ClerkIdentity:
    user_id = request.headers.get("X-Test-Clerk-User")
    if not user_id:
        raise HTTPException(401, "not_authenticated")
    return ClerkIdentity(user_id=user_id, email=f"{user_id}@example.com")


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("BOOTSTRAP_ADMIN_CLERK_USER_ID", "admin")
    return TestClient(create_app("sqlite://", clerk_authenticator=fake_clerk_identity, allow_test_sqlite=True))


def auth(user_id: str):
    return {"X-Test-Clerk-User": user_id}


def onboard(client, user_id="trader", consent=True, timezone="Asia/Kolkata"):
    return client.post("/api/onboarding", json={"consent": consent, "timezone": timezone}, headers=auth(user_id))


def upload(client, user_id, *trades, account_type="live"):
    return client.post("/api/uploads", files=csv_file(*trades), data={"account_type": account_type}, headers=auth(user_id))


def verify_user(client, user_id="trader", trader_id="94391218"):
    onboard(client, "admin")
    onboard(client, user_id)
    assert client.post("/api/admin/referred-traders", json={"trader_ids": [trader_id]}, headers=auth("admin")).status_code == 200
    assert client.post("/api/verification-requests", json={"quotex_trader_id": trader_id}, headers=auth(user_id)).status_code == 202
    request_id = client.get("/api/admin/verification-requests", headers=auth("admin")).json()[0]["id"]
    assert client.post(f"/api/admin/verification-requests/{request_id}/approve", headers=auth("admin")).status_code == 200


def test_clerk_authentication_and_onboarding(client):
    assert client.get("/api/me").status_code == 401
    assert onboard(client, consent=False).status_code == 422
    assert onboard(client).status_code == 201
    me = client.get("/api/me", headers=auth("trader")).json()
    assert me["email"] == "trader@example.com"
    assert me["verified"] is False
    assert client.post("/api/login", json={}).status_code == 404


def test_user_cannot_self_verify_with_a_referred_id(client):
    onboard(client, "admin")
    onboard(client, "trader")
    client.post("/api/admin/referred-traders", json={"trader_ids": ["94391218"]}, headers=auth("admin"))
    assert client.post("/api/verification-requests", json={"quotex_trader_id": "94391218"}, headers=auth("trader")).status_code == 202
    assert upload(client, "trader", ("t1", 370)).status_code == 403
    assert client.get("/api/me", headers=auth("trader")).json()["verified"] is False


def test_admin_approval_verifies_trader_then_upload_works(client):
    verify_user(client)
    out = upload(client, "trader", ("t1", 370), ("t2", 0), ("t3", 200)).json()
    assert (out["trades_in_file"], out["new"], out["already_had"]) == (3, 3, 0)


def test_reupload_adds_nothing(client):
    verify_user(client)
    upload(client, "trader", ("t1", 370), ("t2", 0))
    out = upload(client, "trader", ("t1", 370), ("t2", 0), ("t3", 370)).json()
    assert (out["new"], out["already_had"]) == (1, 2)


def test_daily_stats_and_summary(client):
    verify_user(client)
    upload(client, "trader", ("t1", 370), ("t2", 0), ("t3", 200))
    day = client.get("/api/stats/daily", headers=auth("trader")).json()
    assert day == [{"day": "2026-11-03", "trades": 3, "wins": 1, "losses": 1, "pnl": -30.0, "staked": 600.0, "accuracy_pct": 50.0}]
    assert client.get("/api/stats/daily?start=2026-11-04", headers=auth("trader")).json() == []
    report = client.get("/api/stats/summary", headers=auth("trader")).json()
    assert (report["trades"], report["draws"], report["net_pnl"]) == (3, 1, -30.0)


def test_demo_and_live_are_kept_apart_with_a_complete_zero_summary(client):
    verify_user(client)
    upload(client, "trader", ("t1", 370), account_type="demo")
    live = client.get("/api/stats/summary?account_type=live", headers=auth("trader")).json()
    assert live == {"trades": 0, "wins": 0, "losses": 0, "draws": 0, "accuracy_pct": None, "distinct_entries": 0, "entry_accuracy_pct": None, "net_pnl": 0, "staked": 0}
    assert client.get("/api/stats/summary?account_type=demo", headers=auth("trader")).json()["trades"] == 1


def test_users_cannot_see_each_others_trades(client):
    verify_user(client, "trader-a", "94391218")
    verify_user(client, "trader-b", "55512345")
    upload(client, "trader-a", ("t1", 370))
    upload(client, "trader-b", ("t1", 0))
    assert client.get("/api/stats/summary", headers=auth("trader-a")).json()["net_pnl"] == 170.0
    assert client.get("/api/stats/summary", headers=auth("trader-b")).json()["net_pnl"] == -200.0


def test_admin_endpoints_require_an_administrator(client):
    onboard(client, "trader")
    assert client.post("/api/admin/referred-traders", json={"trader_ids": ["94391218"]}, headers=auth("trader")).status_code == 403
    assert client.post("/api/admin/referred-traders", json={"trader_ids": ["bad"]}, headers=auth("admin")).status_code == 404


def test_bad_file_gives_400(client):
    verify_user(client)
    bad = client.post("/api/uploads", files={"file": ("x.csv", b"a,b\n1,2\n", "text/csv")}, data={"account_type": "live"}, headers=auth("trader"))
    assert bad.status_code == 400 and "Quotex" in bad.json()["detail"]


def test_timezone_is_validated_and_database_health_does_not_disclose_details(client):
    assert onboard(client, timezone="not/a-timezone").status_code == 422
    assert client.get("/api/health/db").json() == {"ok": True}
