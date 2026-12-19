import json
from datetime import UTC, datetime, timedelta

import pytest
from frost_agent import clients, reminders, scheduled_handler


@pytest.fixture(autouse=True)
def isolated(tmp_path, monkeypatch):
    monkeypatch.setenv("FG_LOCAL_DIR", str(tmp_path))
    monkeypatch.setenv("FG_MODE", "local")
    monkeypatch.setenv("FG_NOTIFY_CHANNEL", "outbox")
    monkeypatch.delenv("FG_FIELDS_TABLE", raising=False)
    monkeypatch.delenv("FG_STATE_TABLE", raising=False)
    monkeypatch.delenv("FG_REPLY_WAIT_SECONDS", raising=False)
    monkeypatch.delenv("FG_ENABLE_DEV_ENDPOINTS", raising=False)
    return tmp_path


def make_field(**overrides):
    data = {
        "name": "Papa's mustard field",
        "child_name": "Aarav",
        "parent_name": "Papa",
        "crop": "mustard",
        "stage": "flowering",
        "lat": 26.2,
        "lon": 78.1,
    }
    data.update(overrides)
    return clients.create_field(data)


def outbox_files(tmp_path, kind):
    return list((tmp_path / "outbox").glob(f"*-{kind}.json"))


def due_time_after(interval_hours=1):
    return datetime.now(UTC) + timedelta(hours=interval_hours, minutes=1)


def test_reminder_not_due_is_not_processed(isolated):
    field = make_field()
    clients.create_reminder(field["field_id"], 1)
    # Processing right away is before due_at, so nothing runs.
    events = reminders.process_due_reminders(scenario="frost")
    assert events == []
    assert outbox_files(isolated, "alert") == []
    assert clients.list_notifications(field["field_id"])["count"] == 0


def test_due_reminder_fetches_weather_evaluates_and_notifies(isolated):
    field = make_field()
    clients.create_reminder(field["field_id"], 1)
    due = due_time_after(1)

    events = reminders.process_due_reminders(scenario="frost", now_fn=lambda: due)
    assert len(events) == 1
    event = events[0]
    assert event["field_id"] == field["field_id"]
    assert event["decision"] == "alert"
    assert event["risk_level"] == "critical"
    assert event["notification_id"]
    assert event["alert_id"]

    # Existing alert workflow was used (duplicate-safe, outbox simulated).
    assert len(outbox_files(isolated, "alert")) == 1
    saved_message = json.loads(outbox_files(isolated, "alert")[0].read_text(encoding="utf-8"))
    assert saved_message["simulated"] is True

    # Updated deterministic evaluation is persisted.
    saved = clients.get_risk_evaluation(field["field_id"])
    assert saved["evaluation"]["decision"] == "alert"
    assert saved["context"]["phase"] == "reminder"

    # In-app notification contains updated risk and recommended action.
    feed = clients.list_notifications(field["field_id"])
    reminder_notes = [n for n in feed["notifications"] if n["type"] == "reminder"]
    assert len(reminder_notes) == 1
    note = reminder_notes[0]
    assert note["risk_level"] == "critical"
    assert "critical" in note["message"].lower()
    assert "Suggested action" in note["message"]
    assert note["delivery_status"] == "in_app"
    assert note["acknowledgement_status"] == "pending"

    # Reminder advanced to the next interval.
    reminder = clients.list_reminders(field["field_id"])[0]
    assert reminder["due_at"] == (due + timedelta(hours=1)).isoformat()
    assert reminder["last_risk_level"] == "critical"
    assert reminder["last_check_status"] == "ok"

    # Running again immediately does not duplicate alerts or notifications.
    assert reminders.process_due_reminders(scenario="frost", now_fn=lambda: due) == []
    assert len(outbox_files(isolated, "alert")) == 1
    reminder_notes = [
        n
        for n in clients.list_notifications(field["field_id"])["notifications"]
        if n["type"] == "reminder"
    ]
    assert len(reminder_notes) == 1


