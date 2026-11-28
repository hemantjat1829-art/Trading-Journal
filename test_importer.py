import io

import pytest

from importer import ImportProblem, daily_stats, parse_quotex_csv, summary

HEADER = '"Info","Profit","ID","Open time","Open Price","Close Time","Close Price","Type","Amount","Income"\n'


def rows(*lines):
    return io.StringIO(HEADER + "\n".join(lines) + "\n")


def row(index, income, amount=200, pay="85%", opened="2026-11-03 11:24:02", closed="2026-11-03 11:26:00", asset="NZD/JPY (OTC)", kind="Down"):
    return f'"{asset}","{pay}","id-{index}","{opened}","89.477","{closed}","89.458","{kind}","{amount}","{income}"'


def parse(*lines, **kwargs):
    return parse_quotex_csv(rows(*lines), kwargs.pop("account_type", "live"), **kwargs)


def test_net_profit_is_income_minus_stake():
    trades, _ = parse(row(1, 370), row(2, 0))
    assert list(trades["profit"]) == [170, -200]
    assert list(trades["result"]) == ["win", "loss"]


def test_identical_simultaneous_trades_are_all_kept():
    trades, warnings = parse(*[row(index, 370) for index in range(4)])
    assert len(trades) == 4 and not warnings


def test_repeated_trade_ids_inside_a_file_are_dropped():
    trades, warnings = parse(row(1, 370), row(1, 370))
    assert len(trades) == 1 and "repeated" in warnings[0]


def test_wrong_file_is_rejected():
    with pytest.raises(ImportProblem):
        parse_quotex_csv(io.StringIO("a,b\n1,2\n"), "live")


def test_invalid_rows_cannot_manipulate_profit_or_leaderboards():
    trades, warnings = parse(row(1, 0, amount=-200), row(2, "inf"), row(3, 370, asset=""), row(4, 370))
    assert list(trades["external_id"]) == ["id-4"]
    assert "Skipped 3 invalid" in warnings[0]


def test_otc_flag_and_asset_name():
    trades, _ = parse(row(1, 370), row(2, 370, asset="EUR/USD"))
    assert list(trades["asset"]) == ["NZD/JPY", "EUR/USD"] and list(trades["is_otc"]) == [True, False]


def test_timestamps_are_converted_from_platform_timezone_to_utc():
    trades, _ = parse(row(1, 370), source_tz="Asia/Kolkata")
    assert str(trades["opened_at"][0]) == "2026-11-03 05:54:02+00:00"


def test_day_boundary_uses_the_users_timezone():
    trades, _ = parse(row(1, 370, opened="2026-11-04 00:08:00", closed="2026-11-04 00:10:00"))
    assert str(daily_stats(trades, "Asia/Kolkata")["day"][0]) == "2026-11-04"
    assert str(daily_stats(trades, "UTC")["day"][0]) == "2026-11-03"


def test_draws_are_not_counted_as_wins_or_losses():
    trades, _ = parse(row(1, 370), row(2, 200), row(3, 0))
    report = summary(trades)
    assert (report["wins"], report["draws"], report["losses"], report["accuracy_pct"]) == (1, 1, 1, 50.0)


def test_entry_accuracy_collapses_identical_trades():
    trades, _ = parse(*[row(index, 370) for index in range(4)], row(9, 0, opened="2026-11-03 12:00:00", closed="2026-11-03 12:02:00"))
    report = summary(trades)
    assert report["accuracy_pct"] == 80.0 and report["entry_accuracy_pct"] == 50.0


def test_bad_account_type_rejected():
    with pytest.raises(ImportProblem):
        parse(row(1, 370), account_type="paper")


def test_default_timezone_is_ist():
    trades, _ = parse(row(1, 370))
    assert str(trades["opened_at"][0]) == "2026-11-03 05:54:02+00:00"
