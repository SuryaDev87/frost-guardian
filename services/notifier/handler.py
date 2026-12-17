"""AWS Lambda entry point for the notifier.

POST /notify/alert        body: {"field": {...}, "risk": {...}, "note": ""}
POST /notify/escalation   body: {"field": {...}, "risk": {...}}
"""

import json

try:
    import core
except ImportError:
    from . import core


def _response(status: int, body: dict) -> dict:
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(body, ensure_ascii=False),
    }


def lambda_handler(event, context=None):
    route = event.get("routeKey", "")
    try:
        payload = json.loads(event.get("body") or "{}")
        if route == "POST /notify/alert":
            result = core.send_frost_alert(
                payload["field"], payload["risk"], payload.get("note", "")
            )
        elif route == "POST /notify/escalation":
            result = core.send_escalation(payload["field"], payload["risk"])
        else:
            return _response(404, {"error": f"no route for '{route}'"})
        return _response(200, result)
    except (KeyError, json.JSONDecodeError):
        return _response(400, {"error": "body must be JSON with field and risk"})
    except core.NotifierError as exc:
        return _response(400, {"error": str(exc)})
