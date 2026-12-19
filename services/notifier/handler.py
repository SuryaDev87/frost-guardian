"""AWS Lambda entry point for the notifier.

Alert workflow routes:
  POST /alerts                       body: {field, risk, decision, note?, cycle_key?}
  GET  /alerts[?field_id=...]        list alert history
  GET  /alerts/{alert_id}            fetch one alert
  POST /alerts/{alert_id}/ack        record parent acknowledgement
  POST /alerts/{alert_id}/escalate   request escalation (safety checks apply)
  POST /risk-evaluations             save the latest risk evaluation for a field
  GET  /risk-evaluations/{field_id}  fetch the latest risk evaluation for a field

Legacy delivery routes:
  POST /notify/alert                 body: {"field": {...}, "risk": {...}, "note": ""}
  POST /notify/escalation            body: {"field": {...}, "risk": {...}}

Reminder routes:
  POST   /reminders                  body: {field_id, interval_hours} create or reschedule
  GET    /reminders[?field_id=...]   list active reminders
  DELETE /reminders/{reminder_id}    cancel a reminder
  POST   /reminders/{id}/complete    advance a reminder after a scheduled recheck

Notification routes:
  GET  /notifications[?field_id=...] unified in-app history + unread count
  POST /notifications/test           dev-only test notification (guarded)
  POST /notifications/{id}/ack       acknowledge an alert or notification
"""

from __future__ import annotations

import base64
import json
import re

try:
    import core
except ImportError:
    from . import core


def _response(status: int, body) -> dict:
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(body, ensure_ascii=False),
    }


def _body(event) -> dict:
    raw = event.get("body") or "{}"
    if event.get("isBase64Encoded"):
        raw = base64.b64decode(raw).decode("utf-8")
    payload = json.loads(raw)
    if not isinstance(payload, dict):
        raise ValueError("body must be a JSON object")
    return payload


def _route(event) -> str:
    route = event.get("routeKey", "")
    if route:
        return route
    method = event.get("httpMethod") or event.get("requestContext", {}).get("http", {}).get(
        "method", ""
    )
    path = event.get("path") or event.get("rawPath") or ""
    if method == "GET" and re.fullmatch(r"/alerts", path):
        return "GET /alerts"
    if method == "POST" and re.fullmatch(r"/alerts", path):
        return "POST /alerts"
    if method == "POST" and path == "/alerts/test":
        return "POST /alerts/test"
    if method == "GET" and re.fullmatch(r"/alerts/[A-Za-z0-9_-]+", path):
        return "GET /alerts/{alert_id}"
    if method == "DELETE" and re.fullmatch(r"/alerts/[A-Za-z0-9_-]+", path):
        return "DELETE /alerts/{alert_id}"
    if method == "POST" and re.fullmatch(r"/alerts/[A-Za-z0-9_-]+/ack", path):
        return "POST /alerts/{alert_id}/ack"
    if method == "POST" and re.fullmatch(r"/alerts/[A-Za-z0-9_-]+/escalate", path):
        return "POST /alerts/{alert_id}/escalate"
    if method == "POST" and path == "/risk-evaluations":
        return "POST /risk-evaluations"
    if method == "GET" and re.fullmatch(r"/risk-evaluations/[A-Za-z0-9_-]+", path):
        return "GET /risk-evaluations/{field_id}"
    if method == "POST" and path == "/notify/alert":
        return "POST /notify/alert"
    if method == "POST" and path == "/notify/escalation":
        return "POST /notify/escalation"
    if method == "POST" and path == "/reminders":
        return "POST /reminders"
    if method == "GET" and path == "/reminders":
        return "GET /reminders"
    if method == "DELETE" and re.fullmatch(r"/reminders/[A-Za-z0-9_-]+", path):
        return "DELETE /reminders/{reminder_id}"
    if method == "POST" and re.fullmatch(r"/reminders/[A-Za-z0-9_-]+/complete", path):
        return "POST /reminders/{reminder_id}/complete"
    if method == "GET" and path == "/notifications":
        return "GET /notifications"
    if method == "POST" and path == "/notifications":
        return "POST /notifications"
    if method == "POST" and path == "/notifications/test":
        return "POST /notifications/test"
    if method == "POST" and re.fullmatch(r"/notifications/[A-Za-z0-9_-]+/ack", path):
        return "POST /notifications/{notification_id}/ack"
    if method == "DELETE" and re.fullmatch(r"/notifications/[A-Za-z0-9_-]+", path):
        return "DELETE /notifications/{notification_id}"
    if method == "DELETE" and re.fullmatch(r"/fields/[A-Za-z0-9_-]+/state", path):
        return "DELETE /fields/{field_id}/state"
    return route


def _path_id(event) -> str:
    return (event.get("pathParameters") or {}).get("alert_id", "")


