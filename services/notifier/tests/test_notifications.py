import json
from datetime import UTC, datetime

import pytest
from notifier import core, handler
from notifier import store as state_store
from notifier.store import DynamoDBStateStore, LocalStateStore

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
    frost_items = [item for item in feed["notifications"] if item["type"] == "frost_alert"]
    assert frost_items[0]["crop"] == "mustard"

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


def test_outbox_alert_appears_in_owner_feed(monkeypatch):
    monkeypatch.setenv("FG_NOTIFY_CHANNEL", "outbox")
    state = LocalStateStore()
    alert = core.create_alert(
        {**FIELD, "owner_id": "u_owner1"},
        RISK,
        "alert",
        cycle_key="night-inapp",
        wait_seconds=60,
        store=state,
        now_fn=lambda: T0,
    )
    assert alert["channel"] == "outbox"
    assert alert["delivery_status"] == "queued"
    assert alert["simulated"] is True

    feed = core.list_notification_feed("abc12345", owner_id="u_owner1", store=state)
    assert feed["count"] == 1
    assert feed["unread_count"] == 1
    assert feed["notifications"][0]["id"] == alert["id"]
    assert feed["notifications"][0]["type"] == "frost_alert"
    other_feed = core.list_notification_feed("abc12345", owner_id="u_other", store=state)
    assert other_feed["count"] == 0


def test_persisted_alert_is_in_the_authenticated_owner_feed_only():
    state = LocalStateStore()
    request = {
        "routeKey": "POST /alerts",
        "body": json.dumps(
            {
                "field": {**FIELD, "owner_id": "u_attacker"},
                "risk": RISK,
                "decision": "alert",
                "owner_id": "u_attacker",
            }
        ),
        "requestContext": {"authorizer": {"lambda": {"user_id": "u_owner1"}}},
    }

    created = handler.lambda_handler(request, store=state)
    assert created["statusCode"] == 201
    alert = json.loads(created["body"])
    assert state.get_alert(alert["id"])["owner_id"] == "u_owner1"
    assert (
        handler.lambda_handler(
            {
                "routeKey": "GET /alerts/{alert_id}",
                "pathParameters": {"alert_id": alert["id"]},
                "requestContext": {"authorizer": {"lambda": {"user_id": "u_other"}}},
            },
            store=state,
        )["statusCode"]
        == 404
    )

    created_notification = handler.lambda_handler(
        {
            "routeKey": "POST /notifications",
            "body": json.dumps(
                {
                    "field_id": "abc12345",
                    "type": "test",
                    "title": "Owner-scoped",
                    "message": "Stored notification",
                    "owner_id": "u_attacker",
                }
            ),
            "requestContext": {"authorizer": {"lambda": {"user_id": "u_owner1"}}},
        },
        store=state,
    )
    assert created_notification["statusCode"] == 201
    notification = json.loads(created_notification["body"])
    assert state.get_notification(notification["id"])["owner_id"] == "u_owner1"
    colliding_notification = handler.lambda_handler(
        {
            "routeKey": "POST /notifications",
            "body": json.dumps(
                {
                    "field_id": "abc12345",
                    "type": "test",
                    "title": "Collision",
                    "message": "Must not disclose the existing notification",
                    "notification_id": notification["id"],
                }
            ),
            "requestContext": {"authorizer": {"lambda": {"user_id": "u_other"}}},
        },
        store=state,
    )
    assert colliding_notification["statusCode"] == 404

    owner_alerts = handler.lambda_handler(
        {
            "routeKey": "GET /alerts",
            "requestContext": {"authorizer": {"lambda": {"user_id": "u_owner1"}}},
        },
        store=state,
    )
    owner_feed = handler.lambda_handler(
        {
            "routeKey": "GET /notifications",
            "requestContext": {"authorizer": {"lambda": {"user_id": "u_owner1"}}},
        },
        store=state,
    )
    other_alerts = handler.lambda_handler(
        {
            "routeKey": "GET /alerts",
            "requestContext": {"authorizer": {"lambda": {"user_id": "u_other"}}},
        },
        store=state,
    )
    other_feed = handler.lambda_handler(
        {
            "routeKey": "GET /notifications",
            "requestContext": {"authorizer": {"lambda": {"user_id": "u_other"}}},
        },
        store=state,
    )

    assert json.loads(owner_alerts["body"])["count"] == 1
    feed = json.loads(owner_feed["body"])
    assert feed["count"] == 2
    assert feed["unread_count"] == 2
    assert {item["type"] for item in feed["notifications"]} == {"frost_alert", "test"}
    other_ack = handler.lambda_handler(
        {
            "routeKey": "POST /notifications/{notification_id}/ack",
            "pathParameters": {"notification_id": alert["id"]},
            "body": "{}",
            "requestContext": {"authorizer": {"lambda": {"user_id": "u_other"}}},
        },
        store=state,
    )
    assert other_ack["statusCode"] == 404
    assert json.loads(other_alerts["body"])["count"] == 0
    assert json.loads(other_feed["body"])["count"] == 0


