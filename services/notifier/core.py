"""Notifier service: composes and delivers messages, and tracks the alert workflow.

Channels (FG_NOTIFY_CHANNEL):
  * outbox   - writes each message as a JSON file in .local/outbox (default, no account).
               This is a simulated local channel; it is never reported as real delivery.
  * whatsapp - Meta WhatsApp Business Cloud API (official). Needs WHATSAPP_TOKEN and
               WHATSAPP_PHONE_NUMBER_ID, the field's WhatsApp consent and a phone number with
               country code. Optional WHATSAPP_TEMPLATE_NAME / WHATSAPP_TEMPLATE_LANG for an
               approved template message. Returns `sent` (provider accepted), not `delivered`.
  * telegram - legacy development adapter (needs TELEGRAM_BOT_TOKEN). Not the intended
               production channel.

Alert workflow state (alerts, delivery, acknowledgements, escalations, risk evaluations and
replies) is stored through store.py: local JSON by default, or DynamoDB when FG_STATE_TABLE
is set (for example a LocalStack DynamoDB endpoint).
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

CROP_NAMES_HI = {
    "mustard": "सरसों",
    "potato": "आलू",
    "wheat": "गेहूँ",
    "tomato": "टमाटर",
    "peas": "मटर",
    "chickpea": "चना",
    "barley": "जौ",
    "lentil": "मसूर",
    "onion": "प्याज",
}
_SAFE_ID = re.compile(r"[A-Za-z0-9_-]{1,64}")
DEFAULT_REPLY_WAIT_SECONDS = 2700
ALERT_REPEAT_SECONDS = 6 * 60 * 60
REMINDER_INTERVALS = (1, 6, 12, 24, 48, 168)
NOTIFICATION_TYPES = ("reminder", "test", "escalation")
DELIVERY_OK_STATUSES = ("delivered", "sent", "queued", "in_app")


class NotifierError(Exception):
    """Raised when a message cannot be composed or delivered."""


class AlertNotFound(NotifierError):
    """Raised when an alert id does not exist."""


class AlertRefused(NotifierError):
    """Raised when a safety rule blocks alert creation or escalation."""


class ReminderNotFound(NotifierError):
    """Raised when a reminder id does not exist."""


class NotificationNotFound(NotifierError):
    """Raised when a notification id does not exist."""


def local_dir() -> Path:
    return Path(os.getenv("FG_LOCAL_DIR", ".local"))


def _safe_id(value: str) -> str:
    """Ids become storage keys, so only allow plain characters."""
    if not _SAFE_ID.fullmatch(value or ""):
        raise NotifierError("invalid id")
    return value


def _now(now_fn=None) -> datetime:
    return now_fn() if now_fn else datetime.now(UTC)


def _parse_iso(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


def reply_wait_seconds(value: float | None = None) -> float:
    if value is not None:
        return max(float(value), 0.0)
    raw = os.getenv("FG_REPLY_WAIT_SECONDS", "")
    if not raw:
        return float(DEFAULT_REPLY_WAIT_SECONDS)
    try:
        return max(float(raw), 0.0)
    except ValueError:
        return float(DEFAULT_REPLY_WAIT_SECONDS)


def get_state_store():
    from . import store

    return store.get_state_store()


# ---------- message content ----------


def _hour_of(timestamp: str) -> str:
    return timestamp.split("T")[-1][:5] if timestamp else "?"


def render_alert(field: dict, risk: dict, note: str = "") -> str:
    """Render a frost alert for the field's language (English or Hindi)."""
    if str(field.get("language") or "hi").strip().lower() == "en":
        crop = str(field.get("crop") or "crop")
        text = (
            f"⚠️ Frost warning: Tonight around {_hour_of(risk['worst_hour'])} the temperature "
            f"may drop to {risk['min_temp_c']:.0f}°C. Your {crop} crop could be harmed. "
            "Please do light watering before midnight and prepare smoke at the field edge. "
            "Reply if you have questions."
        )
        return f"{text}\n{note}" if note else text
    crop = CROP_NAMES_HI.get(field["crop"], field["crop"])
    text = (
        f"⚠️ पाले की चेतावनी: आज रात लगभग {_hour_of(risk['worst_hour'])} बजे तापमान "
        f"{risk['min_temp_c']:.0f}°C तक गिर सकता है। आपकी {crop} की फसल को नुकसान हो सकता है। "
        "कृपया रात 12 बजे से पहले हल्की सिंचाई करें और खेत के किनारे धुआँ करने की तैयारी रखें। "
        "कुछ पूछना हो तो जवाब दें।"
    )
    return f"{text}\n{note}" if note else text


def render_escalation(field: dict, risk: dict) -> str:
    return (
        f"{field['parent_name']} has not replied to tonight's frost alert for the "
        f"{field['crop']} field (forecast low {risk['min_temp_c']:.0f}°C around "
        f"{_hour_of(risk['worst_hour'])}). Please call them."
    )


# ---------- delivery ----------