def test_missing_weather_is_reported_honestly_not_safe(isolated, monkeypatch):
    field = make_field()
    clients.create_reminder(field["field_id"], 6)
    due = due_time_after(6)

    def fail_forecast(lat, lon, scenario=None):
        raise RuntimeError("weather provider down")

    monkeypatch.setattr(clients, "get_forecast", fail_forecast)
    events = reminders.process_due_reminders(now_fn=lambda: due)
    assert len(events) == 1
    event = events[0]
    assert event["decision"] == "unavailable"
    note = clients.list_notifications(field["field_id"])["notifications"][0]
    assert note["type"] == "reminder"
    assert note["risk_level"] == "unknown"
    assert "not evaluated" in note["message"].lower()
    assert "not assume the crop is safe" in note["message"].lower()
    assert "not treat the crop as safe" in note["recommendation"].lower()
    reminder = clients.list_reminders(field["field_id"])[0]
    assert reminder["last_check_status"] == "unavailable"
    assert reminder["due_at"] == (due + timedelta(hours=6)).isoformat()
    assert clients.get_risk_evaluation(field["field_id"]) is None

    # Next check with still-missing weather does not spam the same unavailable note.
    later = due + timedelta(hours=6, minutes=1)
    events2 = reminders.process_due_reminders(now_fn=lambda: later)
    assert events2[0]["decision"] == "unavailable"
    assert "notification_id" not in events2[0]
    assert len(clients.list_notifications(field["field_id"])["notifications"]) == 1


def test_material_worsening_notifies_but_unchanged_does_not(isolated, monkeypatch):
    field = make_field(crop="wheat", stage="tillering")
    clients.create_reminder(field["field_id"], 1)
    base_forecast = {
        "lat": 26.2,
        "lon": 78.1,
        "source": "test",
        "hours": [
            {
                "time": "2026-12-18T22:00",
                "temperature_c": 2.0,
                "cloud_cover_pct": 95,
                "wind_kmh": 20,
            }
        ],
    }
    first_eval = {
        "risk": {
            "score": 50,
            "risk_level": "moderate",
            "confidence": "high",
            "worst_hour": "2026-12-18T22:00",
            "min_temp_c": 2.0,
            "critical_c": -3.0,
            "recommendations": ["Keep watching the weather."],
        },
        "decision": "recheck",
    }
    worse_eval = {
        "risk": {
            **first_eval["risk"],
            "score": 80,
            "risk_level": "high",
            "min_temp_c": -1.0,
            "recommendations": ["Light watering before midnight."],
        },
        "decision": "alert",
    }
    current = {"eval": first_eval}
    monkeypatch.setattr(clients, "get_forecast", lambda lat, lon, scenario=None: base_forecast)
    monkeypatch.setattr(clients, "evaluate_risk", lambda *args, **kwargs: current["eval"])

    first_due = due_time_after(1)
    first = reminders.process_due_reminders(now_fn=lambda: first_due)
    assert first[0]["notification_id"]
    assert len(clients.list_notifications(field["field_id"])["notifications"]) == 1

    # Same result on the next due time: no repeated notification.
    second_due = first_due + timedelta(hours=1, minutes=1)
    second = reminders.process_due_reminders(now_fn=lambda: second_due)
    assert "notification_id" not in second[0]
    assert len(clients.list_notifications(field["field_id"])["notifications"]) == 1

    # Materially worse result: notify and escalate through the alert workflow.
    current["eval"] = worse_eval
    third_due = second_due + timedelta(hours=1, minutes=1)
    third = reminders.process_due_reminders(now_fn=lambda: third_due)
    assert third[0]["decision"] == "alert"
    assert third[0]["notification_id"]
    assert third[0]["alert_id"]
    reminder_notes = [
        n
        for n in clients.list_notifications(field["field_id"])["notifications"]
        if n["type"] == "reminder"
    ]
    assert len(reminder_notes) == 2
    assert any(
        n["type"] == "frost_alert"
        for n in clients.list_notifications(field["field_id"])["notifications"]
    )


