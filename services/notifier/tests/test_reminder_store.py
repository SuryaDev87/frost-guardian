from datetime import UTC, datetime, timedelta

import pytest
from notifier import core, handler
from notifier.store import LocalStateStore

T0 = datetime(2026, 12, 18, 12, 0, tzinfo=UTC)


@pytest.fixture(autouse=True)
def local_dir(tmp_path, monkeypatch):
    monkeypatch.setenv("FG_LOCAL_DIR", str(tmp_path))
    monkeypatch.delenv("FG_STATE_TABLE", raising=False)
    monkeypatch.delenv("FG_ENABLE_DEV_ENDPOINTS", raising=False)
    return tmp_path


@pytest.mark.parametrize("interval", [1, 6, 12, 24, 48, 168])
def test_all_six_reminder_intervals_set_correct_utc_due_time(interval):
    state = LocalStateStore()
    record = core.create_reminder("abc12345", interval, store=state, now_fn=lambda: T0)
    assert record["interval_hours"] == interval
    expected = (T0 + timedelta(hours=interval)).isoformat()
    assert record["due_at"] == expected
    assert record["due_at"].endswith("+00:00")
    assert record["rescheduled"] is False


@pytest.mark.parametrize("bad", [0, 2, 3, 72, 169, -1, "1h", True, None])
def test_invalid_reminder_intervals_are_rejected(bad):
    state = LocalStateStore()
    with pytest.raises(core.NotifierError, match="interval_hours"):
        core.create_reminder("abc12345", bad, store=state)
    assert state.list_reminders() == []


def test_reminders_are_independent_per_field():
    state = LocalStateStore()
    first = core.create_reminder("field_one", 1, store=state, now_fn=lambda: T0)
    second = core.create_reminder("field_two", 24, store=state, now_fn=lambda: T0)
    assert first["id"] != second["id"]
    assert first["due_at"] != second["due_at"]
    assert [r["field_id"] for r in core.list_reminders(store=state)] == [
        "field_one",
        "field_two",
    ]
    assert [r["field_id"] for r in core.list_reminders("field_two", store=state)] == ["field_two"]
    # Rescheduling one field must not change the other.
    core.create_reminder("field_one", 48, store=state, now_fn=lambda: T0)
    by_field = {r["field_id"]: r for r in core.list_reminders(store=state)}
    assert by_field["field_one"]["interval_hours"] == 48
    assert by_field["field_one"]["due_at"] == (T0 + timedelta(hours=48)).isoformat()
    assert by_field["field_two"]["due_at"] == second["due_at"]


def test_reminder_reschedule_and_cancel():
    state = LocalStateStore()
    created = core.create_reminder("abc12345", 6, store=state, now_fn=lambda: T0)
    later = T0 + timedelta(minutes=30)
    rescheduled = core.create_reminder("abc12345", 12, store=state, now_fn=lambda: later)
    assert rescheduled["rescheduled"] is True
    assert rescheduled["id"] == created["id"]
    assert rescheduled["created_at"] == created["created_at"]
    assert rescheduled["due_at"] == (later + timedelta(hours=12)).isoformat()
    assert len(core.list_reminders(store=state)) == 1

    assert core.cancel_reminder(created["id"], store=state) is True
    assert core.list_reminders(store=state) == []
    with pytest.raises(core.ReminderNotFound):
        core.cancel_reminder(created["id"], store=state)


def test_reminder_persists_across_store_instances(tmp_path):
    path = tmp_path / "workflow.json"
    first = LocalStateStore(path)
    created = core.create_reminder("abc12345", 6, store=first, now_fn=lambda: T0)
    second = LocalStateStore(path)
    loaded = core.list_reminders("abc12345", store=second)
    assert [r["id"] for r in loaded] == [created["id"]]
    assert loaded[0]["due_at"] == created["due_at"]


def test_due_reminders_only_returns_due_records():
    state = LocalStateStore()
    core.create_reminder("field_one", 1, store=state, now_fn=lambda: T0)
    core.create_reminder("field_two", 6, store=state, now_fn=lambda: T0)
    assert core.due_reminders(now_fn=lambda: T0 + timedelta(minutes=59), store=state) == []
    due = core.due_reminders(now_fn=lambda: T0 + timedelta(hours=1), store=state)
    assert [r["field_id"] for r in due] == ["field_one"]
    due_later = core.due_reminders(now_fn=lambda: T0 + timedelta(hours=6), store=state)
    assert {r["field_id"] for r in due_later} == {"field_one", "field_two"}


def test_complete_reminder_advances_to_next_interval():
    state = LocalStateStore()
    created = core.create_reminder("abc12345", 6, store=state, now_fn=lambda: T0)
    checked = T0 + timedelta(hours=7)
    updated = core.complete_reminder(
        created["id"],
        checked_at=checked.isoformat(),
        risk_level="high",
        decision="alert",
        score=80,
        check_status="ok",
        store=state,
        now_fn=lambda: checked,
    )
    assert updated["due_at"] == (checked + timedelta(hours=6)).isoformat()
    assert updated["last_checked_at"] == checked.isoformat()
    assert updated["last_risk_level"] == "high"
    assert updated["last_decision"] == "alert"
    assert updated["last_score"] == 80
    assert updated["last_check_status"] == "ok"


def test_reminder_notification_needed_deduplicates_unchanged_risk():
    previous = {"last_check_status": "ok", "last_risk_level": "moderate", "last_score": 50}
    assert core.reminder_notification_needed(None, "low", 0) is True
    assert core.reminder_notification_needed(previous, "moderate", 50) is False
    assert core.reminder_notification_needed(previous, "moderate", 59) is False
    assert core.reminder_notification_needed(previous, "moderate", 60) is True
    assert core.reminder_notification_needed(previous, "high", 70) is True
    assert (
        core.reminder_notification_needed(
            {"last_check_status": "unavailable"}, "unknown", None, "unavailable"
        )
        is False
    )
    assert core.reminder_notification_needed(previous, "unknown", None, "unavailable") is True
    assert (
        core.reminder_notification_needed(
            {"last_check_status": "unavailable", "last_risk_level": "unknown"},
            "low",
            0,
            "ok",
        )
        is True
    )


def test_reminder_handler_routes():
    state = LocalStateStore()
    created = handler.lambda_handler(
        {
            "routeKey": "POST /reminders",
            "body": '{"field_id":"abc12345","interval_hours":6}',
        },
        store=state,
    )
    assert created["statusCode"] == 201
    reminder = __import__("json").loads(created["body"])
    assert reminder["field_id"] == "abc12345"

    listed = handler.lambda_handler({"routeKey": "GET /reminders"}, store=state)
    assert listed["statusCode"] == 200
    assert __import__("json").loads(listed["body"])["count"] == 1

    bad = handler.lambda_handler(
        {
            "routeKey": "POST /reminders",
            "body": '{"field_id":"abc12345","interval_hours":5}',
        },
        store=state,
    )
    assert bad["statusCode"] == 400

    deleted = handler.lambda_handler(
        {
            "routeKey": "DELETE /reminders/{reminder_id}",
            "pathParameters": {"reminder_id": reminder["id"]},
        },
        store=state,
    )
    assert deleted["statusCode"] == 200
    missing = handler.lambda_handler(
        {
            "routeKey": "DELETE /reminders/{reminder_id}",
            "pathParameters": {"reminder_id": reminder["id"]},
        },
        store=state,
    )
    assert missing["statusCode"] == 404
