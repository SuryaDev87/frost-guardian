import json
from datetime import UTC, datetime

import pytest
from notifier import core, handler
from notifier.store import LocalStateStore

T0 = datetime(2026, 12, 18, 12, 0, tzinfo=UTC)
FIELD = {
    "field_id": "abc12345",
    "name": "Papa's mustard field",
    "child_name": "Aarav",
    "parent_name": "Papa",
    "crop": "mustard",
    "stage": "flowering",
    "parent_chat_id": "111",
    "child_chat_id": "222",
}
RISK = {
    "score": 95,
    "risk_level": "critical",
    "confidence": "high",
    "worst_hour": "2026-01-11T04:00",
    "min_temp_c": -1.0,
}


@pytest.fixture(autouse=True)
def local_dir(tmp_path, monkeypatch):
    monkeypatch.setenv("FG_LOCAL_DIR", str(tmp_path))
    monkeypatch.setenv("FG_NOTIFY_CHANNEL", "outbox")
    monkeypatch.delenv("FG_STATE_TABLE", raising=False)
    monkeypatch.delenv("FG_ENABLE_DEV_ENDPOINTS", raising=False)
    return tmp_path


def test_test_notification_is_stored_in_app_and_delivery_is_honest():
    state = LocalStateStore()
    record = core.create_notification(
        field_id="abc12345",
        notification_type="test",
        title="Test notification",
        message="Hello in-app inbox",
        field_name="Papa's mustard field",
        store=state,
        now_fn=lambda: T0,
    )
    assert record["id"].startswith("nt_")
    assert record["type"] == "test"
    assert record["channel"] == "in_app"
    assert record["delivery_status"] == "in_app"
    assert record["simulated"] is False
    assert record["acknowledgement_status"] == "pending"
    assert record["in_app"] is True
    assert state.get_notification(record["id"])["message"] == "Hello in-app inbox"


def test_notification_history_ack_and_unread_count():
    state = LocalStateStore()
    core.create_alert(FIELD, RISK, "alert", cycle_key="night-1", store=state, now_fn=lambda: T0)
    note = core.create_notification(
        field_id="abc12345",
        notification_type="test",
        title="Test notification",
        message="Stored test message",
        store=state,
        now_fn=lambda: T0,
    )
    feed = core.list_notification_feed("abc12345", store=state)
    assert feed["count"] == 2
    assert feed["unread_count"] == 2
    types = {item["type"] for item in feed["notifications"]}
    assert types == {"frost_alert", "test"}

    acknowledged = core.acknowledge_notification(note["id"], store=state, now_fn=lambda: T0)
    assert acknowledged["acknowledgement_status"] == "acknowledged"
    again = core.acknowledge_notification(note["id"], store=state)
    assert again["acknowledged_at"] == acknowledged["acknowledged_at"]
    assert core.list_notification_feed("abc12345", store=state)["unread_count"] == 1


def test_notification_deduplication_by_id():
    state = LocalStateStore()
    first = core.create_notification(
        field_id="abc12345",
        notification_type="reminder",
        title="Risk update",
        message="First message",
        notification_id="nt_fixed123",
        store=state,
    )
    second = core.create_notification(
        field_id="abc12345",
        notification_type="reminder",
        title="Risk update",
        message="Second message",
        notification_id="nt_fixed123",
        store=state,
    )
    assert first["duplicate"] is False
    assert second["duplicate"] is True
    assert second["id"] == first["id"]
    assert second["message"] == "First message"
    assert len(state.list_notifications()) == 1


def test_notification_persists_across_store_instances(tmp_path):
    path = tmp_path / "workflow.json"
    first = LocalStateStore(path)
    created = core.create_notification(
        field_id="abc12345",
        notification_type="test",
        title="Test",
        message="Persisted",
        store=first,
    )
    second = LocalStateStore(path)
    assert second.get_notification(created["id"])["message"] == "Persisted"


def test_dev_test_notification_endpoint_is_guarded(monkeypatch):
    state = LocalStateStore()
    monkeypatch.setenv("FG_ENABLE_DEV_ENDPOINTS", "false")
    blocked = handler.lambda_handler(
        {"routeKey": "POST /notifications/test", "body": "{}"}, store=state
    )
    assert blocked["statusCode"] == 403
    assert state.list_notifications() == []

    monkeypatch.setenv("FG_ENABLE_DEV_ENDPOINTS", "true")
    allowed = handler.lambda_handler(
        {
            "routeKey": "POST /notifications/test",
            "body": json.dumps({"field_id": "abc12345", "field_name": "Field"}),
        },
        store=state,
    )
    assert allowed["statusCode"] == 201
    body = json.loads(allowed["body"])
    assert body["type"] == "test"
    assert body["delivery_status"] == "in_app"


def test_dev_endpoint_default_disabled_with_state_table(monkeypatch):
    monkeypatch.delenv("FG_ENABLE_DEV_ENDPOINTS", raising=False)
    monkeypatch.setenv("FG_STATE_TABLE", "some-table")
    assert core.dev_endpoints_enabled() is False
    monkeypatch.delenv("FG_STATE_TABLE", raising=False)
    assert core.dev_endpoints_enabled() is True
    monkeypatch.setenv("FG_MODE", "cloud")
    assert core.dev_endpoints_enabled() is False


def test_notification_ack_route_handles_alert_and_notification():
    state = LocalStateStore()
    alert = core.create_alert(
        FIELD, RISK, "alert", cycle_key="night-ack", store=state, now_fn=lambda: T0
    )
    note = core.create_notification(
        field_id="abc12345",
        notification_type="test",
        title="Test",
        message="Ack me",
        store=state,
    )
    ack_alert = handler.lambda_handler(
        {
            "routeKey": "POST /notifications/{notification_id}/ack",
            "pathParameters": {"notification_id": alert["id"]},
            "body": "{}",
        },
        store=state,
    )
    assert ack_alert["statusCode"] == 200
    assert json.loads(ack_alert["body"])["acknowledgement_status"] == "acknowledged"
    ack_note = handler.lambda_handler(
        {
            "routeKey": "POST /notifications/{notification_id}/ack",
            "pathParameters": {"notification_id": note["id"]},
            "body": "{}",
        },
        store=state,
    )
    assert ack_note["statusCode"] == 200
    feed = json.loads(
        handler.lambda_handler({"routeKey": "GET /notifications"}, store=state)["body"]
    )
    assert feed["unread_count"] == 0
    missing = handler.lambda_handler(
        {
            "routeKey": "POST /notifications/{notification_id}/ack",
            "pathParameters": {"notification_id": "nt_missing"},
            "body": "{}",
        },
        store=state,
    )
    assert missing["statusCode"] == 404
