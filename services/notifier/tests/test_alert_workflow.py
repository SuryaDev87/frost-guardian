import copy
import json
from datetime import UTC, datetime, timedelta

import pytest
from notifier import core, handler
from notifier import store as state_store
from notifier.store import DynamoDBStateStore, LocalStateStore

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
    "score": 100,
    "confidence": "high",
    "worst_hour": "2026-01-11T04:00",
    "min_temp_c": -1.0,
}


@pytest.fixture(autouse=True)
def local_dir(tmp_path, monkeypatch):
    monkeypatch.setenv("FG_LOCAL_DIR", str(tmp_path))
    monkeypatch.setenv("FG_NOTIFY_CHANNEL", "outbox")
    monkeypatch.delenv("FG_STATE_TABLE", raising=False)
    monkeypatch.delenv("FG_REPLY_WAIT_SECONDS", raising=False)
    return tmp_path


def outbox_files(tmp_path, kind="alert"):
    return list((tmp_path / "outbox").glob(f"*-{kind}.json"))


def telegram_ok(channel="telegram"):
    def send(*args, **kwargs):
        return {"channel": channel, "kind": kwargs.get("kind", "alert"), "to": "1", "ok": True}

    return send


def test_only_alert_decision_creates_alert():
    state = LocalStateStore()
    with pytest.raises(core.AlertRefused):
        core.create_alert(FIELD, RISK, "recheck", store=state)
    with pytest.raises(core.AlertRefused):
        core.create_alert(FIELD, RISK, "ignore", store=state)
    with pytest.raises(core.NotifierError):
        core.create_alert(FIELD, RISK, None, store=state)
    assert state.list_alerts() == []


def test_outbox_alert_is_queued_and_simulated(local_dir):
    record = core.create_alert(FIELD, RISK, "alert")
    assert record["status"] == "queued"
    assert record["delivery_status"] == "queued"
    assert record["simulated"] is True
    assert record["channel"] == "outbox"
    assert record["acknowledgement_status"] == "pending"
    assert len(outbox_files(local_dir)) == 1
    saved = json.loads(outbox_files(local_dir)[0].read_text(encoding="utf-8"))
    assert saved["simulated"] is True


def test_duplicate_alert_does_not_send_twice(local_dir):
    first = core.create_alert(FIELD, RISK, "alert", cycle_key="night-1")
    second = core.create_alert(FIELD, RISK, "alert", cycle_key="night-1")
    assert second["id"] == first["id"]
    assert second["duplicate"] is True
    assert len(outbox_files(local_dir)) == 1


def test_failed_delivery_is_recorded_without_leaking_exception_text():
    def fail(*args, **kwargs):
        raise RuntimeError("token=SECRET-VALUE")

    record = core.create_alert(FIELD, RISK, "alert", deliver_fn=fail, store=LocalStateStore())
    assert record["status"] == "failed"
    assert record["delivery_status"] == "failed"
    assert record["simulated"] is False
    assert record["delivery_error"] == "delivery failed (RuntimeError)"
    assert "SECRET" not in json.dumps(record)
    with pytest.raises(core.AlertRefused, match="not successful"):
        core.escalate_alert(record["id"], store=LocalStateStore())


def test_telegram_success_is_delivered_and_escalation_waits(local_dir):
    t0 = datetime(2026, 12, 17, 12, 0, tzinfo=UTC)
    state = LocalStateStore()

    def send(kind):
        return lambda *args, **kwargs: {
            "channel": "telegram",
            "kind": kind,
            "to": "1",
            "ok": True,
            "simulated": False,
        }

    record = core.create_alert(
        FIELD,
        RISK,
        "alert",
        wait_seconds=60,
        store=state,
        now_fn=lambda: t0,
        deliver_fn=send("alert"),
    )
    assert record["delivery_status"] == "delivered"
    assert record["simulated"] is False
    assert record["delivered_at"] == t0.isoformat()

    with pytest.raises(core.AlertRefused, match="waiting period"):
        core.escalate_alert(
            record["id"],
            store=state,
            now_fn=lambda: t0 + timedelta(seconds=30),
            send_fn=send("escalation"),
        )

    escalated = core.escalate_alert(
        record["id"],
        store=state,
        now_fn=lambda: t0 + timedelta(seconds=61),
        send_fn=send("escalation"),
    )
    assert escalated["escalation_status"] == "sent"
    assert escalated["status"] == "escalated"
    assert escalated["simulated"] is False
    assert escalated["escalated"] is True

    duplicate = core.escalate_alert(
        record["id"],
        store=state,
        now_fn=lambda: t0 + timedelta(seconds=120),
        send_fn=send("escalation"),
    )
    assert duplicate["duplicate"] is True
    assert duplicate["escalated"] is True