def _write_outbox(to: str, text: str, kind: str) -> dict:
    outbox = local_dir() / "outbox"
    outbox.mkdir(parents=True, exist_ok=True)
    sent_at = datetime.now(UTC)
    record = {
        "channel": "outbox",
        "kind": kind,
        "to": to,
        "text": text,
        "sent_at": sent_at.isoformat(),
        "simulated": True,
    }
    path = outbox / f"{sent_at.strftime('%Y%m%dT%H%M%S%f')}-{kind}.json"
    path.write_text(json.dumps(record, indent=2, ensure_ascii=False), encoding="utf-8")
    return {**record, "file": str(path)}


def _send_telegram(chat_id: str, text: str, kind: str) -> dict:
    token = os.getenv("TELEGRAM_BOT_TOKEN")
    if not token:
        raise NotifierError("TELEGRAM_BOT_TOKEN is not set")
    data = urllib.parse.urlencode({"chat_id": chat_id, "text": text}).encode()
    request = urllib.request.Request(f"https://api.telegram.org/bot{token}/sendMessage", data=data)
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            body = json.loads(response.read())
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        # Never include the request URL here: it contains the bot token.
        raise NotifierError(f"telegram delivery failed ({type(exc).__name__})") from exc
    return {
        "channel": "telegram",
        "kind": kind,
        "to": chat_id,
        "ok": body.get("ok", False),
        "simulated": False,
    }


def _whatsapp_phone(value: str) -> str:
    """Normalise a phone number to digits with country code. Never guess a country code."""
    digits = re.sub(r"[\s-]", "", str(value or "").strip())
    if digits.startswith("+"):
        digits = digits[1:]
    if not digits.isdigit() or not 10 <= len(digits) <= 15:
        raise NotifierError("whatsapp recipient needs a phone number with country code")
    if len(digits) == 10:
        raise NotifierError("whatsapp recipient needs a country code, for example +91")
    return digits


def _send_whatsapp(to: str, text: str, kind: str) -> dict:
    """Send through the official Meta WhatsApp Business Cloud API.

    Secrets come from environment variables only and are never logged or returned.
    Provider acceptance is recorded as `sent`; `delivered` needs a delivery webhook.
    """
    token = (os.getenv("WHATSAPP_TOKEN") or os.getenv("WHATSAPP_ACCESS_TOKEN") or "").strip()
    phone_id = (os.getenv("WHATSAPP_PHONE_NUMBER_ID") or "").strip()
    if not token or not phone_id:
        raise NotifierError(
            "WhatsApp is not configured. Set WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID."
        )
    recipient = _whatsapp_phone(to)
    template = (os.getenv("WHATSAPP_TEMPLATE_NAME") or "").strip()
    if template:
        payload = {
            "messaging_product": "whatsapp",
            "to": recipient,
            "type": "template",
            "template": {
                "name": template,
                "language": {"code": (os.getenv("WHATSAPP_TEMPLATE_LANG") or "en").strip()},
                "components": [
                    {
                        "type": "body",
                        "parameters": [{"type": "text", "text": text}],
                    }
                ],
            },
        }
    else:
        payload = {
            "messaging_product": "whatsapp",
            "to": recipient,
            "type": "text",
            "text": {"body": text},
        }
    request = urllib.request.Request(
        f"https://graph.facebook.com/v21.0/{phone_id}/messages",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            body = json.loads(response.read())
    except urllib.error.HTTPError as exc:
        # Do not include the response body or token: it can echo request details.
        if exc.code == 429:
            raise NotifierError("whatsapp delivery rate-limited (HTTP 429)") from exc
        raise NotifierError(f"whatsapp delivery failed (HTTP {exc.code})") from exc
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError) as exc:
        raise NotifierError(f"whatsapp delivery failed ({type(exc).__name__})") from exc
    messages = body.get("messages") if isinstance(body, dict) else None
    message_id = messages[0].get("id") if messages and isinstance(messages[0], dict) else None
    if not message_id:
        raise NotifierError("whatsapp provider did not return a message id")
    return {
        "channel": "whatsapp",
        "kind": kind,
        "to": recipient,
        "ok": True,
        "message_id": message_id,
        "provider_status": "accepted",
        "simulated": False,
    }


def _deliver_in_app(to: str, text: str, kind: str) -> dict:
    return {
        "channel": "in_app",
        "kind": kind,
        "to": to,
        "ok": True,
        "in_app": True,
        "simulated": False,
        "sent_at": datetime.now(UTC).isoformat(),
    }


def deliver(to: str, text: str, kind: str, field: dict | None = None) -> dict:
    channel = os.getenv("FG_NOTIFY_CHANNEL", "in_app")
    if channel == "in_app":
        return _deliver_in_app(to, text, kind)
    if channel == "whatsapp":
        if not field or field.get("whatsapp_consent") is not True:
            raise NotifierError(
                "whatsapp consent is not recorded for this field. Set whatsapp_consent=true first."
            )
        return _send_whatsapp(to, text, kind)
    if channel == "telegram":
        return _send_telegram(to, text, kind)
    if channel == "outbox":
        return _write_outbox(to, text, kind)
    raise NotifierError(f"unknown FG_NOTIFY_CHANNEL '{channel}'")


