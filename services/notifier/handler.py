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
    if method == "GET" and re.fullmatch(r"/alerts/[A-Za-z0-9_-]+", path):
        return "GET /alerts/{alert_id}"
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
    return route


def _path_id(event) -> str:
    return (event.get("pathParameters") or {}).get("alert_id", "")


def lambda_handler(event, context=None, store=None):
    route = _route(event)
    store = store or core.get_state_store()
    try:
        if route == "POST /alerts":
            payload = _body(event)
            record = core.create_alert(
                payload["field"],
                payload["risk"],
                payload.get("decision"),
                note=payload.get("note", ""),
                cycle_key=payload.get("cycle_key"),
                store=store,
            )
            duplicate = bool(record.get("duplicate"))
            return _response(
                200 if duplicate else 201, core.public_alert(record) | {"duplicate": duplicate}
            )
        if route == "GET /alerts":
            params = event.get("queryStringParameters") or {}
            records = core.list_alert_records(params.get("field_id"), store=store)
            alerts = [core.public_alert(record) for record in records]
            return _response(200, {"alerts": alerts, "count": len(alerts)})
        if route == "GET /alerts/{alert_id}":
            record = core.get_alert_record(_path_id(event), store=store)
            return _response(200, core.public_alert(record))
        if route == "POST /alerts/{alert_id}/ack":
            payload = _body(event) if (event.get("body") or "").strip() else {}
            record = core.record_acknowledgement(
                _path_id(event),
                text=payload.get("text", ""),
                source=payload.get("source", "api"),
                store=store,
            )
            return _response(200, core.public_alert(record))
        if route == "POST /alerts/{alert_id}/escalate":
            record = core.escalate_alert(_path_id(event), store=store)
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
                payload["field_id"], payload["evaluation"], payload.get("context"), store=store
            )
            return _response(200, record)
        if route == "GET /risk-evaluations/{field_id}":
            field_id = (event.get("pathParameters") or {}).get("field_id", "")
            record = core.get_risk_evaluation(field_id, store=store)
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
        return _response(404, {"error": f"no route for '{route}'"})
    except core.AlertNotFound as exc:
        return _response(404, {"error": str(exc)})
    except core.AlertRefused as exc:
        return _response(409, {"error": str(exc), "refused": True})
    except core.NotifierError as exc:
        return _response(400, {"error": str(exc)})
    except (KeyError, json.JSONDecodeError, ValueError) as exc:
        return _response(400, {"error": f"invalid request body: {exc}"})
