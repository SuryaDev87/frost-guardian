import json
from datetime import UTC, datetime, timedelta

import pytest
from frost_agent import clients, scheduled_handler


@pytest.fixture(autouse=True)
def isolated(tmp_path, monkeypatch):
    monkeypatch.setenv("FG_LOCAL_DIR", str(tmp_path))
    monkeypatch.setenv("FG_MODE", "local")
    monkeypatch.setenv("FG_NOTIFY_CHANNEL", "outbox")
    monkeypatch.delenv("FG_FIELDS_TABLE", raising=False)
    monkeypatch.delenv("FG_STATE_TABLE", raising=False)
    monkeypatch.delenv("FG_REPLY_WAIT_SECONDS", raising=False)
    return tmp_path


def make_field(**overrides) -> dict:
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


def test_scheduled_check_creates_one_alert_and_records_risk(tmp_path):
    field = make_field()
    events = scheduled_handler.run_scheduled_check(scenario="frost")
    field_event = next(e for e in events if e.get("phase") == "evening")
    assert field_event["field_id"] == field["field_id"]
    assert field_event["decision"] == "alert"
    assert field_event["delivery_status"] == "queued"
    assert field_event["duplicate"] is False
    assert field_event["alert_id"]
    assert len(outbox_files(tmp_path, "alert")) == 1

    stored = clients.get_risk_evaluation(field["field_id"])
    assert stored["evaluation"]["decision"] == "alert"
    assert stored["context"]["phase"] == "evening"
    notification_feed = clients.list_notifications(field["field_id"])
    assert notification_feed["unread_count"] == 1
    assert notification_feed["notifications"][0]["type"] == "frost_alert"

    again = scheduled_handler.run_scheduled_check(scenario="frost")
    duplicate_event = next(e for e in again if e.get("phase") == "evening")
    assert duplicate_event["duplicate"] is True
    assert duplicate_event["alert_id"] == field_event["alert_id"]
    assert len(outbox_files(tmp_path, "alert")) == 1


@pytest.mark.parametrize(
    ("risk_level", "score"),
    [("high", 80), ("critical", 95)],
)
def test_scheduled_check_persists_high_and_critical_risk(risk_level, score, monkeypatch):
    field = make_field()
    risk = {
        "score": score,
        "risk_level": risk_level,
        "confidence": "low",
        "worst_hour": "2026-12-19T04:00",
        "min_temp_c": -1.0,
        "recommendations": ["Protect the crop."],
    }
    monkeypatch.setattr(
        clients,
        "evaluate_risk",
        lambda *args, **kwargs: {"risk": risk, "decision": "recheck"},
    )

    events = scheduled_handler.run_scheduled_check(scenario="mild")
    alert_event = next(event for event in events if event.get("field_id") == field["field_id"])

    assert alert_event["alert_id"]
    assert alert_event["duplicate"] is False
    records = clients.list_alerts(field["field_id"])
    assert len(records) == 1
    assert records[0]["risk"]["risk_level"] == risk_level


@pytest.mark.parametrize(("risk_level", "score"), [("low", 20), ("moderate", 55)])
def test_scheduled_check_does_not_alert_low_or_moderate_risk(risk_level, score, monkeypatch):
    field = make_field()
    risk = {
        "score": score,
        "risk_level": risk_level,
        "confidence": "high",
        "worst_hour": "2026-12-19T04:00",
        "min_temp_c": 2.0,
    }
    monkeypatch.setattr(
        clients,
        "evaluate_risk",
        lambda *args, **kwargs: {"risk": risk, "decision": "alert"},
    )

    events = scheduled_handler.run_scheduled_check(scenario="mild")

    field_event = next(event for event in events if event.get("field_id") == field["field_id"])
    assert "alert_id" not in field_event
    assert clients.list_alerts(field["field_id"]) == []


def test_continuous_danger_realerts_after_six_hours_without_refresh_duplicates(
    monkeypatch,
):
    field = make_field()
    risk = {
        "score": 95,
        "risk_level": "critical",
        "confidence": "high",
        "worst_hour": "2026-12-19T04:00",
        "min_temp_c": -1.0,
    }
    monkeypatch.setattr(
        clients,
        "evaluate_risk",
        lambda *args, **kwargs: {"risk": risk, "decision": "alert"},
    )
    start = datetime(2026, 12, 19, 5, 50, tzinfo=UTC)

    first = scheduled_handler.run_scheduled_check(now_fn=lambda: start)
    clients.acknowledge_alert(first[0]["alert_id"])
    repeated = scheduled_handler.run_scheduled_check(now_fn=lambda: start + timedelta(minutes=11))
    re_alert = scheduled_handler.run_scheduled_check(
        now_fn=lambda: start + timedelta(hours=6, minutes=1)
    )

    assert (
        next(event for event in repeated if event.get("field_id") == field["field_id"])["duplicate"]
        is True
    )
    assert (
        next(event for event in re_alert if event.get("field_id") == field["field_id"])["duplicate"]
        is False
    )
    assert len(clients.list_alerts(field["field_id"])) == 2


