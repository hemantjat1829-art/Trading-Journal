"""Trading Journal API backed by Neon Postgres and Clerk authentication.

Run locally with ``python -m uvicorn app:app --reload`` after configuring
DATABASE_URL, CLERK_PUBLISHABLE_KEY, CLERK_SECRET_KEY and
CLERK_AUTHORIZED_PARTIES. DATABASE_URL must be a TLS-enabled Neon URL.
"""
from __future__ import annotations

import datetime as dt
import io
import os
import secrets
from dataclasses import dataclass
from pathlib import Path
from typing import Callable
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import pandas as pd
from clerk_backend_api import AuthenticateRequestOptions, Clerk, authenticate_request
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Numeric, String, UniqueConstraint, create_engine, func, inspect, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker
from sqlalchemy.pool import StaticPool

from importer import DEFAULT_TZ, daily_stats, parse_quotex_csv, summary

load_dotenv()

MAX_UPLOAD_BYTES = 5_000_000
Money = Numeric(14, 2, asdecimal=False)


def utcnow() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    password_hash: Mapped[str] = mapped_column(String, nullable=False)
    email: Mapped[str] = mapped_column(String, unique=True)
    clerk_user_id: Mapped[str | None] = mapped_column(String, unique=True, nullable=True)
    quotex_trader_id: Mapped[str] = mapped_column(String, unique=True, nullable=False)
    timezone: Mapped[str] = mapped_column(String, default=DEFAULT_TZ, nullable=False)
    consented_at: Mapped[dt.datetime] = mapped_column(DateTime, nullable=False)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=utcnow, nullable=False)
    role: Mapped[str] = mapped_column(String(20), default="trader", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class ReferredTrader(Base):
    __tablename__ = "referred_traders"

    quotex_trader_id: Mapped[str] = mapped_column(String, primary_key=True)
    click_id: Mapped[str | None] = mapped_column(String, nullable=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=utcnow, nullable=False)


class Trade(Base):
    __tablename__ = "trades"
    __table_args__ = (UniqueConstraint("user_id", "external_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    external_id: Mapped[str] = mapped_column(String)
    account_type: Mapped[str] = mapped_column(String)
    currency: Mapped[str] = mapped_column(String(3))
    asset: Mapped[str] = mapped_column(String)
    is_otc: Mapped[bool] = mapped_column(Boolean)
    direction: Mapped[str] = mapped_column(String)
    amount: Mapped[float] = mapped_column(Money)
    profit: Mapped[float] = mapped_column(Money)
    result: Mapped[str] = mapped_column(String)
    payout_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    open_price: Mapped[float | None] = mapped_column(Float, nullable=True)
    close_price: Mapped[float | None] = mapped_column(Float, nullable=True)
    opened_at: Mapped[dt.datetime] = mapped_column(DateTime)
    closed_at: Mapped[dt.datetime] = mapped_column(DateTime)


class OnboardingIn(BaseModel):
    consent: bool
    timezone: str = Field(default=DEFAULT_TZ, max_length=64)


class TimezoneIn(BaseModel):
    timezone: str = Field(max_length=64)


class ReferredIn(BaseModel):
    trader_ids: list[str] = Field(max_length=5000)


class StatusIn(BaseModel):
    is_active: bool


@dataclass(frozen=True)
class ClerkIdentity:
    user_id: str
    email: str | None = None


def records(frame: pd.DataFrame) -> list[dict]:
    return frame.astype(object).where(frame.notna(), None).to_dict("records")


def check_filters(account_type: str, currency: str) -> tuple[str, str]:
    if account_type not in ("live", "demo"):
        raise HTTPException(422, "account_type must be live or demo")
    currency = currency.upper()
    if len(currency) != 3 or not currency.isalpha():
        raise HTTPException(422, "currency must be a 3-letter code")
    return account_type, currency


def valid_timezone(value: str) -> str:
    try:
        ZoneInfo(value)
    except (ZoneInfoNotFoundError, ValueError):
        raise HTTPException(422, "timezone must be a valid IANA timezone")
    return value


def normalise_database_url(url: str, *, allow_test_sqlite: bool) -> tuple[str, bool]:
    if url.startswith("postgresql://"):
        url = url.replace("postgresql://", "postgresql+psycopg://", 1)
    if url.startswith("postgresql+psycopg://"):
        parsed = make_url(url)
        if not parsed.host or not parsed.host.endswith(".neon.tech"):
            raise RuntimeError("DATABASE_URL must point to a Neon Postgres host (*.neon.tech)")
        if parsed.query.get("sslmode") not in {"require", "verify-ca", "verify-full"}:
            raise RuntimeError("Neon DATABASE_URL must include sslmode=require")
        return url, False
    if allow_test_sqlite and url.startswith("sqlite"):
        return url, True
    raise RuntimeError("DATABASE_URL must be a Neon Postgres connection URL; SQLite is test-only")


def create_app(
    database_url: str | None = None,
    *,
    clerk_authenticator: Callable[[Request], ClerkIdentity] | None = None,
    allow_test_sqlite: bool = False,
) -> FastAPI:
    raw_url = database_url or os.environ.get("DATABASE_URL")
    if not raw_url:
        raise RuntimeError("DATABASE_URL is required and must be the Neon Postgres URL")
    is_test = allow_test_sqlite or os.environ.get("APP_ENV") == "test"
    url, is_sqlite = normalise_database_url(raw_url, allow_test_sqlite=is_test)

    engine_options: dict = {"pool_pre_ping": True}
    if is_sqlite:
        engine_options["connect_args"] = {"check_same_thread": False}
        if url in ("sqlite://", "sqlite:///:memory:"):
            engine_options["poolclass"] = StaticPool
    else:
        engine_options.update(pool_recycle=300, pool_size=5, max_overflow=5)
    engine = create_engine(url, **engine_options)
    # Never create or alter production tables automatically.
    # Test databases may create their own isolated schema.
    if is_test:
        Base.metadata.create_all(engine)

    make_session = sessionmaker(engine, expire_on_commit=False)
    clerk_secret = os.environ.get("CLERK_SECRET_KEY")
    clerk_jwt_key = os.environ.get("CLERK_JWT_KEY")
    clerk_publishable_key = os.environ.get("CLERK_PUBLISHABLE_KEY")
    authorized_parties = [value.strip() for value in os.environ.get("CLERK_AUTHORIZED_PARTIES", "").split(",") if value.strip()]
    if not is_test and (not clerk_secret or not clerk_publishable_key or not authorized_parties):
        raise RuntimeError("CLERK_SECRET_KEY, CLERK_PUBLISHABLE_KEY and CLERK_AUTHORIZED_PARTIES are required")
    bootstrap_admin_id = os.environ.get("BOOTSTRAP_ADMIN_CLERK_USER_ID")

    app = FastAPI(title="Trading Journal", version="2.0.0")
    app.mount("/static", StaticFiles(directory=Path(__file__).parent / "static"), name="static")
    origins = [value.strip() for value in os.environ.get("CORS_ORIGINS", "").split(",") if value.strip()]
    if origins:
        app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST", "PATCH"], allow_headers=["Authorization", "Content-Type", "X-Admin-Token"])

    def get_db():
        with make_session() as db:
            yield db

    def default_clerk_authenticator(request: Request) -> ClerkIdentity:
        if not clerk_secret:
            raise HTTPException(503, "clerk_not_configured")
        state = authenticate_request(request, AuthenticateRequestOptions(secret_key=clerk_secret, jwt_key=clerk_jwt_key, authorized_parties=authorized_parties, accepts_token=["session_token"]))
        if not state.is_signed_in or not state.payload or not isinstance(state.payload.get("sub"), str):
            raise HTTPException(401, "not_authenticated")
        email = state.payload.get("email")
        return ClerkIdentity(state.payload["sub"], email if isinstance(email, str) else None)

    authenticate_clerk = clerk_authenticator or default_clerk_authenticator

    def clerk_email(identity: ClerkIdentity) -> str:
        if not clerk_secret:
            raise HTTPException(503, "clerk_not_configured")

        try:
            with Clerk(bearer_auth=clerk_secret, timeout_ms=5_000) as clerk:
                clerk_user = clerk.users.get(user_id=identity.user_id)
        except Exception as exc:
            raise HTTPException(503, "clerk_user_lookup_failed") from exc

        primary_email = next(
            (
                item for item in clerk_user.email_addresses
                if item.id == clerk_user.primary_email_address_id
            ),
            None,
        )

        if primary_email is None:
            raise HTTPException(422, "clerk_account_missing_email")

        verification = primary_email.verification
        status = getattr(verification, "status", None)
        status = getattr(status, "value", status)

        if status != "verified":
            raise HTTPException(403, "clerk_email_not_verified")

        return primary_email.email_address.lower()

    def current_identity(request: Request) -> ClerkIdentity:
        return authenticate_clerk(request)

    def current_user(identity: ClerkIdentity = Depends(current_identity), db: Session = Depends(get_db)) -> User:
        user = db.scalar(select(User).where(User.clerk_user_id == identity.user_id))
        if user is None:
            raise HTTPException(404, "profile_not_created")
        if not user.is_active:
            raise HTTPException(403, "account_suspended")
        return user

    def is_verified(db: Session, user: User) -> bool:
        return bool(user.quotex_trader_id and db.get(ReferredTrader, user.quotex_trader_id) is not None)

    def verified_user(user: User = Depends(current_user), db: Session = Depends(get_db)) -> User:
        if not is_verified(db, user):
            raise HTTPException(403, "not_referred")
        return user

    def admin_user(user: User = Depends(current_user)) -> User:
        if user.role != "admin":
            raise HTTPException(403, "admin_required")
        return user

    def load_trades(db: Session, user: User, account_type: str, currency: str) -> pd.DataFrame:
        rows = db.scalars(select(Trade).where(Trade.user_id == user.id, Trade.account_type == account_type, Trade.currency == currency)).all()
        columns = ["external_id", "asset", "is_otc", "direction", "amount", "profit", "result", "account_type", "currency", "opened_at", "closed_at"]
        frame = pd.DataFrame([{column: getattr(row, column) for column in columns} for row in rows], columns=columns)
        for column in ("opened_at", "closed_at"):
            frame[column] = pd.to_datetime(frame[column], utc=True)
        return frame

    @app.get("/", include_in_schema=False)
    def home():
        return FileResponse(Path(__file__).parent / "static" / "react" / "index.html")

    @app.get("/admin", include_in_schema=False)
    def admin_page():
        return FileResponse(Path(__file__).parent / "static" / "admin.html")

    @app.get("/leaderboard", include_in_schema=False)
    def leaderboard_page():
        return FileResponse(Path(__file__).parent / "static" / "leaderboard.html")

    @app.get("/api/config")
    def public_config():
        if not clerk_publishable_key:
            raise HTTPException(503, "clerk_not_configured")
        return {"clerk_publishable_key": clerk_publishable_key, "leaderboard_timezone": DEFAULT_TZ}

    @app.get("/api/health/db")
    def database_health(db: Session = Depends(get_db)):
        try:
            db.execute(text("SELECT 1"))
        except Exception as exc:
            raise HTTPException(503, "database_unavailable") from exc
        return {"ok": True}

    @app.post("/api/onboarding", status_code=201)
    def onboarding(body: OnboardingIn, identity: ClerkIdentity = Depends(current_identity), db: Session = Depends(get_db)):
        if not body.consent:
            raise HTTPException(422, "consent_required")
        timezone = valid_timezone(body.timezone)
        user = db.scalar(select(User).where(User.clerk_user_id == identity.user_id))
        if user:
            return {"created": False, "email": user.email}
        email = clerk_email(identity)
        legacy_user = db.scalar(select(User).where(User.email == email, User.clerk_user_id.is_(None)))
        if legacy_user is None:
            raise HTTPException(404, "legacy_account_not_found")

        legacy_user.clerk_user_id = identity.user_id
        legacy_user.timezone = timezone
        legacy_user.consented_at = legacy_user.consented_at or utcnow()
        user = legacy_user
        try:
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            raise HTTPException(409, "profile_already_exists") from exc
        return {"created": True, "email": user.email}

    @app.get("/api/me")
    def me(user: User = Depends(current_user), db: Session = Depends(get_db)):
        return {"email": user.email, "quotex_trader_id": user.quotex_trader_id, "timezone": user.timezone, "verified": is_verified(db, user), "role": user.role, "is_active": user.is_active}

    @app.patch("/api/me/timezone")
    def set_timezone(body: TimezoneIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
        user.timezone = valid_timezone(body.timezone)
        db.commit()
        return {"timezone": user.timezone}

    @app.post("/api/uploads")
    async def upload(file: UploadFile = File(...), account_type: str = Form(...), currency: str = Form("INR"), user: User = Depends(verified_user), db: Session = Depends(get_db)):
        account_type, currency = check_filters(account_type, currency)
        data = await file.read(MAX_UPLOAD_BYTES + 1)
        if len(data) > MAX_UPLOAD_BYTES:
            raise HTTPException(413, "file_too_large")
        try:
            frame, warnings = parse_quotex_csv(io.BytesIO(data), account_type, currency, user.timezone)
        except ValueError as exc:
            detail = str(exc) if type(exc).__name__ == "ImportProblem" else "Could not read this file as a Quotex CSV export"
            raise HTTPException(400, detail) from exc
        existing = set(db.scalars(select(Trade.external_id).where(Trade.user_id == user.id)))
        new = frame[~frame["external_id"].isin(existing)].copy()
        for column in ("opened_at", "closed_at"):
            new[column] = new[column].dt.tz_localize(None)
        try:
            db.add_all([Trade(user_id=user.id, **row) for row in records(new)])
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            raise HTTPException(409, "another_upload_in_progress") from exc
        return {"trades_in_file": len(frame), "new": len(new), "already_had": len(frame) - len(new), "warnings": warnings}

    @app.get("/api/stats/daily")
    def stats_daily(account_type: str = "live", currency: str = "INR", start: str | None = None, end: str | None = None, user: User = Depends(verified_user), db: Session = Depends(get_db)):
        account_type, currency = check_filters(account_type, currency)
        try:
            for date_value in (start, end):
                if date_value:
                    dt.date.fromisoformat(date_value)
        except ValueError as exc:
            raise HTTPException(422, "start and end must be YYYY-MM-DD") from exc
        frame = load_trades(db, user, account_type, currency)
        if frame.empty:
            return []
        output = daily_stats(frame, user.timezone)
        output["day"] = output["day"].astype(str)
        if start:
            output = output[output["day"] >= start]
        if end:
            output = output[output["day"] <= end]
        return records(output.drop(columns=["account_type", "currency"]))

    @app.get("/api/stats/summary")
    def stats_summary(account_type: str = "live", currency: str = "INR", user: User = Depends(verified_user), db: Session = Depends(get_db)):
        account_type, currency = check_filters(account_type, currency)
        frame = load_trades(db, user, account_type, currency)
        return summary(frame) if not frame.empty else {"trades": 0, "wins": 0, "losses": 0, "draws": 0, "accuracy_pct": None, "distinct_entries": 0, "entry_accuracy_pct": None, "net_pnl": 0, "staked": 0}

    @app.get("/api/stats/pairs")
    def stats_pairs(account_type: str = "live", currency: str = "INR", user: User = Depends(verified_user), db: Session = Depends(get_db)):
        account_type, currency = check_filters(account_type, currency)
        frame = load_trades(db, user, account_type, currency)
        if frame.empty:
            return {"pairs": [], "market_breakdown": []}
        work = frame.copy()
        work["asset"] = work["asset"].fillna("Unknown").astype(str).str.strip()
        work["profit"] = pd.to_numeric(work["profit"], errors="coerce").fillna(0)
        work["is_otc"] = work["is_otc"].fillna(False).astype(bool)

        def metrics(group: pd.DataFrame) -> dict:
            wins = int((group.profit > 0).sum())
            losses = int((group.profit < 0).sum())
            trades = len(group)
            pnl = round(float(group.profit.sum()), 2)
            decided = wins + losses
            return {"pnl": pnl, "net_pnl": pnl, "trades": trades, "wins": wins, "losses": losses, "draws": int((group.profit == 0).sum()), "accuracy_pct": round(100 * wins / decided, 2) if decided else None, "avg_pnl": round(pnl / trades, 2) if trades else 0}

        pairs: list[dict] = []
        markets: list[dict] = []
        for asset, group in work.groupby("asset", dropna=False):
            pairs.append({"pair": str(asset), **metrics(group)})
            for is_otc, label in ((True, "OTC"), (False, "Regular")):
                market_group = group[group.is_otc == is_otc]
                if not market_group.empty:
                    markets.append({"pair": str(asset), "market": label, **metrics(market_group)})
        return {"pairs": sorted(pairs, key=lambda item: item["pnl"], reverse=True), "market_breakdown": markets}

    @app.get("/api/leaderboard/daily")
    def public_daily_leaderboard(day: str | None = None, account_type: str = "live", currency: str = "INR", db: Session = Depends(get_db)):
        account_type, currency = check_filters(account_type, currency)
        try:
            target = dt.date.fromisoformat(day) if day else dt.datetime.now(ZoneInfo(DEFAULT_TZ)).date()
        except ValueError as exc:
            raise HTTPException(422, "day must be YYYY-MM-DD") from exc
        users = db.scalars(select(User).join(ReferredTrader, ReferredTrader.quotex_trader_id == User.quotex_trader_id).where(User.is_active.is_(True))).all()
        rows = []
        for user in users:
            trades = db.scalars(select(Trade).where(Trade.user_id == user.id, Trade.account_type == account_type, Trade.currency == currency)).all()
            todays = [trade for trade in trades if trade.closed_at.replace(tzinfo=dt.timezone.utc).astimezone(ZoneInfo(user.timezone)).date() == target]
            if not todays:
                continue
            pnl = round(sum(float(trade.profit or 0) for trade in todays), 2)
            rows.append({"user_id": user.id, "trader": f"Trader-{str(user.id).zfill(4)[-4:]}", "trades": len(todays), "wins": sum(trade.profit > 0 for trade in todays), "losses": sum(trade.profit < 0 for trade in todays), "net_pnl": pnl, "currency": currency})
        rows.sort(key=lambda item: (-item["net_pnl"], item["user_id"]))
        return {"day": target.isoformat(), "period": "daily", "ranking": "net_pnl", "account_type": account_type, "currency": currency, "leaderboard": [{"rank": index + 1, **{key: value for key, value in row.items() if key != "user_id"}} for index, row in enumerate(rows)]}

    @app.get("/api/admin/overview")
    def admin_overview(admin: User = Depends(admin_user), db: Session = Depends(get_db)):
        users = db.scalars(select(User)).all()
        referred = db.scalar(select(func.count()).select_from(ReferredTrader)) or 0
        trade_count = db.scalar(select(func.count()).select_from(Trade)) or 0
        live_pnl = db.scalar(select(func.coalesce(func.sum(Trade.profit), 0)).where(Trade.account_type == "live")) or 0
        verified_count = db.scalar(select(func.count()).select_from(User).join(ReferredTrader, ReferredTrader.quotex_trader_id == User.quotex_trader_id)) or 0
        pending_count = 0
        return {"users": len(users), "verified_users": verified_count, "active_users": sum(user.is_active for user in users), "referred_ids": referred, "trade_count": trade_count, "pending_verifications": pending_count, "network_net_pnl": round(float(live_pnl), 2)}

    @app.get("/api/admin/users")
    def admin_users(q: str | None = None, admin: User = Depends(admin_user), db: Session = Depends(get_db)):
        statement = select(User).order_by(User.created_at.desc())
        if q:
            statement = statement.where((User.email.ilike(f"%{q}%")) | (User.quotex_trader_id.ilike(f"%{q}%")))
        users = db.scalars(statement).all()
        result = []
        for user in users:
            trade_count = db.scalar(select(func.count()).select_from(Trade).where(Trade.user_id == user.id)) or 0
            net_pnl = db.scalar(select(func.coalesce(func.sum(Trade.profit), 0)).where(Trade.user_id == user.id, Trade.account_type == "live")) or 0
            result.append({"id": user.id, "email": user.email, "quotex_trader_id": user.quotex_trader_id, "verified": is_verified(db, user), "role": user.role, "is_active": user.is_active, "created_at": user.created_at.isoformat(), "trade_count": trade_count, "net_pnl": round(float(net_pnl), 2)})
        return result

    @app.patch("/api/admin/users/{user_id}/status")
    def set_user_status(user_id: int, body: StatusIn, admin: User = Depends(admin_user), db: Session = Depends(get_db)):
        target = db.get(User, user_id)
        if not target:
            raise HTTPException(404, "user_not_found")
        if target.id == admin.id and not body.is_active:
            raise HTTPException(400, "cannot_suspend_yourself")
        target.is_active = body.is_active
        db.commit()
        return {"id": target.id, "is_active": target.is_active}

    @app.post("/api/admin/referred-traders")
    def add_referred(
        body: ReferredIn,
        request: Request,
        x_admin_token: str | None = Header(default=None, alias="X-Admin-Token"),
        db: Session = Depends(get_db),
    ):
        configured_admin_token = os.environ.get("ADMIN_TOKEN", "")
        if x_admin_token is not None:
            if not configured_admin_token or not secrets.compare_digest(x_admin_token, configured_admin_token):
                raise HTTPException(401, "invalid_admin_token")
        else:
            identity = authenticate_clerk(request)
            admin = db.scalar(select(User).where(User.clerk_user_id == identity.user_id))
            if admin is None or not admin.is_active or admin.role != "admin":
                raise HTTPException(403, "admin_required")

        ids = {value.strip() for value in body.trader_ids if value.strip()}
        if any(not value.isascii() or not value.isdecimal() or not 4 <= len(value) <= 15 for value in ids):
            raise HTTPException(422, "trader_ids must contain 4 to 15 ASCII digits")
        existing = set(db.scalars(select(ReferredTrader.quotex_trader_id).where(ReferredTrader.quotex_trader_id.in_(ids)))) if ids else set()
        db.add_all([ReferredTrader(quotex_trader_id=value) for value in ids - existing])
        db.commit()
        return {"added": len(ids - existing), "already_present": len(existing)}

    @app.get("/admin-dashboard", include_in_schema=False)
    @app.get("/admin-dashboard/{path:path}", include_in_schema=False)
    @app.get("/login", include_in_schema=False)
    @app.get("/signup", include_in_schema=False)
    @app.get("/analytics", include_in_schema=False)
    @app.get("/history", include_in_schema=False)
    @app.get("/import", include_in_schema=False)
    def react_page():
        return FileResponse(Path(__file__).parent / "static" / "react" / "index.html")
    return app


app = create_app()