def test_outbox_escalation_is_marked_simulated_and_not_duplicated(local_dir):
    t0 = datetime(2026, 12, 17, 12, 0, tzinfo=UTC)
    state = LocalStateStore()
    record = core.create_alert(FIELD, RISK, "alert", wait_seconds=0, store=state, now_fn=lambda: t0)
    assert record["delivery_status"] == "queued"
    result = core.escalate_alert(
        record["id"], store=state, now_fn=lambda: t0 + timedelta(seconds=1)
    )
    assert result["escalation_status"] == "sent"
    assert result["simulated"] is True
    assert len(outbox_files(local_dir, "escalation")) == 1
    core.escalate_alert(record["id"], store=state, now_fn=lambda: t0 + timedelta(seconds=2))
    assert len(outbox_files(local_dir, "escalation")) == 1


def test_acknowledgement_prevents_escalation_and_is_idempotent(local_dir):
    t0 = datetime(2026, 12, 17, 12, 0, tzinfo=UTC)
    state = LocalStateStore()
    record = core.create_alert(FIELD, RISK, "alert", wait_seconds=0, store=state, now_fn=lambda: t0)
    acked = core.record_acknowledgement(record["id"], text="paani de diya", store=state)
    assert acked["acknowledgement_status"] == "acknowledged"
    assert acked["status"] == "acknowledged"
    assert acked["escalation_status"] == "cancelled"
    assert core.has_replied(FIELD["field_id"]) is True
    again = core.record_acknowledgement(record["id"], text="second", store=state)
    assert again["acknowledged_at"] == acked["acknowledged_at"]
    with pytest.raises(core.AlertRefused, match="acknowledged"):
        core.escalate_alert(record["id"], store=state, now_fn=lambda: t0 + timedelta(seconds=1))
    assert outbox_files(local_dir, "escalation") == []


def test_risk_evaluation_and_alert_persist_across_store_instances(tmp_path):
    path = tmp_path / "workflow.json"
    first = LocalStateStore(path)
    core.save_risk_evaluation("abc12345", {"decision": "alert"}, {"phase": "evening"}, store=first)
    record = core.create_alert(FIELD, RISK, "alert", store=first)
    second = LocalStateStore(path)
    assert second.get_risk_evaluation("abc12345")["evaluation"] == {"decision": "alert"}
    assert second.get_alert(record["id"])["field_id"] == "abc12345"
    assert second.list_alerts("abc12345")[0]["id"] == record["id"]


def test_handler_alert_routes(local_dir):
    state = LocalStateStore()
    created = handler.lambda_handler(
        {
            "routeKey": "POST /alerts",
            "body": json.dumps(
                {"field": FIELD, "risk": RISK, "decision": "alert", "cycle_key": "night-1"}
            ),
        },
        store=state,
    )
    assert created["statusCode"] == 201
    alert = json.loads(created["body"])
    assert alert["delivery_status"] == "queued"
    assert "_field" not in alert

    duplicate = handler.lambda_handler(
        {
            "routeKey": "POST /alerts",
            "body": json.dumps(
                {"field": FIELD, "risk": RISK, "decision": "alert", "cycle_key": "night-1"}
            ),
        },
        store=state,
    )
    assert duplicate["statusCode"] == 200
    assert json.loads(duplicate["body"])["duplicate"] is True

    listed = handler.lambda_handler({"routeKey": "GET /alerts"}, store=state)
    assert listed["statusCode"] == 200
    assert json.loads(listed["body"])["count"] == 1

    fetched = handler.lambda_handler(
        {"routeKey": "GET /alerts/{alert_id}", "pathParameters": {"alert_id": alert["id"]}},
        store=state,
    )
    assert fetched["statusCode"] == 200

    acked = handler.lambda_handler(
        {
            "routeKey": "POST /alerts/{alert_id}/ack",
            "pathParameters": {"alert_id": alert["id"]},
            "body": json.dumps({"text": "ok"}),
        },
        store=state,
    )
    assert acked["statusCode"] == 200
    assert json.loads(acked["body"])["acknowledgement_status"] == "acknowledged"

    refused = handler.lambda_handler(
        {
            "routeKey": "POST /alerts/{alert_id}/escalate",
            "pathParameters": {"alert_id": alert["id"]},
        },
        store=state,
    )
    assert refused["statusCode"] == 409

    missing = handler.lambda_handler(
        {"routeKey": "GET /alerts/{alert_id}", "pathParameters": {"alert_id": "missing"}},
        store=state,
    )
    assert missing["statusCode"] == 404

    bad = handler.lambda_handler(
        {"routeKey": "POST /alerts", "body": json.dumps({"field": FIELD})}, store=state
    )
    assert bad["statusCode"] == 400


def test_handler_risk_evaluation_routes():
    state = LocalStateStore()
    saved = handler.lambda_handler(
        {
            "routeKey": "POST /risk-evaluations",
            "body": json.dumps({"field_id": "abc12345", "evaluation": {"decision": "recheck"}}),
        },
        store=state,
    )
    assert saved["statusCode"] == 200
    fetched = handler.lambda_handler(
        {
            "routeKey": "GET /risk-evaluations/{field_id}",
            "pathParameters": {"field_id": "abc12345"},
        },
        store=state,
    )
    assert fetched["statusCode"] == 200
    assert json.loads(fetched["body"])["evaluation"]["decision"] == "recheck"


