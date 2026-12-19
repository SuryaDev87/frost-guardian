"""AWS Lambda entry point for the field registry (API Gateway HTTP API, payload v2).

POST   /fields              register a field
GET    /fields              list fields
GET    /fields/{field_id}   fetch one field (includes family contact details)
PATCH  /fields/{field_id}   update field or contact details
DELETE /fields/{field_id}   delete a field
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
    if method == "POST" and path == "/fields":
        return "POST /fields"
    if method == "GET" and path == "/fields":
        return "GET /fields"
    if method == "GET" and re.fullmatch(r"/fields/[A-Za-z0-9_-]+", path):
        return "GET /fields/{field_id}"
    if method == "PATCH" and re.fullmatch(r"/fields/[A-Za-z0-9_-]+", path):
        return "PATCH /fields/{field_id}"
    if method == "PUT" and re.fullmatch(r"/fields/[A-Za-z0-9_-]+", path):
        return "PATCH /fields/{field_id}"
    if method == "DELETE" and re.fullmatch(r"/fields/[A-Za-z0-9_-]+", path):
        return "DELETE /fields/{field_id}"
    return route


def _path_id(event) -> str:
    path_id = (event.get("pathParameters") or {}).get("field_id")
    if path_id:
        return path_id
    path = event.get("path") or event.get("rawPath") or ""
    return path.rsplit("/", 1)[-1]


def _owner_id(event) -> str | None:
    authorizer = (event.get("requestContext") or {}).get("authorizer") or {}
    lambda_context = authorizer.get("lambda") or {}
    user_id = lambda_context.get("user_id")
    return user_id if isinstance(user_id, str) and user_id else None


def _public_field(field: dict) -> dict:
    return {key: value for key, value in field.items() if key != "owner_id"}


def lambda_handler(event, context=None, store=None):
    store = store or core.get_store()
    route = _route(event)
    owner_id = _owner_id(event)
    try:
        if route == "POST /fields":
            field = store.create(_body(event), owner_id=owner_id)
            return _response(201, _public_field(field))
        if route == "GET /fields":
            return _response(200, [_public_field(field) for field in store.list(owner_id=owner_id)])
        if route == "GET /fields/{field_id}":
            field = store.get(_path_id(event), owner_id=owner_id)
            return (
                _response(200, _public_field(field))
                if field
                else _response(404, {"error": "not found"})
            )
        if route == "PATCH /fields/{field_id}":
            field = store.update(_path_id(event), _body(event), owner_id=owner_id)
            return (
                _response(200, _public_field(field))
                if field
                else _response(404, {"error": "not found"})
            )
        if route == "DELETE /fields/{field_id}":
            field_id = _path_id(event)
            deleted = store.delete(field_id, owner_id=owner_id)
            return (
                _response(200, {"deleted": True, "field_id": field_id})
                if deleted
                else _response(404, {"error": "not found"})
            )
        return _response(404, {"error": f"no route for '{route}'"})
    except (core.ValidationError, json.JSONDecodeError, ValueError) as exc:
        return _response(400, {"error": str(exc)})
