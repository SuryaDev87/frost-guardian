"""Storage for alert workflow state: alerts, risk evaluations, replies and escalations.

Two interchangeable implementations behind one interface:
  * LocalStateStore      - a local JSON file (default, no AWS account)
  * DynamoDBStateStore   - one DynamoDB table with pk/sk keys (cloud mode)

The business logic in core.py never talks to DynamoDB directly.
"""

from __future__ import annotations

import json
import os
import threading
from decimal import Decimal
from pathlib import Path

_STATE_FILENAME = "workflow.json"


class StateStoreError(Exception):
    """Raised when workflow state cannot be read or written."""


def _empty_state() -> dict:
    return {
        "alerts": {},
        "risk_evaluations": {},
        "replies": {},
        "reminders": {},
        "notifications": {},
    }


class LocalStateStore:
    """JSON-file state store for local development and tests."""

    def __init__(self, path: Path | None = None):
        if path is None:
            local_dir = Path(os.getenv("FG_LOCAL_DIR", ".local"))
            path = local_dir / _STATE_FILENAME
        self.path = path
        self._lock = threading.RLock()

    def _read(self) -> dict:
        if not self.path.exists():
            return _empty_state()
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise StateStoreError("workflow state file is unreadable") from exc
        if not isinstance(data, dict):
            return _empty_state()
        state = _empty_state()
        for key in state:
            if isinstance(data.get(key), dict):
                state[key] = data[key]
        return state

    def _write(self, state: dict) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_name(self.path.name + ".tmp")
        tmp.write_text(json.dumps(state, indent=2, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, self.path)

    # ---- alerts ----
    def create_alert(self, record: dict) -> tuple[dict, bool]:
        with self._lock:
            state = self._read()
            existing = state["alerts"].get(record["id"])
            if existing is not None:
                return existing, False
            state["alerts"][record["id"]] = record
            self._write(state)
            return record, True

    def get_alert(self, alert_id: str) -> dict | None:
        with self._lock:
            return self._read()["alerts"].get(alert_id)

    def update_alert(self, record: dict) -> dict:
        with self._lock:
            state = self._read()
            if record["id"] not in state["alerts"]:
                raise StateStoreError("alert not found")
            state["alerts"][record["id"]] = record
            self._write(state)
            return record

    def delete_alert(self, alert_id: str) -> bool:
        with self._lock:
            state = self._read()
            if alert_id not in state["alerts"]:
                return False
            del state["alerts"][alert_id]
            self._write(state)
            return True

    def list_alerts(self, field_id: str | None = None, owner_id: str | None = None) -> list[dict]:
        with self._lock:
            alerts = list(self._read()["alerts"].values())
        if field_id is not None:
            alerts = [alert for alert in alerts if alert.get("field_id") == field_id]
        if owner_id is not None:
            alerts = [alert for alert in alerts if alert.get("owner_id") == owner_id]
        return sorted(alerts, key=lambda alert: alert.get("created_at", ""), reverse=True)

    def claim_escalation(self, alert_id: str, now_iso: str) -> tuple[dict, bool]:
        """Atomically mark escalation as sending unless it is already sent/sending."""
        with self._lock:
            state = self._read()
            record = state["alerts"].get(alert_id)
            if record is None:
                raise StateStoreError("alert not found")
            escalation = record.setdefault("escalation", {})
            if escalation.get("status") in ("sent", "sending"):
                return record, False
            escalation["status"] = "sending"
            escalation["claimed_at"] = now_iso
            state["alerts"][alert_id] = record
            self._write(state)
            return record, True

    # ---- risk evaluations ----
    def save_risk_evaluation(self, field_id: str, record: dict) -> dict:
        with self._lock:
            state = self._read()
            state["risk_evaluations"][field_id] = record
            self._write(state)
            return record

    def get_risk_evaluation(self, field_id: str) -> dict | None:
        with self._lock:
            return self._read()["risk_evaluations"].get(field_id)

    # ---- replies ----
    def set_reply(self, field_id: str, payload: dict) -> None:
        with self._lock:
            state = self._read()
            state["replies"][field_id] = payload
            self._write(state)

    def get_reply(self, field_id: str) -> dict | None:
        with self._lock:
            return self._read()["replies"].get(field_id)

    def delete_reply(self, field_id: str) -> None:
        with self._lock:
            state = self._read()
            if field_id in state["replies"]:
                del state["replies"][field_id]
                self._write(state)

    # ---- reminders ----
    def save_reminder(self, record: dict) -> dict:
        with self._lock:
            state = self._read()
            state["reminders"][record["id"]] = record
            self._write(state)
            return record

    def get_reminder(self, reminder_id: str) -> dict | None:
        with self._lock:
            return self._read()["reminders"].get(reminder_id)

    def list_reminders(
        self, field_id: str | None = None, owner_id: str | None = None
    ) -> list[dict]:
        with self._lock:
            reminders = list(self._read()["reminders"].values())
        if field_id is not None:
            reminders = [r for r in reminders if r.get("field_id") == field_id]
        if owner_id is not None:
            reminders = [r for r in reminders if r.get("owner_id") == owner_id]
        return sorted(reminders, key=lambda r: r.get("due_at", ""))

    def delete_reminder(self, reminder_id: str) -> bool:
        with self._lock:
            state = self._read()
            if reminder_id not in state["reminders"]:
                return False
            del state["reminders"][reminder_id]
            self._write(state)
            return True

    # ---- notifications ----
    def create_notification(self, record: dict) -> tuple[dict, bool]:
        with self._lock:
            state = self._read()
            existing = state["notifications"].get(record["id"])
            if existing is not None:
                return existing, False
            state["notifications"][record["id"]] = record
            self._write(state)
            return record, True

    def get_notification(self, notification_id: str) -> dict | None:
        with self._lock:
            return self._read()["notifications"].get(notification_id)

    def update_notification(self, record: dict) -> dict:
        with self._lock:
            state = self._read()
            if record["id"] not in state["notifications"]:
                raise StateStoreError("notification not found")
            state["notifications"][record["id"]] = record
            self._write(state)
            return record

    def delete_notification(self, notification_id: str) -> bool:
        with self._lock:
            state = self._read()
            if notification_id not in state["notifications"]:
                return False
            del state["notifications"][notification_id]
            self._write(state)
            return True

    def list_notifications(
        self, field_id: str | None = None, owner_id: str | None = None
    ) -> list[dict]:
        with self._lock:
            items = list(self._read()["notifications"].values())
        if field_id is not None:
            items = [n for n in items if n.get("field_id") == field_id]
        if owner_id is not None:
            items = [n for n in items if n.get("owner_id") == owner_id]
        return sorted(items, key=lambda n: n.get("created_at", ""), reverse=True)

    def delete_field_state(self, field_id: str, owner_id: str | None = None) -> dict:
        removed = {
            "alerts": 0,
            "reminders": 0,
            "notifications": 0,
            "risk_evaluations": 0,
            "replies": 0,
        }
        with self._lock:
            state = self._read()
            for bucket in ("alerts", "reminders", "notifications"):
                to_del = [
                    k
                    for k, v in state[bucket].items()
                    if v.get("field_id") == field_id
                    and (owner_id is None or v.get("owner_id") == owner_id)
                ]
                for k in to_del:
                    del state[bucket][k]
                removed[bucket] = len(to_del)
            risk = state["risk_evaluations"].get(field_id)
            if risk and (owner_id is None or risk.get("owner_id") == owner_id):
                del state["risk_evaluations"][field_id]
                removed["risk_evaluations"] = 1
            if field_id in state["replies"] and owner_id is None:
                del state["replies"][field_id]
                removed["replies"] = 1
            elif field_id in state["replies"] and removed["alerts"] > 0:
                del state["replies"][field_id]
                removed["replies"] = 1
            self._write(state)
        return removed


def _to_dynamo(value):
    if isinstance(value, bool) or value is None or isinstance(value, str):
        return value
    if isinstance(value, float):
        return Decimal(str(value))
    if isinstance(value, int):
        return value
    if isinstance(value, list):
        return [_to_dynamo(item) for item in value]
    if isinstance(value, dict):
        return {key: _to_dynamo(item) for key, item in value.items()}
    return str(value)


def _from_dynamo(value):
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    if isinstance(value, list):
        return [_from_dynamo(item) for item in value]
    if isinstance(value, dict):
        return {key: _from_dynamo(item) for key, item in value.items()}
    return value


def _is_conditional_failure(exc: Exception) -> bool:
    response = getattr(exc, "response", None)
    if isinstance(response, dict):
        return response.get("Error", {}).get("Code") == "ConditionalCheckFailedException"
    return type(exc).__name__ == "ConditionalCheckFailedException"


class DynamoDBStateStore:
    """DynamoDB state store on a table with pk (S) and sk (S) keys."""

    def __init__(self, table_name: str | None = None, table=None):
        if table is not None:
            self.table = table
            return
        name = table_name or os.getenv("FG_STATE_TABLE")
        if not name:
            raise StateStoreError("FG_STATE_TABLE is not set")
        import boto3  # imported lazily so local use needs no AWS packages

        kwargs = {}
        endpoint = (
            os.getenv("FG_DYNAMODB_ENDPOINT")
            or os.getenv("AWS_ENDPOINT_URL_DYNAMODB")
            or os.getenv("AWS_ENDPOINT_URL")
        )
        if endpoint:
            # LocalStack / local DynamoDB: no real AWS account or credentials are needed.
            kwargs["endpoint_url"] = endpoint
            kwargs["region_name"] = os.getenv("AWS_DEFAULT_REGION") or "us-east-1"
            kwargs["aws_access_key_id"] = os.getenv("AWS_ACCESS_KEY_ID") or "test"
            kwargs["aws_secret_access_key"] = os.getenv("AWS_SECRET_ACCESS_KEY") or "test"
        elif os.getenv("AWS_DEFAULT_REGION"):
            kwargs["region_name"] = os.getenv("AWS_DEFAULT_REGION")
        self.table = boto3.resource("dynamodb", **kwargs).Table(name)

    @staticmethod
    def _alert_key(alert_id: str) -> dict:
        return {"pk": f"ALERT#{alert_id}", "sk": "META"}

    @staticmethod
    def _risk_key(field_id: str) -> dict:
        return {"pk": f"RISK#{field_id}", "sk": "LATEST"}

    @staticmethod
    def _reply_key(field_id: str) -> dict:
        return {"pk": f"REPLY#{field_id}", "sk": "LATEST"}

    def create_alert(self, record: dict) -> tuple[dict, bool]:
        item = {
            **self._alert_key(record["id"]),
            "type": "alert",
            "data": _to_dynamo(record),
        }
        try:
            self.table.put_item(Item=item, ConditionExpression="attribute_not_exists(pk)")
        except Exception as exc:
            if not _is_conditional_failure(exc):
                raise StateStoreError("could not save alert") from exc
            existing = self.get_alert(record["id"])
            if existing is None:
                raise StateStoreError("duplicate alert could not be read back") from exc
            return existing, False
        return record, True

    def get_alert(self, alert_id: str) -> dict | None:
        item = self.table.get_item(Key=self._alert_key(alert_id)).get("Item")
        if not item:
            return None
        return _from_dynamo(item.get("data", {}))

    def update_alert(self, record: dict) -> dict:
        self.table.put_item(
            Item={
                **self._alert_key(record["id"]),
                "type": "alert",
                "data": _to_dynamo(record),
            }
        )
        return record

    def delete_alert(self, alert_id: str) -> bool:
        if self.get_alert(alert_id) is None:
            return False
        self.table.delete_item(Key=self._alert_key(alert_id))
        return True

    def list_alerts(self, field_id: str | None = None, owner_id: str | None = None) -> list[dict]:
        alerts: list[dict] = []
        start_key = None
        while True:
            kwargs = {
                "FilterExpression": "#t = :alert_type",
                "ExpressionAttributeNames": {"#t": "type"},
                "ExpressionAttributeValues": {":alert_type": "alert"},
            }
            if start_key:
                kwargs["ExclusiveStartKey"] = start_key
            page = self.table.scan(**kwargs)
            for item in page.get("Items", []):
                if item.get("type") != "alert":
                    continue
                record = _from_dynamo(item.get("data", {}))
                if field_id is not None and record.get("field_id") != field_id:
                    continue
                if owner_id is not None and record.get("owner_id") != owner_id:
                    continue
                alerts.append(record)
            start_key = page.get("LastEvaluatedKey")
            if not start_key:
                break
        return sorted(alerts, key=lambda alert: alert.get("created_at", ""), reverse=True)

    def claim_escalation(self, alert_id: str, now_iso: str) -> tuple[dict, bool]:
        try:
            self.table.update_item(
                Key=self._alert_key(alert_id),
                UpdateExpression="SET #d.#e.#s = :sending, #d.#e.#c = :claimed",
                ConditionExpression=(
                    "attribute_exists(pk) AND #d.#e.#s <> :sent AND #d.#e.#s <> :sending"
                ),
                ExpressionAttributeNames={
                    "#d": "data",
                    "#e": "escalation",
                    "#s": "status",
                    "#c": "claimed_at",
                },
                ExpressionAttributeValues={
                    ":sending": "sending",
                    ":sent": "sent",
                    ":claimed": now_iso,
                },
            )
        except Exception as exc:
            if not _is_conditional_failure(exc):
                raise StateStoreError("could not claim escalation") from exc
            existing = self.get_alert(alert_id)
            if existing is None:
                raise StateStoreError("alert not found") from exc
            return existing, False
        record = self.get_alert(alert_id)
        if record is None:
            raise StateStoreError("alert not found after claim")
        return record, True

    def save_risk_evaluation(self, field_id: str, record: dict) -> dict:
        self.table.put_item(
            Item={
                **self._risk_key(field_id),
                "type": "risk_evaluation",
                "data": _to_dynamo(record),
            }
        )
        return record

    def get_risk_evaluation(self, field_id: str) -> dict | None:
        item = self.table.get_item(Key=self._risk_key(field_id)).get("Item")
        if not item:
            return None
        return _from_dynamo(item.get("data", {}))

    def set_reply(self, field_id: str, payload: dict) -> None:
        self.table.put_item(
            Item={
                **self._reply_key(field_id),
                "type": "reply",
                "data": _to_dynamo(payload),
            }
        )

    def get_reply(self, field_id: str) -> dict | None:
        item = self.table.get_item(Key=self._reply_key(field_id)).get("Item")
        if not item:
            return None
        return _from_dynamo(item.get("data", {}))

    def delete_reply(self, field_id: str) -> None:
        self.table.delete_item(Key=self._reply_key(field_id))

    # ---- reminders ----
    @staticmethod
    def _reminder_key(reminder_id: str) -> dict:
        return {"pk": f"REMINDER#{reminder_id}", "sk": "META"}

    @staticmethod
    def _notification_key(notification_id: str) -> dict:
        return {"pk": f"NOTIFICATION#{notification_id}", "sk": "META"}

    def save_reminder(self, record: dict) -> dict:
        self.table.put_item(
            Item={
                **self._reminder_key(record["id"]),
                "type": "reminder",
                "data": _to_dynamo(record),
            }
        )
        return record

    def get_reminder(self, reminder_id: str) -> dict | None:
        item = self.table.get_item(Key=self._reminder_key(reminder_id)).get("Item")
        if not item:
            return None
        return _from_dynamo(item.get("data", {}))

    def list_reminders(
        self, field_id: str | None = None, owner_id: str | None = None
    ) -> list[dict]:
        reminders = self._scan_type("reminder")
        if field_id is not None:
            reminders = [r for r in reminders if r.get("field_id") == field_id]
        if owner_id is not None:
            reminders = [r for r in reminders if r.get("owner_id") == owner_id]
        return sorted(reminders, key=lambda r: r.get("due_at", ""))

    def delete_reminder(self, reminder_id: str) -> bool:
        if self.get_reminder(reminder_id) is None:
            return False
        self.table.delete_item(Key=self._reminder_key(reminder_id))
        return True

    # ---- notifications ----
    def create_notification(self, record: dict) -> tuple[dict, bool]:
        item = {
            **self._notification_key(record["id"]),
            "type": "notification",
            "data": _to_dynamo(record),
        }
        try:
            self.table.put_item(Item=item, ConditionExpression="attribute_not_exists(pk)")
        except Exception as exc:
            if not _is_conditional_failure(exc):
                raise StateStoreError("could not save notification") from exc
            existing = self.get_notification(record["id"])
            if existing is None:
                raise StateStoreError("duplicate notification could not be read back") from exc
            return existing, False
        return record, True

    def get_notification(self, notification_id: str) -> dict | None:
        item = self.table.get_item(Key=self._notification_key(notification_id)).get("Item")
        if not item:
            return None
        return _from_dynamo(item.get("data", {}))

    def update_notification(self, record: dict) -> dict:
        self.table.put_item(
            Item={
                **self._notification_key(record["id"]),
                "type": "notification",
                "data": _to_dynamo(record),
            }
        )
        return record

    def delete_notification(self, notification_id: str) -> bool:
        if self.get_notification(notification_id) is None:
            return False
        self.table.delete_item(Key=self._notification_key(notification_id))
        return True

    def list_notifications(
        self, field_id: str | None = None, owner_id: str | None = None
    ) -> list[dict]:
        items = self._scan_type("notification")
        if field_id is not None:
            items = [n for n in items if n.get("field_id") == field_id]
        if owner_id is not None:
            items = [n for n in items if n.get("owner_id") == owner_id]
        return sorted(items, key=lambda n: n.get("created_at", ""), reverse=True)

    def delete_field_state(self, field_id: str, owner_id: str | None = None) -> dict:
        removed = {
            "alerts": 0,
            "reminders": 0,
            "notifications": 0,
            "risk_evaluations": 0,
            "replies": 0,
        }
        for rec in self.list_alerts(field_id, owner_id=owner_id):
            self.table.delete_item(Key=self._alert_key(rec["id"]))
            removed["alerts"] += 1
        for rec in self.list_reminders(field_id, owner_id=owner_id):
            self.table.delete_item(Key=self._reminder_key(rec["id"]))
            removed["reminders"] += 1
        for rec in self.list_notifications(field_id, owner_id=owner_id):
            self.table.delete_item(Key=self._notification_key(rec["id"]))
            removed["notifications"] += 1
        risk = self.get_risk_evaluation(field_id)
        if risk and (owner_id is None or risk.get("owner_id") == owner_id):
            self.table.delete_item(Key=self._risk_key(field_id))
            removed["risk_evaluations"] = 1
        if owner_id is None or removed["alerts"] > 0:
            self.delete_reply(field_id)
            removed["replies"] = 1
        return removed

    def _scan_type(self, item_type: str) -> list[dict]:
        items: list[dict] = []
        start_key = None
        while True:
            kwargs = {
                "FilterExpression": "#t = :item_type",
                "ExpressionAttributeNames": {"#t": "type"},
                "ExpressionAttributeValues": {":item_type": item_type},
            }
            if start_key:
                kwargs["ExclusiveStartKey"] = start_key
            page = self.table.scan(**kwargs)
            for item in page.get("Items", []):
                if item.get("type") == item_type:
                    items.append(_from_dynamo(item.get("data", {})))
            start_key = page.get("LastEvaluatedKey")
            if not start_key:
                break
        return items


def get_state_store():
    table_name = os.getenv("FG_STATE_TABLE")
    return DynamoDBStateStore(table_name) if table_name else LocalStateStore()