def test_scheduled_alert_is_scoped_to_field_owner_in_local_json_storage(monkeypatch):
    from field_registry import core as field_registry_core
    from notifier import core as notifier_core

    field = field_registry_core.get_store().create(
        {
            "name": "Owner's Iceland field",
            "child_name": "Aarav",
            "parent_name": "Farmer",
            "crop": "mustard",
            "stage": "flowering",
            "lat": 64.1466,
            "lon": -21.9426,
        },
        owner_id="u_owner1",
    )
    risk = {
        "score": 95,
        "risk_level": "critical",
        "confidence": "high",
        "worst_hour": "2026-12-19T04:00",
        "min_temp_c": -1.0,
    }
    monkeypatch.setattr(
        clients,
        "evaluate_risk",
        lambda *args, **kwargs: {"risk": risk, "decision": "alert"},
    )

    events = scheduled_handler.run_scheduled_check()
    field_event = next(event for event in events if event.get("field_id") == field["field_id"])

    assert field_event["alert_id"]
    owner_feed = notifier_core.list_notification_feed(owner_id="u_owner1")
    other_feed = notifier_core.list_notification_feed(owner_id="u_other")
    assert owner_feed["count"] == 1
    assert owner_feed["unread_count"] == 1
    assert owner_feed["notifications"][0]["field_id"] == field["field_id"]
    assert other_feed["count"] == 0


def test_one_field_failure_does_not_stop_other_fields(monkeypatch):
    bad = make_field(lat=26.3)
    good = make_field(lat=26.2, crop="wheat", stage="tillering")
    real = clients.get_forecast

    def flaky(lat, lon, scenario=None):
        if float(lat) == 26.3:
            raise RuntimeError("weather provider down")
        return real(lat, lon, scenario)

    monkeypatch.setattr(clients, "get_forecast", flaky)
    events = scheduled_handler.run_scheduled_check(scenario="mild")
    by_field = {e["field_id"]: e for e in events if "field_id" in e}
    assert by_field[bad["field_id"]]["decision"] == "error"
    assert "RuntimeError" in by_field[bad["field_id"]]["error"]
    assert by_field[good["field_id"]]["decision"] == "ignore"


def test_pending_escalation_is_sent_once_after_wait(tmp_path):
    field = make_field()
    risk = {
        "score": 100,
        "confidence": "high",
        "worst_hour": "2026-01-11T04:00",
        "min_temp_c": -1.0,
    }
    created = clients.create_alert(field, risk, "alert", cycle_key="esc-1", wait_seconds=0)
    events = scheduled_handler.process_pending_escalations()
    assert len(events) == 1
    assert events[0]["decision"] == "escalated"
    assert events[0]["alert_id"] == created["id"]
    assert len(outbox_files(tmp_path, "escalation")) == 1

    # Duplicate pass must not send another escalation.
    assert scheduled_handler.process_pending_escalations() == []
    assert len(outbox_files(tmp_path, "escalation")) == 1


def test_pending_escalation_respects_wait_and_acknowledgement(tmp_path):
    field = make_field()
    risk = {
        "score": 100,
        "confidence": "high",
        "worst_hour": "2026-01-11T04:00",
        "min_temp_c": -1.0,
    }
    waiting = clients.create_alert(field, risk, "alert", cycle_key="wait-1", wait_seconds=2700)
    events = scheduled_handler.process_pending_escalations()
    wait_event = next(e for e in events if e["alert_id"] == waiting["id"])
    assert wait_event["decision"] == "waiting_period"
    assert outbox_files(tmp_path, "escalation") == []

    clients.acknowledge_alert(waiting["id"], text="ok")
    assert scheduled_handler.process_pending_escalations() == []
    assert outbox_files(tmp_path, "escalation") == []


def test_lambda_handler_returns_json_response():
    make_field()
    result = scheduled_handler.lambda_handler({"phase": "evening", "scenario": "mild"})
    assert result["statusCode"] == 200
    body = json.loads(result["body"])
    assert body["count"] == len(body["events"])
    assert body["events"][0]["decision"] == "ignore"