def _recipient(field: dict, role: str) -> str:
    channel = os.getenv("FG_NOTIFY_CHANNEL", "in_app")
    if role == "parent":
        phone = field.get("contact_phone")
        return (
            phone
            if channel == "whatsapp" and phone
            else (field.get("parent_chat_id") or field["parent_name"])
        )
    phone = field.get("child_phone")
    return (
        phone
        if channel == "whatsapp" and phone
        else (field.get("child_chat_id") or field["child_name"])
    )


def send_frost_alert(field: dict, risk: dict, note: str = "") -> dict:
    to = _recipient(field, "parent")
    return deliver(to, render_alert(field, risk, note), "alert", field)


def send_escalation(field: dict, risk: dict) -> dict:
    to = _recipient(field, "child")
    return deliver(to, render_escalation(field, risk), "escalation", field)


# ---------- alert workflow state ----------


def public_alert(record: dict) -> dict:
    """Return the API-safe view of an alert (no internal field snapshot)."""
    keys = (
        "id",
        "field_id",
        "field_name",
        "crop",
        "stage",
        "decision",
        "severity",
        "status",
        "created_at",
        "updated_at",
        "channel",
        "delivery_status",
        "simulated",
        "delivery_attempts",
        "delivery_error",
        "provider_message_id",
        "sent_at",
        "delivered_at",
        "acknowledgement_status",
        "acknowledged_at",
        "acknowledgement_source",
        "escalation_status",
        "escalation_sent_at",
        "escalation_attempts",
        "escalation_error",
        "reply_wait_seconds",
        "message",
        "risk",
    )
    return {key: record.get(key) for key in keys}


def _field_snapshot(field: dict) -> dict:
    keys = (
        "field_id",
        "owner_id",
        "name",
        "child_name",
        "parent_name",
        "crop",
        "stage",
        "language",
        "parent_chat_id",
        "child_chat_id",
        "contact_phone",
        "child_phone",
        "whatsapp_consent",
    )
    return {key: field[key] for key in keys if field.get(key) is not None}


def _severity(score: float) -> str:
    if score >= 70:
        return "critical"
    if score >= 40:
        return "warning"
    return "info"


def _result_state(result: dict | None, kind: str) -> tuple[str, bool, str | None, str | None]:
    """Map a channel result to (delivery_status, simulated, channel, error)."""
    if not isinstance(result, dict):
        return "failed", False, None, "invalid delivery result"
    channel = result.get("channel")
    if channel == "in_app":
        if result.get("kind") == kind and result.get("ok") is True:
            return "in_app", False, "in_app", None
        return "failed", False, "in_app", "in-app delivery failed"
    if channel == "whatsapp":
        if result.get("kind") == kind and result.get("ok") is True and result.get("message_id"):
            # Provider accepted the message; delivery receipt needs a webhook (not built).
            return "sent", False, "whatsapp", None
        return "failed", False, "whatsapp", "whatsapp reported failure"
    if channel == "telegram":
        if result.get("ok") is True:
            return "delivered", False, "telegram", None
        return "failed", False, "telegram", "telegram reported failure"
    if channel == "outbox":
        if result.get("kind") == kind and result.get("file"):
            return "queued", True, "outbox", None
        return "failed", False, "outbox", "outbox did not write a file"
    return "failed", False, None, "unknown delivery channel"


