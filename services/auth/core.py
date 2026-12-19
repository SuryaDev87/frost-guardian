"""Authentication business logic: user registration, multi-identifier login, and HMAC tokens.

Standard library only. Passwords use PBKDF2-HMAC-SHA256 with random 16-byte salts.
Tokens use HMAC-SHA256 signed base64url JSON claims (`FG_AUTH_SECRET`).
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import time
import uuid
from datetime import UTC, datetime
from pathlib import Path

from .store import get_user_store

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_MOBILE_RE = re.compile(r"^\+?[0-9][0-9\s()-]{5,19}$")
_SAFE_ID = re.compile(r"[A-Za-z0-9_-]{1,64}")
_AVATAR_RE = re.compile(r"^data:image/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$")
SUPPORTED_LANGUAGES = ("en", "hi", "te", "ta", "kn", "ml", "bn", "mr", "gu", "or", "pa")
MAX_AVATAR_CHARS = 220_000
PBKDF2_ITERATIONS = 200_000
TOKEN_TTL_SECONDS = 7 * 24 * 3600

_FALLBACK_SECRET: str | None = None


class AuthError(ValueError):
    """Raised when auth validation fails."""


class AuthConflictError(AuthError):
    """Raised on duplicate email/mobile or ambiguous display name."""


class AuthUnauthorizedError(AuthError):
    """Raised when credentials or token are invalid or expired."""


class UserNotFound(AuthError):
    """Raised when the user does not exist."""


def local_dir() -> Path:
    return Path(os.getenv("FG_LOCAL_DIR", ".local"))


def _auth_secret() -> str:
    global _FALLBACK_SECRET
    env_secret = os.getenv("FG_AUTH_SECRET", "").strip()
    if env_secret:
        if len(env_secret) < 32:
            raise RuntimeError("FG_AUTH_SECRET must be at least 32 characters")
        return env_secret
    secret_path = local_dir() / ".auth_secret"
    if secret_path.exists():
        stored = secret_path.read_text(encoding="utf-8").strip()
        if len(stored) >= 32:
            return stored
    try:
        secret_path.parent.mkdir(parents=True, exist_ok=True)
        generated = secrets.token_hex(32)
        tmp = secret_path.with_name(".auth_secret.tmp")
        tmp.write_text(generated, encoding="utf-8")
        os.replace(tmp, secret_path)
        return generated
    except OSError:
        if _FALLBACK_SECRET is None:
            _FALLBACK_SECRET = secrets.token_hex(32)
        return _FALLBACK_SECRET


def normalize_name(name: str) -> str:
    if not isinstance(name, str):
        raise AuthError("name is required")
    cleaned = " ".join(name.strip().split())
    if len(cleaned) < 2 or len(cleaned) > 80:
        raise AuthError("name must be between 2 and 80 characters")
    return cleaned


def normalize_email(email: str) -> str:
    if not isinstance(email, str):
        raise AuthError("email is required")
    cleaned = email.strip().lower()
    if not cleaned or len(cleaned) > 120 or not _EMAIL_RE.fullmatch(cleaned):
        raise AuthError("enter a valid email address")
    return cleaned


def normalize_mobile(mobile: str) -> tuple[str, str]:
    """Return (formatted_mobile, canonical_lookup_key)."""
    if not isinstance(mobile, str):
        raise AuthError("mobile number is required")
    cleaned = mobile.strip()
    digits = re.sub(r"\D", "", cleaned)
    if not _MOBILE_RE.fullmatch(cleaned) or not 7 <= len(digits) <= 15:
        raise AuthError("mobile number must contain 7 to 15 digits")
    canonical = digits[-10:] if len(digits) >= 10 else digits
    return cleaned, canonical


def validate_password(password: str) -> str:
    if not isinstance(password, str) or len(password) < 6 or len(password) > 128:
        raise AuthError("password must be 6 to 128 characters")
    return password


def hash_password(password: str, salt_hex: str | None = None) -> tuple[str, str]:
    salt = bytes.fromhex(salt_hex) if salt_hex else secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS)
    return salt.hex(), digest.hex()


def verify_password(password: str, salt_hex: str, expected_hash: str) -> bool:
    if not password or not salt_hex or not expected_hash:
        return False
    try:
        _, candidate = hash_password(password, salt_hex=salt_hex)
    except ValueError:
        return False
    return hmac.compare_digest(candidate, expected_hash)


def public_user(record: dict) -> dict:
    return {
        "user_id": record["user_id"],
        "name": record["name"],
        "email": record["email"],
        "mobile": record["mobile"],
        "preferred_language": record.get("preferred_language", "en"),
        "avatar_url": record.get("avatar_url") or None,
        "created_at": record.get("created_at"),
    }


def _b64_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def _b64_decode(text: str) -> bytes:
    padding = "=" * (-len(text) % 4)
    return base64.urlsafe_b64decode(text + padding)


def issue_token(user: dict, ttl_seconds: int = TOKEN_TTL_SECONDS) -> str:
    now = int(time.time())
    payload = {
        "sub": user["user_id"],
        "name": user["name"],
        "email": user["email"],
        "mobile": user["mobile"],
        "iat": now,
        "exp": now + ttl_seconds,
    }
    encoded = _b64_encode(json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode())
    sig = hmac.new(
        _auth_secret().encode("utf-8"), encoded.encode("ascii"), hashlib.sha256
    ).hexdigest()
    return f"fg1.{encoded}.{sig}"


def verify_token(token: str) -> dict:
    if not isinstance(token, str) or not token.startswith("fg1."):
        raise AuthUnauthorizedError("invalid or missing token")
    parts = token.split(".")
    if len(parts) != 3:
        raise AuthUnauthorizedError("malformed token")
    _, encoded, sig = parts
    expected = hmac.new(
        _auth_secret().encode("utf-8"), encoded.encode("ascii"), hashlib.sha256
    ).hexdigest()
    if not hmac.compare_digest(sig, expected):
        raise AuthUnauthorizedError("invalid token signature")
    try:
        claims = json.loads(_b64_decode(encoded).decode("utf-8"))
    except (ValueError, UnicodeDecodeError) as exc:
        raise AuthUnauthorizedError("corrupted token payload") from exc
    if not isinstance(claims, dict) or not _SAFE_ID.fullmatch(str(claims.get("sub") or "")):
        raise AuthUnauthorizedError("invalid token claims")
    if int(claims.get("exp") or 0) <= int(time.time()):
        raise AuthUnauthorizedError("session expired; sign in again")
    return claims


def validate_avatar_url(raw_avatar: object) -> str | None:
    """Validate optional base64 image data URI for user avatar storage."""
    if raw_avatar in (None, ""):
        return None
    avatar_str = str(raw_avatar).strip()
    if len(avatar_str) > MAX_AVATAR_CHARS or not _AVATAR_RE.fullmatch(avatar_str):
        raise AuthError("avatar_url must be a valid PNG/JPEG/WebP/GIF image under 150 KB")
    return avatar_str


def register_user(
    name: str,
    email: str,
    mobile: str,
    password: str,
    preferred_language: str = "en",
    avatar_url: str | None = None,
    store=None,
) -> dict:
    store = store or get_user_store()
    clean_name = normalize_name(name)
    clean_email = normalize_email(email)
    clean_mobile, m_key = normalize_mobile(mobile)
    clean_pw = validate_password(password)
    clean_avatar = validate_avatar_url(avatar_url)
    lang = str(preferred_language or "en").strip().lower()
    if lang not in SUPPORTED_LANGUAGES:
        lang = "en"
    salt_hex, pw_hash = hash_password(clean_pw)
    now_iso = datetime.now(UTC).isoformat()
    record = {
        "user_id": "u_" + uuid.uuid4().hex[:12],
        "name": clean_name,
        "name_lower": clean_name.lower(),
        "email": clean_email,
        "mobile": clean_mobile,
        "mobile_key": m_key,
        "preferred_language": lang,
        **({"avatar_url": clean_avatar} if clean_avatar else {}),
        "password_salt": salt_hex,
        "password_hash": pw_hash,
        "created_at": now_iso,
        "updated_at": now_iso,
    }
    try:
        store.create_user(record)
    except Exception as exc:
        if "already exists" in str(exc).lower():
            raise AuthConflictError(str(exc)) from exc
        raise
    return {"token": issue_token(record), "user": public_user(record)}


def authenticate(identifier: str, password: str, store=None) -> dict:
    """Authenticate by email, mobile number, or full display name."""
    store = store or get_user_store()
    if not isinstance(identifier, str) or not identifier.strip():
        raise AuthError("email, mobile number, or name is required")
    if not isinstance(password, str) or not password:
        raise AuthError("password is required")
    raw = identifier.strip()

    if "@" in raw:
        try:
            email = normalize_email(raw)
        except AuthError as exc:
            raise AuthUnauthorizedError("invalid credentials") from exc
        user = store.get_by_email(email)
        if not user or not verify_password(password, user["password_salt"], user["password_hash"]):
            raise AuthUnauthorizedError("invalid credentials")
        return {"token": issue_token(user), "user": public_user(user)}

    digits = re.sub(r"\D", "", raw)
    if _MOBILE_RE.fullmatch(raw) and 7 <= len(digits) <= 15:
        canonical = digits[-10:] if len(digits) >= 10 else digits
        user = store.get_by_mobile(canonical)
        if not user or not verify_password(password, user["password_salt"], user["password_hash"]):
            raise AuthUnauthorizedError("invalid credentials")
        return {"token": issue_token(user), "user": public_user(user)}

    name_lower = " ".join(raw.split()).lower()
    candidates = store.find_by_name(name_lower)
    matched = [
        u for u in candidates if verify_password(password, u["password_salt"], u["password_hash"])
    ]
    if not matched:
        raise AuthUnauthorizedError("invalid credentials")
    if len(matched) > 1:
        raise AuthConflictError(
            "multiple accounts share that name; please sign in using email or mobile"
        )
    return {"token": issue_token(matched[0]), "user": public_user(matched[0])}


def get_current_user(user_id: str, store=None) -> dict:
    if not _SAFE_ID.fullmatch(user_id or ""):
        raise AuthUnauthorizedError("invalid user id")
    user = (store or get_user_store()).get_by_id(user_id)
    if not user:
        raise UserNotFound("user not found")
    return public_user(user)


def update_user_profile(user_id: str, patch: dict, store=None) -> dict:
    if not isinstance(patch, dict):
        raise AuthError("body must be a JSON object")
    store = store or get_user_store()
    user = store.get_by_id(user_id)
    if not user:
        raise UserNotFound("user not found")
    if "name" in patch and patch["name"] is not None:
        clean_name = normalize_name(str(patch["name"]))
        user["name"] = clean_name
        user["name_lower"] = clean_name.lower()
    if "preferred_language" in patch and patch["preferred_language"] is not None:
        lang = str(patch["preferred_language"]).strip().lower()
        if lang not in SUPPORTED_LANGUAGES:
            raise AuthError(f"preferred_language must be one of: {', '.join(SUPPORTED_LANGUAGES)}")
        user["preferred_language"] = lang
    if "avatar_url" in patch:
        clean_avatar = validate_avatar_url(patch["avatar_url"])
        if clean_avatar is None:
            user.pop("avatar_url", None)
        else:
            user["avatar_url"] = clean_avatar
    user["updated_at"] = datetime.now(UTC).isoformat()
    store.update_user(user)
    return public_user(user)


def delete_user_account(user_id: str, store=None) -> dict:
    if not _SAFE_ID.fullmatch(user_id or ""):
        raise AuthUnauthorizedError("invalid user id")
    deleted = (store or get_user_store()).delete_user(user_id)
    if not deleted:
        raise UserNotFound("user not found")
    return {"deleted": True, "user_id": user_id}