def test_configured_dynamodb_store_persists_owner_scoped_alert_feed(monkeypatch):
    class ConditionalFailure(Exception):
        response = {"Error": {"Code": "ConditionalCheckFailedException"}}

    class FakeTable:
        def __init__(self):
            self.items = {}

        def put_item(self, Item, ConditionExpression=None):
            key = (Item["pk"], Item["sk"])
            if ConditionExpression and key in self.items:
                raise ConditionalFailure()
            self.items[key] = Item

        def get_item(self, Key):
            item = self.items.get((Key["pk"], Key["sk"]))
            return {"Item": item} if item else {}

        def scan(self, **kwargs):
            return {"Items": list(self.items.values())}

        def delete_item(self, Key):
            self.items.pop((Key["pk"], Key["sk"]), None)

    configured_store = DynamoDBStateStore(table=FakeTable())
    monkeypatch.setenv("FG_STATE_TABLE", "frost-state")
    monkeypatch.setattr(state_store, "DynamoDBStateStore", lambda _name: configured_store)
    request_context = {"authorizer": {"lambda": {"user_id": "u_owner1"}}}
    created = handler.lambda_handler(
        {
            "routeKey": "POST /alerts",
            "body": json.dumps(
                {"field": {**FIELD, "owner_id": "u_attacker"}, "risk": RISK, "decision": "alert"}
            ),
            "requestContext": request_context,
        }
    )
    assert created["statusCode"] == 201
    duplicate = handler.lambda_handler(
        {
            "routeKey": "POST /alerts",
            "body": json.dumps({"field": FIELD, "risk": RISK, "decision": "alert"}),
            "requestContext": request_context,
        }
    )
    assert duplicate["statusCode"] == 200
    assert json.loads(duplicate["body"])["duplicate"] is True

    owner_feed = handler.lambda_handler(
        {"routeKey": "GET /notifications", "requestContext": request_context}
    )
    other_feed = handler.lambda_handler(
        {
            "routeKey": "GET /notifications",
            "requestContext": {"authorizer": {"lambda": {"user_id": "u_other"}}},
        }
    )
    feed = json.loads(owner_feed["body"])
    assert feed["count"] == 1
    assert feed["unread_count"] == 1
    assert feed["notifications"][0]["type"] == "frost_alert"
    assert json.loads(other_feed["body"])["count"] == 0


def test_create_reminder_stores_optional_message():
    state = LocalStateStore()
    rem = core.create_reminder(
        "abc12345",
        6,
        message="Check east boundary thermometer",
        owner_id="u_owner1",
        store=state,
    )
    pub = core.public_reminder(rem)
    assert pub["message"] == "Check east boundary thermometer"
    assert pub["interval_hours"] == 6


def test_complete_reminder_route_enforces_owner_isolation():
    state = LocalStateStore()
    reminder = core.create_reminder(
        "abc12345", 6, owner_id="u_owner1", store=state, now_fn=lambda: T0
    )
    before = state.get_reminder(reminder["id"])
    denied = handler.lambda_handler(
        {
            "routeKey": "POST /reminders/{reminder_id}/complete",
            "pathParameters": {"reminder_id": reminder["id"]},
            "body": "{}",
            "requestContext": {"authorizer": {"lambda": {"user_id": "u_other"}}},
        },
        store=state,
    )
    assert denied["statusCode"] == 404
    assert state.get_reminder(reminder["id"]) == before