class FakeConditional(Exception):
    response = {"Error": {"Code": "ConditionalCheckFailedException"}}


class FakeDynamoTable:
    def __init__(self):
        self.items = {}

    @staticmethod
    def _key(item):
        return item["pk"], item["sk"]

    def put_item(self, Item, ConditionExpression=None):
        key = self._key(Item)
        if ConditionExpression == "attribute_not_exists(pk)" and key in self.items:
            raise FakeConditional()
        self.items[key] = copy.deepcopy(Item)

    def get_item(self, Key):
        item = self.items.get((Key["pk"], Key["sk"]))
        return {"Item": copy.deepcopy(item)} if item else {}

    def scan(self, **kwargs):
        return {"Items": [copy.deepcopy(item) for item in self.items.values()]}

    def delete_item(self, Key):
        self.items.pop((Key["pk"], Key["sk"]), None)

    def update_item(
        self,
        Key,
        UpdateExpression,
        ConditionExpression,
        ExpressionAttributeNames,
        ExpressionAttributeValues,
    ):
        item = self.items.get((Key["pk"], Key["sk"]))
        if not item:
            raise FakeConditional()
        escalation = item["data"]["escalation"]
        status = escalation.get("status")
        if status in ("sent", "sending"):
            raise FakeConditional()
        escalation["status"] = ExpressionAttributeValues[":sending"]
        escalation["claimed_at"] = ExpressionAttributeValues[":claimed"]


def test_dynamodb_state_store_with_mock_table():
    table = FakeDynamoTable()
    first = DynamoDBStateStore(table=table)
    second = DynamoDBStateStore(table=table)
    t0 = datetime(2026, 12, 17, 12, 0, tzinfo=UTC)

    def send(*args, **kwargs):
        return {"channel": "telegram", "kind": "alert", "to": "1", "ok": True}

    record = core.create_alert(
        FIELD,
        RISK,
        "alert",
        wait_seconds=0,
        cycle_key="night-ddb",
        store=first,
        now_fn=lambda: t0,
        deliver_fn=send,
    )
    assert record["delivery_status"] == "delivered"
    duplicate = core.create_alert(
        FIELD,
        RISK,
        "alert",
        cycle_key="night-ddb",
        store=second,
        now_fn=lambda: t0 + timedelta(seconds=1),
    )
    assert duplicate["duplicate"] is True
    assert second.get_alert(record["id"])["id"] == record["id"]
    assert [a["id"] for a in second.list_alerts("abc12345")] == [record["id"]]
    assert first.list_alerts("other") == []

    re_alert = core.create_alert(
        FIELD,
        RISK,
        "alert",
        cycle_key="night-ddb",
        store=second,
        now_fn=lambda: t0 + timedelta(hours=6, seconds=1),
        deliver_fn=send,
    )
    assert re_alert.get("duplicate", False) is False
    assert re_alert["id"] != record["id"]
    assert len(second.list_alerts("abc12345")) == 2

    first.save_risk_evaluation("abc12345", {"field_id": "abc12345", "evaluation": {"x": 1}})
    assert second.get_risk_evaluation("abc12345")["evaluation"] == {"x": 1}
    first.set_reply("abc12345", {"text": "ok"})
    assert second.get_reply("abc12345")["text"] == "ok"
    first.delete_reply("abc12345")
    assert second.get_reply("abc12345") is None

    escalated = core.escalate_alert(
        record["id"],
        store=second,
        now_fn=lambda: t0 + timedelta(seconds=1),
        send_fn=lambda field, risk: {
            "channel": "telegram",
            "kind": "escalation",
            "to": "2",
            "ok": True,
        },
    )
    assert escalated["escalation_status"] == "sent"
    duplicate_escalation = core.escalate_alert(
        record["id"],
        store=first,
        now_fn=lambda: t0 + timedelta(seconds=2),
        send_fn=lambda field, risk: {"channel": "telegram", "kind": "escalation", "ok": True},
    )
    assert duplicate_escalation["duplicate"] is True


def test_dynamodb_store_conditional_failure_returns_existing():
    table = FakeDynamoTable()
    store = DynamoDBStateStore(table=table)
    record = {
        "id": "al_existing",
        "field_id": "abc12345",
        "created_at": "2026-12-17T12:00:00+00:00",
        "escalation": {"status": "pending"},
    }
    saved, created = store.create_alert(record)
    assert created is True
    again, created_again = store.create_alert({**record, "status": "other"})
    assert created_again is False
    assert again["id"] == saved["id"]


def test_get_state_store_uses_dynamodb_when_table_is_set(monkeypatch):
    monkeypatch.setenv("FG_STATE_TABLE", "state-table")
    monkeypatch.setattr(state_store, "DynamoDBStateStore", lambda name: ("dynamodb", name))
    assert state_store.get_state_store() == ("dynamodb", "state-table")
    monkeypatch.delenv("FG_STATE_TABLE")
    assert isinstance(state_store.get_state_store(), LocalStateStore)