def create_alert(
    field: dict,
    risk: dict,
    decision: str | None,
    note: str = "",
    cycle_key: str | None = None,
    wait_seconds: float | None = None,
    owner_id: str | None = None,
    store=None,
    now_fn=None,
    deliver_fn=None,
) -> dict:
    """Create one alert for an `alert` decision, then try delivery once.

    Repeated calls for the same owner and field are suppressed for six hours. A new
    six-hour window gets a new ID, even when the forecast cycle key is unchanged.
    Safety rule: only decision == 'alert' can create or deliver an alert.
    """
    if decision != "alert":
        raise AlertRefused(f"alert refused: decision is '{decision}', not 'alert'")
    if not isinstance(field, dict) or not field.get("field_id"):
        raise NotifierError("field with field_id is required")
    if not isinstance(risk, dict) or "worst_hour" not in risk or "min_temp_c" not in risk:
        raise NotifierError("risk with worst_hour and min_temp_c is required")
    field_id = _safe_id(str(field["field_id"]))
    store = store or get_state_store()
    now = _now(now_fn)
    now_iso = now.isoformat()
    resolved_owner = owner_id if owner_id is not None else field.get("owner_id")
    recent_alert = next(
        (
            alert
            for alert in store.list_alerts(field_id, owner_id=resolved_owner)
            if (created_at := _parse_iso(alert.get("created_at")))
            and now - created_at < timedelta(seconds=ALERT_REPEAT_SECONDS)
        ),
        None,
    )
    if recent_alert:
        return {**recent_alert, "duplicate": True}
    repeat_window = int(now.timestamp() // ALERT_REPEAT_SECONDS)
    alert_id = (
        "al_"
        + hashlib.sha256(f"{resolved_owner or ''}|{field_id}|{repeat_window}".encode()).hexdigest()[
            :16
        ]
    )
    wait = reply_wait_seconds(wait_seconds)
    resolved_owner = owner_id if owner_id is not None else field.get("owner_id")
    record = {
        "id": alert_id,
        "field_id": field_id,
        "owner_id": resolved_owner,
        "field_name": field.get("name") or f"{str(field.get('crop', 'Field')).title()} field",
        "crop": field.get("crop", ""),
        "stage": field.get("stage", ""),
        "parent_name": field.get("parent_name", ""),
        "child_name": field.get("child_name", ""),
        "decision": "alert",
        "severity": _severity(float(risk.get("score", 0))),
        "status": "pending",
        "created_at": now_iso,
        "updated_at": now_iso,
        "channel": None,
        "delivery_status": "pending",
        "simulated": False,
        "delivery_attempts": 0,
        "delivery_error": None,
        "sent_at": None,
        "delivered_at": None,
        "acknowledgement_status": "pending",
        "acknowledged_at": None,
        "acknowledgement_source": None,
        "escalation_status": "pending",
        "escalation_sent_at": None,
        "escalation_attempts": 0,
        "escalation_error": None,
        "reply_wait_seconds": wait,
        "message": render_alert(field, risk, note),
        "risk": risk,
        "cycle_key": cycle_key,
        "escalation": {"status": "pending", "attempts": 0, "sent_at": None},
        "_field": _field_snapshot(field),
    }
    stored, created = store.create_alert(record)
    if not created:
        return {**stored, "duplicate": True}

    result = None
    try:
        result = (deliver_fn or send_frost_alert)(field, risk, note)
    except Exception as exc:
        # Do not store or return raw exception text: it can contain provider details.
        delivery_error = f"delivery failed ({type(exc).__name__})"
    else:
        delivery_error = None
    delivery_status, simulated, channel, map_error = _result_state(result, "alert")
    if delivery_error or map_error:
        delivery_status, simulated = "failed", False
        delivery_error = delivery_error or map_error
    delivered_at = now_iso if delivery_status in ("delivered", "in_app") else None
    sent_at = now_iso if delivery_status in DELIVERY_OK_STATUSES else None
    provider_message_id = (
        result.get("message_id") if isinstance(result, dict) and result.get("message_id") else None
    )
    record.update(
        delivery_attempts=1,
        delivery_status=delivery_status,
        status=delivery_status,
        simulated=simulated,
        channel=channel,
        delivery_error=delivery_error,
        provider_message_id=provider_message_id,
        sent_at=sent_at,
        delivered_at=delivered_at,
        updated_at=now_iso,
    )
    record["escalation"]["status"] = "pending" if delivery_status != "failed" else "blocked"
    return store.update_alert(record)


def get_alert_record(alert_id: str, store=None, owner_id: str | None = None) -> dict:
    alert_id = _safe_id(alert_id)
    record = (store or get_state_store()).get_alert(alert_id)
    if record is None or (owner_id is not None and record.get("owner_id") != owner_id):
        raise AlertNotFound("alert not found")
    return record


def list_alert_records(
    field_id: str | None = None, store=None, owner_id: str | None = None
) -> list[dict]:
    if field_id is not None:
        field_id = _safe_id(field_id)
    return (store or get_state_store()).list_alerts(field_id, owner_id=owner_id)


def record_acknowledgement(
    alert_id: str,
    text: str = "",
    source: str = "api",
    store=None,
    now_fn=None,
    owner_id: str | None = None,
) -> dict:
    """Record a parent/farmer acknowledgement. Idempotent; prevents future escalation."""
    alert_id = _safe_id(alert_id)
    store = store or get_state_store()
    record = get_alert_record(alert_id, owner_id=owner_id, store=store)
    if record.get("acknowledgement_status") == "acknowledged":
        return record
    now_iso = _now(now_fn).isoformat()
    record["acknowledgement_status"] = "acknowledged"
    record["acknowledged_at"] = now_iso
    record["acknowledgement_source"] = str(source or "api")[:40]
    record["acknowledgement_text"] = str(text or "")[:500]
    record["updated_at"] = now_iso
    escalation = record.setdefault("escalation", {})
    if escalation.get("status") not in ("sent", "sending"):
        escalation["status"] = "cancelled"
    record["escalation_status"] = escalation["status"]
    if record.get("status") != "escalated":
        record["status"] = "acknowledged"
    store.update_alert(record)
    store.set_reply(
        record["field_id"],
        {"text": record["acknowledgement_text"], "at": now_iso, "source": source},
    )
    return record


def escalate_alert(
    alert_id: str,
    field: dict | None = None,
    risk: dict | None = None,
    owner_id: str | None = None,
    store=None,
    now_fn=None,
    send_fn=None,
) -> dict:
    """Escalate to the child only after delivery, no acknowledgement, and the wait period.

    Duplicate calls do not send another escalation.
    """
    alert_id = _safe_id(alert_id)
    store = store or get_state_store()
    record = get_alert_record(alert_id, owner_id=owner_id, store=store)
    if record.get("decision") != "alert":
        raise AlertRefused("escalation refused: decision is not 'alert'")
    if record.get("delivery_status") not in DELIVERY_OK_STATUSES:
        raise AlertRefused("escalation refused: alert delivery was not successful")
    if record.get("acknowledgement_status") == "acknowledged":
        raise AlertRefused("escalation refused: parent already acknowledged the alert")
    escalation = record.setdefault("escalation", {})
    if escalation.get("status") == "sent":
        return {**record, "duplicate": True, "escalated": True}

    now = _now(now_fn)
    sent_at = _parse_iso(record.get("delivered_at") or record.get("sent_at"))
    sent_at = sent_at or _parse_iso(record.get("created_at")) or now
    wait = float(record.get("reply_wait_seconds", reply_wait_seconds()))
    elapsed = (now - sent_at).total_seconds()
    if elapsed < wait:
        remaining = max(wait - elapsed, 0.0)
        raise AlertRefused(
            f"escalation refused: waiting period not expired; {remaining:.0f} seconds left"
        )

    claimed, allowed = store.claim_escalation(alert_id, now.isoformat())
    if not allowed:
        if claimed.get("escalation", {}).get("status") == "sent":
            return {**claimed, "duplicate": True, "escalated": True}
        raise AlertRefused("escalation refused: escalation is already in progress")

    escalation = claimed.setdefault("escalation", {})
    escalation["attempts"] = int(escalation.get("attempts", 0)) + 1
    claimed["escalation_attempts"] = escalation["attempts"]
    target_field = field or claimed.get("_field")
    target_risk = risk or claimed.get("risk") or {}
    if not target_field:
        raise AlertRefused("escalation refused: field details are missing from the alert")

    result = None
    try:
        result = (send_fn or send_escalation)(target_field, target_risk)
    except Exception as exc:
        escalation_error = f"delivery failed ({type(exc).__name__})"
    else:
        escalation_error = None
    delivery_status, simulated, channel, map_error = _result_state(result, "escalation")
    if escalation_error or map_error:
        delivery_status, simulated = "failed", False
        escalation_error = escalation_error or map_error
    now_iso = now.isoformat()
    if delivery_status in DELIVERY_OK_STATUSES:
        esc_status = "in_app" if delivery_status == "in_app" else "sent"
        escalation.update(
            status="sent",
            sent_at=now_iso,
            channel=channel,
            simulated=simulated,
            message_id=(result.get("message_id") if isinstance(result, dict) else None),
            error=None,
        )
        claimed.update(
            status="escalated",
            escalation_status="sent",
            escalation_sent_at=now_iso,
            escalation_error=None,
        )
        try:
            create_notification(
                field_id=claimed.get("field_id"),
                owner_id=claimed.get("owner_id"),
                notification_type="escalation",
                title="Family escalation",
                message=render_escalation(target_field, target_risk),
                risk_level=target_risk.get("risk_level") or claimed.get("severity"),
                decision="alert",
                recommendation=(target_risk.get("recommendations") or [None])[0],
                alert_id=alert_id,
                field_name=claimed.get("field_name"),
                crop=claimed.get("crop"),
                parent_name=target_field.get("parent_name"),
                child_name=target_field.get("child_name"),
                worst_hour=target_risk.get("worst_hour"),
                min_temp_c=target_risk.get("min_temp_c"),
                score=target_risk.get("score"),
                notification_id=f"nt_esc_{alert_id[3:]}" if alert_id.startswith("al_") else None,
                simulated=simulated,
                store=store,
                now_fn=now_fn,
            )
        except NotifierError:
            pass
        _ = esc_status
    else:
        escalation.update(status="failed", error=escalation_error, simulated=False)
        claimed.update(escalation_status="failed", escalation_error=escalation_error)
    claimed["updated_at"] = now_iso
    store.update_alert(claimed)
    return {
        **claimed,
        "duplicate": False,
        "escalated": escalation.get("status") == "sent",
    }


# ---------- risk evaluation persistence ----------


def save_risk_evaluation(
    field_id: str,
    evaluation: dict,
    context: dict | None = None,
    store=None,
    now_fn=None,
    owner_id: str | None = None,
) -> dict:
    field_id = _safe_id(field_id)
    record = {
        "field_id": field_id,
        "owner_id": owner_id,
        "evaluated_at": _now(now_fn).isoformat(),
        "evaluation": evaluation,
        "context": context or {},
    }
    (store or get_state_store()).save_risk_evaluation(field_id, record)
    return record


def get_risk_evaluation(field_id: str, store=None, owner_id: str | None = None) -> dict | None:
    field_id = _safe_id(field_id)
    record = (store or get_state_store()).get_risk_evaluation(field_id)
    if owner_id is not None and record and record.get("owner_id") != owner_id:
        return None
    return record


# ---------- reply tracking ----------


def record_reply(field_id: str, text: str) -> None:
    field_id = _safe_id(field_id)
    payload = {"text": str(text or "")[:500], "at": datetime.now(UTC).isoformat()}
    get_state_store().set_reply(field_id, payload)


def has_replied(field_id: str) -> bool:
    field_id = _safe_id(field_id)
    return get_state_store().get_reply(field_id) is not None


def clear_reply(field_id: str) -> None:
    field_id = _safe_id(field_id)
    get_state_store().delete_reply(field_id)


# ---------- reminders ----------


def dev_endpoints_enabled() -> bool:
    """Test/dev routes only run locally unless explicitly enabled.

    Set FG_ENABLE_DEV_ENDPOINTS=true to allow them. When unset, they are allowed only
    in local mode without a DynamoDB state table (so a deployed stack never enables them).
    """
    raw = os.getenv("FG_ENABLE_DEV_ENDPOINTS")
    if raw is not None and raw.strip() != "":
        return raw.strip().lower() in ("1", "true", "yes", "on")
    if os.getenv("FG_MODE", "local").strip().lower() == "cloud":
        return False
    return not bool(os.getenv("FG_STATE_TABLE"))


def reminder_id_for(field_id: str) -> str:
    return "rm_" + hashlib.sha256(_safe_id(field_id).encode()).hexdigest()[:16]


def public_reminder(record: dict) -> dict:
    keys = (
        "id",
        "field_id",
        "interval_hours",
        "message",
        "due_at",
        "created_at",
        "updated_at",
        "last_checked_at",
        "last_check_status",
        "last_risk_level",
        "last_decision",
        "last_score",
    )
    return {key: record.get(key) for key in keys}


def parse_interval_hours(value) -> int:
    if isinstance(value, bool):
        raise NotifierError("interval_hours must be one of: 1, 6, 12, 24, 48, 168")
    try:
        interval = int(value)
    except (TypeError, ValueError) as exc:
        raise NotifierError("interval_hours must be one of: 1, 6, 12, 24, 48, 168") from exc
    if interval not in REMINDER_INTERVALS or isinstance(value, float) and not value.is_integer():
        raise NotifierError("interval_hours must be one of: 1, 6, 12, 24, 48, 168")
    return interval


def create_reminder(
    field_id: str,
    interval_hours,
    message: str = "",
    owner_id: str | None = None,
    store=None,
    now_fn=None,
) -> dict:
    """Create or reschedule the single active reminder for a field. Times are UTC."""
    field_id = _safe_id(str(field_id or ""))
    interval = parse_interval_hours(interval_hours)
    if message is not None and not isinstance(message, str):
        raise NotifierError("reminder message must be text")
    clean_message = (message or "").strip()[:300]
    store = store or get_state_store()
    now = _now(now_fn)
    reminder_id = reminder_id_for(field_id)
    existing = store.get_reminder(reminder_id)
    if existing and owner_id is not None and existing.get("owner_id") not in (None, owner_id):
        raise ReminderNotFound("reminder not found")
    due_at = (now + timedelta(hours=interval)).isoformat()
    resolved_owner = owner_id if owner_id is not None else (existing or {}).get("owner_id")
    record = {
        "id": reminder_id,
        "field_id": field_id,
        "owner_id": resolved_owner,
        "interval_hours": interval,
        "message": clean_message or None,
        "due_at": due_at,
        "created_at": existing.get("created_at") if existing else now.isoformat(),
        "updated_at": now.isoformat(),
        "last_checked_at": None,
        "last_check_status": None,
        "last_risk_level": None,
        "last_decision": None,
        "last_score": None,
    }
    store.save_reminder(record)
    return {**public_reminder(record), "rescheduled": existing is not None}


def list_reminders(
    field_id: str | None = None, owner_id: str | None = None, store=None
) -> list[dict]:
    if field_id is not None:
        field_id = _safe_id(field_id)
    return [
        public_reminder(r)
        for r in (store or get_state_store()).list_reminders(field_id, owner_id=owner_id)
    ]


def get_reminder_record(reminder_id: str, owner_id: str | None = None, store=None) -> dict:
    reminder_id = _safe_id(reminder_id)
    record = (store or get_state_store()).get_reminder(reminder_id)
    if record is None or (owner_id is not None and record.get("owner_id") != owner_id):
        raise ReminderNotFound("reminder not found")
    return record


def cancel_reminder(reminder_id: str, owner_id: str | None = None, store=None) -> bool:
    reminder_id = _safe_id(reminder_id)
    store = store or get_state_store()
    if owner_id is not None:
        get_reminder_record(reminder_id, owner_id=owner_id, store=store)
    deleted = store.delete_reminder(reminder_id)
    if not deleted:
        raise ReminderNotFound("reminder not found")
    return True


def complete_reminder(
    reminder_id: str,
    checked_at: str | None = None,
    risk_level: str | None = None,
    decision: str | None = None,
    score: float | None = None,
    check_status: str = "ok",
    store=None,
    now_fn=None,
    owner_id: str | None = None,
) -> dict:
    """Advance a reminder to its next due time after a scheduled recheck."""
    store = store or get_state_store()
    record = get_reminder_record(reminder_id, owner_id=owner_id, store=store)
    now = _now(now_fn)
    checked = _parse_iso(checked_at) or now
    interval = int(record.get("interval_hours", 1))
    next_due = checked + timedelta(hours=interval)
    record.update(
        due_at=next_due.isoformat(),
        updated_at=now.isoformat(),
        last_checked_at=checked.isoformat(),
        last_check_status=str(check_status or "ok")[:32],
        last_risk_level=risk_level,
        last_decision=decision,
        last_score=score,
    )
    store.save_reminder(record)
    return public_reminder(record)


def due_reminders(now_fn=None, store=None) -> list[dict]:
    """Return active reminders whose due_at is at or before now (UTC)."""
    now = _now(now_fn)
    due = []
    for record in (store or get_state_store()).list_reminders():
        due_at = _parse_iso(record.get("due_at"))
        if due_at is not None and due_at <= now:
            due.append(record)
    return due


def reminder_notification_needed(
    previous: dict | None,
    risk_level: str | None,
    score: float | None,
    check_status: str = "ok",
) -> bool:
    """Decide whether a recheck result is a material change worth notifying about.

    First checks always notify. Unchanged risk does not repeat. Any level change or a
    score worsening by at least 10 points notifies. An unavailable result is reported once
    per unavailable state, never as safe.
    """
    previous = previous or {}
    prev_status = previous.get("last_check_status")
    if check_status != "ok":
        return prev_status != check_status
    if not previous.get("last_risk_level"):
        return True
    if previous.get("last_risk_level") != risk_level:
        return True
    prev_score = previous.get("last_score")
    if prev_score is None or score is None:
        return True
    try:
        return float(score) >= float(prev_score) + 10
    except (TypeError, ValueError):
        return True


# ---------- in-app notifications ----------


def notification_id_for(field_id: str, due_at: str) -> str:
    digest = hashlib.sha256(f"{field_id}|{due_at}".encode()).hexdigest()[:16]
    return "nt_" + digest


def public_notification(record: dict) -> dict:
    keys = (
        "id",
        "field_id",
        "field_name",
        "crop",
        "custom_note",
        "parent_name",
        "child_name",
        "type",
        "title",
        "message",
        "risk_level",
        "decision",
        "recommendation",
        "worst_hour",
        "min_temp_c",
        "score",
        "check_status",
        "alert_id",
        "created_at",
        "updated_at",
        "acknowledgement_status",
        "acknowledged_at",
        "acknowledgement_source",
        "channel",
        "delivery_status",
        "simulated",
        "in_app",
        "source",
        "duplicate",
    )
    return {key: record.get(key) for key in keys if key in record}


def create_notification(
    field_id: str | None = None,
    notification_type: str = "reminder",
    title: str = "",
    message: str = "",
    risk_level: str | None = None,
    decision: str | None = None,
    recommendation: str | None = None,
    alert_id: str | None = None,
    field_name: str | None = None,
    crop: str | None = None,
    custom_note: str | None = None,
    parent_name: str | None = None,
    child_name: str | None = None,
    worst_hour: str | None = None,
    min_temp_c: float | None = None,
    score: float | None = None,
    check_status: str | None = None,
    notification_id: str | None = None,
    simulated: bool = False,
    owner_id: str | None = None,
    store=None,
    now_fn=None,
) -> dict:
    """Store an in-app notification. IDs can be deterministic to prevent duplicates."""
    if notification_type not in NOTIFICATION_TYPES:
        raise NotifierError(f"notification type must be one of: {', '.join(NOTIFICATION_TYPES)}")
    if field_id is not None:
        field_id = _safe_id(str(field_id))
    if alert_id is not None:
        alert_id = _safe_id(str(alert_id))
    if not isinstance(message, str) or not message.strip():
        raise NotifierError("notification message is required")
    store = store or get_state_store()
    now = _now(now_fn)
    nid = _safe_id(notification_id) if notification_id else "nt_" + uuid.uuid4().hex[:16]
    record = {
        "id": nid,
        "field_id": field_id,
        "owner_id": owner_id,
        "field_name": (field_name or "")[:120] or None,
        "crop": crop,
        "custom_note": (custom_note or "").strip()[:300] or None,
        "parent_name": parent_name,
        "child_name": child_name,
        "type": notification_type,
        "title": (title or "Notification")[:160],
        "message": message.strip()[:2000],
        "risk_level": risk_level,
        "decision": decision,
        "recommendation": recommendation,
        "worst_hour": worst_hour,
        "min_temp_c": min_temp_c,
        "score": score,
        "check_status": check_status,
        "alert_id": alert_id,
        "created_at": now.isoformat(),
        "updated_at": now.isoformat(),
        "acknowledgement_status": "pending",
        "acknowledged_at": None,
        "acknowledgement_source": None,
        "channel": "in_app",
        "delivery_status": "in_app",
        "simulated": bool(simulated),
        "in_app": True,
        "source": "notification",
    }
    stored, created = store.create_notification(record)
    if not created:
        if owner_id is not None and stored.get("owner_id") != owner_id:
            raise NotificationNotFound("notification not found")
        return {**public_notification(stored), "duplicate": True}
    return {**public_notification(stored), "duplicate": False}


def list_stored_notifications(
    field_id: str | None = None,
    store=None,
    owner_id: str | None = None,
) -> list[dict]:
    if field_id is not None:
        field_id = _safe_id(field_id)
    records = (store or get_state_store()).list_notifications(field_id, owner_id=owner_id)
    return [{**public_notification(r), "source": "notification"} for r in records]


def acknowledge_notification(
    notification_id: str,
    text: str = "",
    source: str = "api",
    store=None,
    now_fn=None,
    owner_id: str | None = None,
) -> dict:
    notification_id = _safe_id(notification_id)
    store = store or get_state_store()
    record = store.get_notification(notification_id)
    if record is None or (owner_id is not None and record.get("owner_id") != owner_id):
        raise NotificationNotFound("notification not found")
    if record.get("acknowledgement_status") == "acknowledged":
        return public_notification(record)
    now_iso = _now(now_fn).isoformat()
    record["acknowledgement_status"] = "acknowledged"
    record["acknowledged_at"] = now_iso
    record["acknowledgement_source"] = str(source or "api")[:40]
    record["updated_at"] = now_iso
    store.update_notification(record)
    return public_notification(record)


def list_notification_feed(
    field_id: str | None = None,
    store=None,
    owner_id: str | None = None,
) -> dict:
    """Unified in-app history: frost alerts plus reminder, escalation, and test notifications."""
    store = store or get_state_store()
    if field_id is not None:
        field_id = _safe_id(field_id)
    alerts = []
    for record in store.list_alerts(field_id, owner_id=owner_id):
        risk = record.get("risk") or {}
        alerts.append(
            {
                "id": record.get("id"),
                "field_id": record.get("field_id"),
                "field_name": record.get("field_name"),
                "crop": record.get("crop"),
                "parent_name": record.get("parent_name"),
                "child_name": record.get("child_name"),
                "type": "frost_alert",
                "title": "Frost warning",
                "message": record.get("message"),
                "risk_level": risk.get("risk_level") or record.get("severity"),
                "decision": "alert",
                "recommendation": (risk.get("recommendations") or [None])[0],
                "worst_hour": risk.get("worst_hour"),
                "min_temp_c": risk.get("min_temp_c"),
                "score": risk.get("score"),
                "alert_id": record.get("id"),
                "created_at": record.get("created_at"),
                "acknowledgement_status": record.get("acknowledgement_status"),
                "acknowledged_at": record.get("acknowledged_at"),
                "channel": record.get("channel"),
                "delivery_status": record.get("delivery_status"),
                "simulated": bool(record.get("simulated")),
                "in_app": True,
                "source": "alert",
            }
        )
    notifications = list_stored_notifications(field_id, store=store, owner_id=owner_id)
    feed = sorted(
        alerts + notifications,
        key=lambda item: item.get("created_at") or "",
        reverse=True,
    )
    unread = sum(1 for item in feed if item.get("acknowledgement_status") == "pending")
    return {"notifications": feed, "count": len(feed), "unread_count": unread}


def acknowledge_feed_item(
    notification_id: str,
    text: str = "",
    source: str = "api",
    store=None,
    now_fn=None,
    owner_id: str | None = None,
) -> dict:
    notification_id = _safe_id(notification_id)
    store = store or get_state_store()
    if notification_id.startswith("al_"):
        record = record_acknowledgement(
            notification_id,
            text=text,
            source=source,
            store=store,
            now_fn=now_fn,
            owner_id=owner_id,
        )
        return public_alert(record)
    return acknowledge_notification(
        notification_id,
        text=text,
        source=source,
        store=store,
        now_fn=now_fn,
        owner_id=owner_id,
    )


def delete_field_state(field_id: str, owner_id: str | None = None, store=None) -> dict:
    field_id = _safe_id(field_id)
    return (store or get_state_store()).delete_field_state(field_id, owner_id=owner_id)


def delete_alert_record(alert_id: str, owner_id: str | None = None, store=None) -> dict:
    alert_id = _safe_id(alert_id)
    store = store or get_state_store()
    record = store.get_alert(alert_id)
    if record is None or (owner_id is not None and record.get("owner_id") != owner_id):
        raise AlertNotFound("alert not found")
    store.delete_alert(alert_id)
    return {"deleted": True, "alert_id": alert_id}


def delete_notification_record(
    notification_id: str, owner_id: str | None = None, store=None
) -> dict:
    notification_id = _safe_id(notification_id)
    store = store or get_state_store()
    if notification_id.startswith("al_"):
        deleted = delete_alert_record(notification_id, owner_id=owner_id, store=store)
        return {"deleted": deleted["deleted"], "notification_id": notification_id}
    record = store.get_notification(notification_id)
    if record is None or (owner_id is not None and record.get("owner_id") != owner_id):
        raise NotificationNotFound("notification not found")
    store.delete_notification(notification_id)
    return {"deleted": True, "notification_id": notification_id}