def test_default_channel_is_in_app_and_escalation_adds_inbox_notification(monkeypatch):
    from datetime import timedelta

    monkeypatch.delenv("FG_NOTIFY_CHANNEL", raising=False)
    state = LocalStateStore()
    alert = core.create_alert(
        {**FIELD, "owner_id": "u_owner1"},
        RISK,
        "alert",
        cycle_key="night-inapp",
        wait_seconds=60,
        store=state,
        now_fn=lambda: T0,
    )
    assert alert["channel"] == "in_app"
    assert alert["delivery_status"] == "in_app"
    assert alert["simulated"] is False

    esc = core.escalate_alert(
        alert["id"],
        owner_id="u_owner1",
        store=state,
        now_fn=lambda: T0 + timedelta(seconds=120),
    )
    assert esc["escalated"] is True
    assert esc["escalation_status"] == "sent"

    feed = core.list_notification_feed("abc12345", owner_id="u_owner1", store=state)
    types = {item["type"] for item in feed["notifications"]}
    assert types == {"frost_alert", "escalation"}
    other_feed = core.list_notification_feed("abc12345", owner_id="u_other", store=state)
    assert other_feed["count"] == 0

    removed = core.delete_field_state("abc12345", owner_id="u_owner1", store=state)
    assert removed["alerts"] == 1
    assert removed["notifications"] >= 1
    assert core.list_notification_feed("abc12345", owner_id="u_owner1", store=state)["count"] == 0


def test_delete_alert_and_notification_enforce_owner_isolation():
    state = LocalStateStore()
    alert = core.create_alert(
        {**FIELD, "owner_id": "u_owner1"},
        RISK,
        "alert",
        cycle_key="night-del",
        store=state,
        now_fn=lambda: T0,
    )
    note = core.create_notification(
        field_id="abc12345",
        notification_type="test",
        title="Test note",
        message="Hello",
        owner_id="u_owner1",
        store=state,
        now_fn=lambda: T0,
    )

    # Another user cannot delete u_owner1's alert or notification
    forbidden_alert = handler.lambda_handler(
        {
            "routeKey": "DELETE /alerts/{alert_id}",
            "pathParameters": {"alert_id": alert["id"]},
            "requestContext": {"authorizer": {"lambda": {"user_id": "u_other"}}},
        },
        store=state,
    )
    assert forbidden_alert["statusCode"] == 404

    forbidden_note = handler.lambda_handler(
        {
            "routeKey": "DELETE /notifications/{notification_id}",
            "pathParameters": {"notification_id": note["id"]},
            "requestContext": {"authorizer": {"lambda": {"user_id": "u_other"}}},
        },
        store=state,
    )
    assert forbidden_note["statusCode"] == 404

    # Owner deletes both successfully
    del_alert = handler.lambda_handler(
        {
            "routeKey": "DELETE /alerts/{alert_id}",
            "pathParameters": {"alert_id": alert["id"]},
            "requestContext": {"authorizer": {"lambda": {"user_id": "u_owner1"}}},
        },
        store=state,
    )
    assert del_alert["statusCode"] == 200
    assert json.loads(del_alert["body"])["deleted"] is True

    del_note = handler.lambda_handler(
        {
            "routeKey": "DELETE /notifications/{notification_id}",
            "pathParameters": {"notification_id": note["id"]},
            "requestContext": {"authorizer": {"lambda": {"user_id": "u_owner1"}}},
        },
        store=state,
    )
    assert del_note["statusCode"] == 200
    assert json.loads(del_note["body"])["deleted"] is True

    assert core.list_alert_records("abc12345", owner_id="u_owner1", store=state) == []
    assert core.list_notification_feed("abc12345", owner_id="u_owner1", store=state)["count"] == 0


def test_dev_alert_endpoint_is_guarded_and_creates_in_app_alert(monkeypatch):
    state = LocalStateStore()
    monkeypatch.setenv("FG_ENABLE_DEV_ENDPOINTS", "false")
    blocked = handler.lambda_handler(
        {
            "routeKey": "POST /alerts/test",
            "body": json.dumps({"field_id": "abc12345", "field_name": "North Plot"}),
        },
        store=state,
    )
    assert blocked["statusCode"] == 403

    monkeypatch.setenv("FG_ENABLE_DEV_ENDPOINTS", "true")
    monkeypatch.delenv("FG_NOTIFY_CHANNEL", raising=False)
    created = handler.lambda_handler(
        {
            "routeKey": "POST /alerts/test",
            "body": json.dumps(
                {
                    "field_id": "abc12345",
                    "field_name": "North Plot",
                    "crop": "mustard",
                    "parent_name": "Papa",
                    "child_name": "Aarav",
                    "language": "hi",
                    "min_temp_c": -1.5,
                    "note": "Check irrigation valve.",
                }
            ),
        },
        store=state,
    )
    assert created["statusCode"] == 201
    alert = json.loads(created["body"])
    assert alert["field_id"] == "abc12345"
    assert alert["delivery_status"] == "in_app"

    feed = core.list_notification_feed("abc12345", store=state)
    assert feed["unread_count"] == 1
    assert feed["notifications"][0]["type"] == "frost_alert"