def test_critical_reminder_uses_family_escalation_workflow(isolated, monkeypatch):
    monkeypatch.setenv("FG_REPLY_WAIT_SECONDS", "0")
    field = make_field()
    clients.create_reminder(field["field_id"], 1)
    due = due_time_after(1)

    events = reminders.process_due_reminders(scenario="frost", now_fn=lambda: due)
    alert_id = events[0]["alert_id"]
    assert alert_id
    escalation_events = scheduled_handler.process_pending_escalations(
        now_fn=lambda: due + timedelta(seconds=1)
    )
    assert any(
        e.get("alert_id") == alert_id and e.get("decision") == "escalated"
        for e in escalation_events
    )
    assert len(outbox_files(isolated, "escalation")) == 1

    # Acknowledged critical alert is not overwritten or suppressed by the next recheck.
    clients.acknowledge_alert(alert_id, text="done")
    next_due = due + timedelta(hours=1, minutes=1)
    second = reminders.process_due_reminders(scenario="frost", now_fn=lambda: next_due)
    assert second[0]["alert_id"] == alert_id
    assert second[0]["duplicate_alert"] is True
    alerts = clients.list_alerts(field["field_id"])
    assert alerts[0]["acknowledgement_status"] == "acknowledged"


def test_multiple_fields_have_independent_reminders(isolated):
    first = make_field(name="Field one")
    second = make_field(name="Field two", crop="wheat", stage="tillering")
    clients.create_reminder(first["field_id"], 1)
    clients.create_reminder(second["field_id"], 6)
    due = due_time_after(1)

    events = reminders.process_due_reminders(scenario="frost", now_fn=lambda: due)
    assert [e["field_id"] for e in events] == [first["field_id"]]
    assert clients.list_notifications(first["field_id"])["count"] >= 1
    assert clients.list_notifications(second["field_id"])["count"] == 0
    assert clients.list_reminders(second["field_id"])[0]["last_checked_at"] is None


def test_dev_trigger_endpoint_is_guarded_and_works_when_enabled(isolated, monkeypatch):
    field = make_field()
    clients.create_reminder(field["field_id"], 1)
    due = due_time_after(1)

    monkeypatch.setenv("FG_ENABLE_DEV_ENDPOINTS", "false")
    blocked = scheduled_handler.lambda_handler(
        {"reminders_only": True, "scenario": "frost", "now": due.isoformat()}
    )
    assert blocked["statusCode"] == 403

    monkeypatch.setenv("FG_ENABLE_DEV_ENDPOINTS", "true")
    # Without force, the fresh future reminder is not due yet.
    allowed = scheduled_handler.lambda_handler({"reminders_only": True, "scenario": "frost"})
    assert allowed["statusCode"] == 200
    assert json.loads(allowed["body"])["count"] == 0
    # With force, the dev trigger runs the active reminder immediately.
    forced = scheduled_handler.lambda_handler(
        {"reminders_only": True, "scenario": "frost", "force": True}
    )
    assert forced["statusCode"] == 200
    body = json.loads(forced["body"])
    assert body["count"] == 1
    assert body["events"][0]["field_id"] == field["field_id"]
    assert body["events"][0]["decision"] == "alert"
    assert due > datetime.now(UTC)


def test_due_reminder_with_custom_message_notifies_even_without_risk_change(isolated):
    field = make_field()
    clients.create_reminder(field["field_id"], 1, message="Inspect cover sheets at dusk")
    due = due_time_after(1)

    first = reminders.process_due_reminders(scenario="mild", now_fn=lambda: due)
    assert len(first) == 1
    assert first[0]["notification_id"] is not None

    # Run again later with identical mild risk; custom_note ensures notification still fires
    second = reminders.process_due_reminders(
        scenario="mild", now_fn=lambda: due + timedelta(hours=2)
    )
    assert len(second) == 1
    assert second[0]["notification_id"] is not None
    feed = clients.list_notifications(field["field_id"])
    assert feed["count"] == 2
    assert feed["notifications"][0]["custom_note"] == "Inspect cover sheets at dusk"
    assert "Inspect cover sheets at dusk" in feed["notifications"][0]["message"]
