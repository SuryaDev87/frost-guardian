"""AWS Lambda entry point for Frost Guardian user authentication.

POST  /auth/signup  register with name, email, mobile, password
POST  /auth/login   log in using name, email, or mobile + password
GET   /auth/me      fetch current signed-in user profile
PATCH /auth/me      update name, preferred_language, or avatar_url
DELETE /auth/me     delete current signed-in user account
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
    if method == "POST" and path == "/auth/signup":
        return "POST /auth/signup"
    if method == "POST" and path == "/auth/login":
        return "POST /auth/login"
    if method == "GET" and path == "/auth/me":
        return "GET /auth/me"
    if method in ("PATCH", "PUT") and path == "/auth/me":
        return "PATCH /auth/me"
    if method == "DELETE" and path == "/auth/me":
        return "DELETE /auth/me"
    if method == "POST" and re.fullmatch(r"/auth/logout", path):
        return "POST /auth/logout"
    return route


def _bearer_user_id(event) -> str:
    auth_ctx = (event.get("requestContext") or {}).get("authorizer", {}).get("lambda", {})
    if auth_ctx.get("user_id"):
        return str(auth_ctx["user_id"])
    headers = event.get("headers") or {}
    auth_header = ""
    for key, val in headers.items():
        if str(key).lower() == "authorization":
            auth_header = str(val or "")
            break
    if auth_header.lower().startswith("bearer "):
        token = auth_header[7:].strip()
        return str(core.verify_token(token)["sub"])
    raise core.AuthUnauthorizedError("missing authorization token")


def lambda_handler(event, context=None, store=None):
    store = store or core.get_user_store()
    route = _route(event)
    try:
        if route == "POST /auth/signup":
            payload = _body(event)
            result = core.register_user(
                name=payload.get("name", ""),
                email=payload.get("email", ""),
                mobile=payload.get("mobile", ""),
                password=payload.get("password", ""),
                preferred_language=payload.get("preferred_language", "en"),
                avatar_url=payload.get("avatar_url"),
                store=store,
            )
            return _response(201, result)
        if route == "POST /auth/login":
            payload = _body(event)
            identifier = (
                payload.get("identifier")
                or payload.get("email")
                or payload.get("mobile")
                or payload.get("name")
                or ""
            )
            result = core.authenticate(
                identifier=identifier,
                password=payload.get("password", ""),
                store=store,
            )
            return _response(200, result)
        if route == "GET /auth/me":
            user_id = _bearer_user_id(event)
            return _response(200, {"user": core.get_current_user(user_id, store=store)})
        if route == "PATCH /auth/me":
            user_id = _bearer_user_id(event)
            payload = _body(event)
            return _response(200, {"user": core.update_user_profile(user_id, payload, store=store)})
        if route == "DELETE /auth/me":
            user_id = _bearer_user_id(event)
            return _response(200, core.delete_user_account(user_id, store=store))
        return _response(404, {"error": f"no route for '{route}'"})
    except core.AuthConflictError as exc:
        return _response(409, {"error": str(exc)})
    except core.AuthUnauthorizedError as exc:
        return _response(401, {"error": str(exc)})
    except core.UserNotFound as exc:
        return _response(404, {"error": str(exc)})
    except (core.AuthError, ValueError, json.JSONDecodeError, TypeError) as exc:
        return _response(400, {"error": str(exc)})
