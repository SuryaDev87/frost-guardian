"""API Gateway HTTP API v2 simple-response Lambda Authorizer."""

from __future__ import annotations

try:
    import core
except ImportError:
    from . import core


def extract_bearer_token(event: dict) -> str:
    headers = event.get("headers") or {}
    for key, value in headers.items():
        if str(key).lower() == "authorization":
            text = str(value or "").strip()
            if text.lower().startswith("bearer "):
                return text[7:].strip()
    identity = event.get("identitySource")
    if isinstance(identity, list) and identity:
        text = str(identity[0] or "").strip()
        if text.lower().startswith("bearer "):
            return text[7:].strip()
    return ""


def lambda_handler(event, context=None):
    token = extract_bearer_token(event or {})
    if not token:
        return {"isAuthorized": False}
    try:
        claims = core.verify_token(token)
    except core.AuthError:
        return {"isAuthorized": False}
    return {
        "isAuthorized": True,
        "context": {
            "user_id": str(claims["sub"]),
            "email": str(claims.get("email", "")),
            "name": str(claims.get("name", "")),
        },
    }
