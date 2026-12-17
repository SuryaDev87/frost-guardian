"""AWS Lambda entry point for the field registry (API Gateway HTTP API, payload v2).

POST /fields              register a field
GET  /fields              list fields
GET  /fields/{field_id}   fetch one field
"""

import json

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


def lambda_handler(event, context=None, store=None):
    store = store or core.get_store()
    route = event.get("routeKey", "")
    try:
        if route == "POST /fields":
            return _response(201, store.create(json.loads(event.get("body") or "{}")))
        if route == "GET /fields":
            return _response(200, store.list())
        if route == "GET /fields/{field_id}":
            field = store.get((event.get("pathParameters") or {}).get("field_id", ""))
            return _response(200, field) if field else _response(404, {"error": "not found"})
        return _response(404, {"error": f"no route for '{route}'"})
    except (core.ValidationError, json.JSONDecodeError) as exc:
        return _response(400, {"error": str(exc)})
