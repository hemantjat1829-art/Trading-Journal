"""Quotex CSV importer and trading analytics."""
from __future__ import annotations

import sys

import numpy as np
import pandas as pd

EXPECTED = ["Info", "Profit", "ID", "Open time", "Open Price", "Close Time", "Close Price", "Type", "Amount", "Income"]
DEFAULT_TZ = "Asia/Kolkata"


class ImportProblem(ValueError):
    """The supplied file cannot be safely interpreted as a Quotex CSV export."""


def parse_quotex_csv(source, account_type: str, currency: str = "INR", source_tz: str = DEFAULT_TZ):
    if account_type not in ("live", "demo"):
        raise ImportProblem("account_type must be 'live' or 'demo'")
    raw = pd.read_csv(source, dtype=str)
    raw.columns = [column.strip() for column in raw.columns]
    missing = [column for column in EXPECTED if column not in raw.columns]
    if missing:
        raise ImportProblem(f"This does not look like a Quotex trade-history export; missing: {missing}")

    def when(column: str):
        parsed = pd.to_datetime(raw[column], format="%Y-%m-%d %H:%M:%S", errors="coerce")
        return parsed.dt.tz_localize(source_tz, ambiguous="NaT", nonexistent="NaT").dt.tz_convert("UTC")

    info = raw["Info"].fillna("").str.strip()
    frame = pd.DataFrame({
        "external_id": raw["ID"].fillna("").str.strip(),
        "asset": info.str.replace(r"\s*\(OTC\)\s*$", "", regex=True).str.strip(),
        "is_otc": info.str.contains(r"\(OTC\)", regex=True, na=False),
        "payout_pct": pd.to_numeric(raw["Profit"].fillna("").str.rstrip("%"), errors="coerce"),
        "direction": raw["Type"].fillna("").str.strip().str.lower().map({"up": "up", "down": "down"}),
        "amount": pd.to_numeric(raw["Amount"], errors="coerce"),
        "returned": pd.to_numeric(raw["Income"], errors="coerce"),
        "open_price": pd.to_numeric(raw["Open Price"], errors="coerce"),
        "close_price": pd.to_numeric(raw["Close Price"], errors="coerce"),
        "opened_at": when("Open time"),
        "closed_at": when("Close Time"),
    })

    finite_money = np.isfinite(frame["amount"]) & np.isfinite(frame["returned"])
    valid_payout = frame["payout_pct"].isna() | (np.isfinite(frame["payout_pct"]) & frame["payout_pct"].between(0, 100))
    valid_prices = (frame["open_price"].isna() | np.isfinite(frame["open_price"])) & (frame["close_price"].isna() | np.isfinite(frame["close_price"]))
    invalid = (
        frame[["direction", "opened_at", "closed_at"]].isna().any(axis=1)
        | frame["external_id"].eq("")
        | frame["asset"].eq("")
        | ~finite_money
        | (frame["amount"] <= 0)
        | (frame["returned"] < 0)
        | ~valid_payout
        | ~valid_prices
        | (frame["closed_at"] < frame["opened_at"])
    )
    warnings: list[str] = []
    if invalid.any():
        lines = ", ".join(str(index + 2) for index in frame.index[invalid][:10])
        warnings.append(f"Skipped {int(invalid.sum())} invalid row(s) (file lines {lines})")
        frame = frame[~invalid]
    duplicate = frame.duplicated("external_id")
    if duplicate.any():
        warnings.append(f"Ignored {int(duplicate.sum())} repeated trade ID(s) inside the file")
        frame = frame[~duplicate]

    frame["profit"] = frame["returned"] - frame["amount"]
    frame["result"] = pd.cut(frame["profit"], [-float("inf"), -1e-9, 1e-9, float("inf")], labels=["loss", "draw", "win"]).astype(str)
    frame["account_type"], frame["currency"] = account_type, currency
    return frame.drop(columns="returned").reset_index(drop=True), warnings


def daily_stats(trades: pd.DataFrame, tz: str = DEFAULT_TZ) -> pd.DataFrame:
    grouped = trades.assign(day=trades["closed_at"].dt.tz_convert(tz).dt.date).groupby(["account_type", "currency", "day"]).agg(
        trades=("external_id", "count"), wins=("result", lambda values: int((values == "win").sum())), losses=("result", lambda values: int((values == "loss").sum())), pnl=("profit", "sum"), staked=("amount", "sum")
    ).reset_index()
    decided = (grouped["wins"] + grouped["losses"]).where(lambda values: values > 0)
    grouped["accuracy_pct"] = (100 * grouped["wins"] / decided).round(1)
    return grouped


def summary(trades: pd.DataFrame) -> dict:
    decided = trades[trades["result"] != "draw"]
    entries = trades.groupby(["asset", "direction", "opened_at"])["profit"].sum()
    decided_entries = entries[entries != 0]
    percentage = lambda numerator, denominator: round(100 * float(numerator) / denominator, 1) if denominator else None
    return {"trades": len(trades), "wins": int((trades["result"] == "win").sum()), "losses": int((trades["result"] == "loss").sum()), "draws": int((trades["result"] == "draw").sum()), "accuracy_pct": percentage((decided["result"] == "win").sum(), len(decided)), "distinct_entries": len(entries), "entry_accuracy_pct": percentage((decided_entries > 0).sum(), len(decided_entries)), "net_pnl": float(trades["profit"].sum()), "staked": float(trades["amount"].sum())}


if __name__ == "__main__":
    path, account = sys.argv[1], sys.argv[2]
    currency = sys.argv[3] if len(sys.argv) > 3 else "INR"
    timezone = sys.argv[4] if len(sys.argv) > 4 else DEFAULT_TZ
    trades, warnings = parse_quotex_csv(path, account, currency, timezone)
    print("warnings:", warnings or "none")
    print(summary(trades))
    print(daily_stats(trades, timezone).to_string(index=False))
