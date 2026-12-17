import json
from datetime import datetime, timedelta

import pytest
from frost_agent import clients, pipeline, scheduler


@pytest.fixture(autouse=True)
def isolated(tmp_path, monkeypatch):
    monkeypatch.setenv("FG_LOCAL_DIR", str(tmp_path))
    monkeypatch.setenv("FG_MODE", "local")
    monkeypatch.setenv("FG_NOTIFY_CHANNEL", "outbox")
    monkeypatch.delenv("FG_FIELDS_TABLE", raising=False)
    return tmp_path


class FakeClock:
    def __init__(self, start: datetime):
        self.now = start

    def __call__(self) -> datetime:
        return self.now

    def sleep(self, seconds: float) -> None:
        self.now += timedelta(seconds=seconds)


def make_field(**overrides) -> dict:
    data = {
        "child_name": "Aarav",
        "parent_name": "Papa",
        "crop": "mustard",
        "stage": "flowering",
        "lat": 26.2,
        "lon": 78.1,
    }
    data.update(overrides)
    return clients.create_field(data)


def outbox_kinds(tmp_path):
    return sorted(p.name.split("-")[-1] for p in (tmp_path / "outbox").glob("*.json"))


def test_list_fields_returns_registered_fields():
    first, second = make_field(), make_field(crop="wheat", stage="tillering")
    ids = {field["field_id"] for field in clients.list_fields()}
    assert ids == {first["field_id"], second["field_id"]}


def test_mild_field_is_never_rechecked(isolated):
    make_field()
    events = scheduler.run_nightly(scenario="mild", once=True)
    assert [(e["phase"], e["decision"]) for e in events] == [("evening", "ignore")]


def test_borderline_field_is_rechecked_once_then_alerts(isolated, tmp_path, capsys):
    field = make_field()
    events = scheduler.run_nightly(scenario="borderline", once=True)
    assert [(e["field_id"], e["phase"], e["decision"]) for e in events] == [
        (field["field_id"], "evening", "recheck"),
        (field["field_id"], "recheck", "alert"),
    ]
    assert outbox_kinds(tmp_path) == ["alert.json", "escalation.json"]
    printed = [json.loads(line) for line in capsys.readouterr().out.splitlines()]
    assert [line["decision"] for line in printed] == ["recheck", "alert"]
    assert all({"field_id", "phase", "decision", "timestamp"} <= set(line) for line in printed)


def test_frost_field_alerts_in_the_evening_and_is_not_rechecked(isolated):
    make_field()
    events = scheduler.run_nightly(scenario="frost", once=True)
    assert [(e["phase"], e["decision"]) for e in events] == [("evening", "alert")]


def test_exception_in_one_field_does_not_stop_the_others(isolated, monkeypatch):
    bad = make_field()
    good = make_field(crop="wheat", stage="tillering")
    real_run_check = pipeline.run_check

    def flaky_run_check(field, *args, **kwargs):
        if field["field_id"] == bad["field_id"]:
            raise RuntimeError("boom")
        return real_run_check(field, *args, **kwargs)

    monkeypatch.setattr(pipeline, "run_check", flaky_run_check)
    events = scheduler.run_nightly(scenario="mild", once=True)
    by_field = {event["field_id"]: event for event in events}
    assert by_field[bad["field_id"]]["decision"] == "error"
    assert "boom" in by_field[bad["field_id"]]["error"]
    assert by_field[good["field_id"]]["decision"] == "ignore"


def test_waits_for_evening_and_recheck_times(isolated):
    make_field()
    clock = FakeClock(datetime(2026, 1, 10, 16, 0))
    events = scheduler.run_nightly(
        evening="17:00",
        recheck="22:00",
        scenario="borderline",
        wait_seconds=0,
        once=False,
        now_fn=clock,
        sleep_fn=clock.sleep,
    )
    assert clock.now == datetime(2026, 1, 10, 22, 0)
    assert [event["timestamp"] for event in events] == [
        "2026-01-10T17:00:00",
        "2026-01-10T22:00:00",
    ]
    assert [event["decision"] for event in events] == ["recheck", "alert"]


def test_wait_until_returns_after_a_late_wake_up():
    clock = FakeClock(datetime(2026, 1, 10, 16, 0))
    calls: list[float] = []

    def late_sleep(seconds: float) -> None:
        calls.append(seconds)
        clock.now += timedelta(seconds=seconds + 1)

    scheduler._wait_until(datetime.strptime("17:00", "%H:%M").time(), clock, late_sleep)
    assert len(calls) == 1
    assert clock.now >= datetime(2026, 1, 10, 17, 0)