def _path_param(event, name: str) -> str:
    params = event.get("pathParameters") or {}
    return str(params.get(name) or "")


def _owner_id(event) -> str | None:
    authorizer = (event.get("requestContext") or {}).get("authorizer") or {}
    lambda_context = authorizer.get("lambda") or {}
    user_id = lambda_context.get("user_id")
    return user_id if isinstance(user_id, str) and user_id else None


def lambda_handler(event, context=None, store=None):
    route = _route(event)
    owner_id = _owner_id(event)
    store = store or core.get_state_store()
    try:
        if route == "POST /alerts":
            payload = _body(event)
            field = payload["field"]
            if isinstance(field, dict):
                field = {key: value for key, value in field.items() if key != "owner_id"}
            record = core.create_alert(
                field,
                payload["risk"],
                payload.get("decision"),
                note=payload.get("note", ""),
                cycle_key=payload.get("cycle_key"),
                owner_id=owner_id,
                store=store,
            )
            duplicate = bool(record.get("duplicate"))
            return _response(
                200 if duplicate else 201, core.public_alert(record) | {"duplicate": duplicate}
            )
        if route == "POST /alerts/test":
            if not core.dev_endpoints_enabled():
                return _response(403, {"error": "test endpoints are disabled in this environment"})
            payload = _body(event) if (event.get("body") or "").strip() else {}
            field_payload = payload.get("field")
            if not isinstance(field_payload, dict) or not field_payload.get("field_id"):
                field_payload = {
                    "field_id": payload.get("field_id") or "devtest01",
                    "name": payload.get("field_name") or "Dev Test Field",
                    "crop": payload.get("crop") or "mustard",
                    "stage": payload.get("stage") or "flowering",
                    "parent_name": payload.get("parent_name") or "Parent",
                    "child_name": payload.get("child_name") or "Child",
                    "language": payload.get("language") or "en",
                }
            now_utc = core._now()
            worst_hour = payload.get("worst_hour") or now_utc.strftime("%Y-%m-%dT04:00")
            cycle_key = f"dev-{now_utc.isoformat()}"
            min_temp = float(
                payload.get("min_temp_c") if payload.get("min_temp_c") is not None else -1.0
            )
            risk_payload = {
                "score": float(payload.get("score") or 95),
                "risk_level": "critical",
                "confidence": "high",
                "worst_hour": worst_hour,
                "min_temp_c": min_temp,
                "recommendations": ["Dev test frost alert triggered manually from Settings."],
            }
            record = core.create_alert(
                field_payload,
                risk_payload,
                "alert",
                note=str(payload.get("note") or ""),
                cycle_key=cycle_key,
                owner_id=owner_id,
                store=store,
            )
            return _response(201, core.public_alert(record))
        if route == "GET /alerts":
            params = event.get("queryStringParameters") or {}
            records = core.list_alert_records(
                params.get("field_id"), store=store, owner_id=owner_id
            )
            alerts = [core.public_alert(record) for record in records]
            return _response(200, {"alerts": alerts, "count": len(alerts)})
        if route == "GET /alerts/{alert_id}":
            record = core.get_alert_record(_path_id(event), store=store, owner_id=owner_id)
            return _response(200, core.public_alert(record))
        if route == "DELETE /alerts/{alert_id}":
            result = core.delete_alert_record(_path_id(event), owner_id=owner_id, store=store)
            return _response(200, result)
        if route == "POST /alerts/{alert_id}/ack":
            payload = _body(event) if (event.get("body") or "").strip() else {}
            record = core.record_acknowledgement(
                _path_id(event),
                text=payload.get("text", ""),
                source=payload.get("source", "api"),
                owner_id=owner_id,
                store=store,
            )
            return _response(200, core.public_alert(record))
        if route == "POST /alerts/{alert_id}/escalate":
            record = core.escalate_alert(_path_id(event), store=store, owner_id=owner_id)
            return _response(
                200,
                core.public_alert(record)
                | {
                    "duplicate": bool(record.get("duplicate")),
                    "escalated": bool(record.get("escalated")),
                },
            )
        if route == "POST /risk-evaluations":
            payload = _body(event)
            record = core.save_risk_evaluation(
                payload["field_id"],
                payload["evaluation"],
                payload.get("context"),
                store=store,
                owner_id=owner_id,
            )
            return _response(200, record)
        if route == "GET /risk-evaluations/{field_id}":
            field_id = (event.get("pathParameters") or {}).get("field_id", "")
            record = core.get_risk_evaluation(field_id, store=store, owner_id=owner_id)
            return _response(200, record) if record else _response(404, {"error": "not found"})
        if route == "POST /notify/alert":
            payload = _body(event)
            result = core.send_frost_alert(
                payload["field"], payload["risk"], payload.get("note", "")
            )
            return _response(200, result)
        if route == "POST /notify/escalation":
            payload = _body(event)
            result = core.send_escalation(payload["field"], payload["risk"])
            return _response(200, result)
        if route == "POST /reminders":
            payload = _body(event)
            record = core.create_reminder(
                payload.get("field_id"),
                payload.get("interval_hours"),
                message=payload.get("message") or "",
                owner_id=owner_id,
                store=store,
            )
            return _response(200 if record.get("rescheduled") else 201, record)
        if route == "GET /reminders":
            params = event.get("queryStringParameters") or {}
            reminders = core.list_reminders(params.get("field_id"), owner_id=owner_id, store=store)
            return _response(200, {"reminders": reminders, "count": len(reminders)})
        if route == "DELETE /reminders/{reminder_id}":
            reminder_id = _path_param(event, "reminder_id")
            core.cancel_reminder(reminder_id, owner_id=owner_id, store=store)
            return _response(200, {"cancelled": True, "reminder_id": reminder_id})
        if route == "POST /reminders/{reminder_id}/complete":
            payload = _body(event)
            reminder_id = _path_param(event, "reminder_id")
            record = core.complete_reminder(
                reminder_id,
                checked_at=payload.get("checked_at"),
                risk_level=payload.get("risk_level"),
                decision=payload.get("decision"),
                score=payload.get("score"),
                check_status=payload.get("check_status", "ok"),
                store=store,
                owner_id=owner_id,
            )
            return _response(200, record)
        if route == "GET /notifications":
            params = event.get("queryStringParameters") or {}
            feed = core.list_notification_feed(
                params.get("field_id"), store=store, owner_id=owner_id
            )
            return _response(200, feed)
        if route == "POST /notifications":
            payload = _body(event)
            record = core.create_notification(
                field_id=payload.get("field_id"),
                notification_type=payload.get("type", "reminder"),
                title=payload.get("title", ""),
                message=payload.get("message", ""),
                risk_level=payload.get("risk_level"),
                decision=payload.get("decision"),
                recommendation=payload.get("recommendation"),
                alert_id=payload.get("alert_id"),
                field_name=payload.get("field_name"),
                crop=payload.get("crop"),
                custom_note=payload.get("custom_note"),
                parent_name=payload.get("parent_name"),
                child_name=payload.get("child_name"),
                worst_hour=payload.get("worst_hour"),
                min_temp_c=payload.get("min_temp_c"),
                score=payload.get("score"),
                check_status=payload.get("check_status"),
                notification_id=payload.get("notification_id"),
                simulated=bool(payload.get("simulated")),
                owner_id=owner_id,
                store=store,
            )
            return _response(200 if record.get("duplicate") else 201, record)
        if route == "POST /notifications/test":
            if not core.dev_endpoints_enabled():
                return _response(403, {"error": "test endpoints are disabled in this environment"})
            payload = _body(event) if (event.get("body") or "").strip() else {}
            field_id = payload.get("field_id") or None
            field_name = payload.get("field_name") or None
            message = payload.get("message") or (
                "This is a test in-app notification from Frost Guardian. "
                "It was stored in the app inbox; no external message was sent."
            )
            record = core.create_notification(
                field_id=field_id,
                notification_type="test",
                title="Test notification",
                message=message,
                field_name=field_name,
                owner_id=owner_id,
                store=store,
            )
            return _response(201, record)
        if route == "POST /notifications/{notification_id}/ack":
            payload = _body(event) if (event.get("body") or "").strip() else {}
            record = core.acknowledge_feed_item(
                _path_param(event, "notification_id"),
                text=payload.get("text", ""),
                source=payload.get("source", "api"),
                owner_id=owner_id,
                store=store,
            )
            return _response(200, record)
        if route == "DELETE /notifications/{notification_id}":
            result = core.delete_notification_record(
                _path_param(event, "notification_id"),
                owner_id=owner_id,
                store=store,
            )
            return _response(200, result)
        if route == "DELETE /fields/{field_id}/state":
            field_id = _path_param(event, "field_id")
            removed = core.delete_field_state(field_id, owner_id=owner_id, store=store)
            return _response(200, {"deleted": True, "field_id": field_id, "removed": removed})
        return _response(404, {"error": f"no route for '{route}'"})
    except (core.AlertNotFound, core.ReminderNotFound, core.NotificationNotFound) as exc:
        return _response(404, {"error": str(exc)})
    except core.AlertRefused as exc:
        return _response(409, {"error": str(exc), "refused": True})
    except core.NotifierError as exc:
        return _response(400, {"error": str(exc)})
    except TypeError as exc:
        return _response(400, {"error": f"invalid request body: {exc}"})
    except (KeyError, json.JSONDecodeError, ValueError) as exc:
        return _response(400, {"error": f"invalid request body: {exc}"})
