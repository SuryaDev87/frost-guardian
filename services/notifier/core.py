"""Notifier service: composes and delivers messages, and tracks the alert workflow.

Channels:
  * outbox   - writes each message as a JSON file in .local/outbox (default, no account).
               This is a simulated local channel; it is never reported as real delivery.
  * telegram - real Telegram bot message (needs TELEGRAM_BOT_TOKEN; see README).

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
from datetime import UTC, datetime
from pathlib import Path

CROP_NAMES_HI = {"mustard": "सरसों", "potato": "आलू", "wheat": "गेहूँ"}
_SAFE_ID = re.compile(r"[A-Za-z0-9_-]{1,64}")
DEFAULT_REPLY_WAIT_SECONDS = 2700


class NotifierError(Exception):
    """Raised when a message cannot be composed or delivered."""


class AlertNotFound(NotifierError):
    """Raised when an alert id does not exist."""


class AlertRefused(NotifierError):
    """Raised when a safety rule blocks alert creation or escalation."""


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
    """Hindi frost alert for the parent. NOTE: have a native speaker review this wording."""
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


def deliver(to: str, text: str, kind: str) -> dict:
    channel = os.getenv("FG_NOTIFY_CHANNEL", "outbox")
    if channel == "telegram":
        return _send_telegram(to, text, kind)
    if channel == "outbox":
        return _write_outbox(to, text, kind)
    raise NotifierError(f"unknown FG_NOTIFY_CHANNEL '{channel}'")


def send_frost_alert(field: dict, risk: dict, note: str = "") -> dict:
    to = field.get("parent_chat_id") or field["parent_name"]
    return deliver(to, render_alert(field, risk, note), "alert")


def send_escalation(field: dict, risk: dict) -> dict:
    to = field.get("child_chat_id") or field["child_name"]
    return deliver(to, render_escalation(field, risk), "escalation")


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
        "child_name",
        "parent_name",
        "crop",
        "stage",
        "parent_chat_id",
        "child_chat_id",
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
    store=None,
    now_fn=None,
    deliver_fn=None,
) -> dict:
    """Create one alert for an `alert` decision, then try delivery once.

    Duplicate calls for the same field and cycle return the existing record without sending
    again. Safety rule: only decision == 'alert' can create or deliver an alert.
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
    cycle = cycle_key or str(risk.get("worst_hour") or now.date().isoformat())
    alert_id = "al_" + hashlib.sha256(f"{field_id}|{cycle}".encode()).hexdigest()[:16]
    wait = reply_wait_seconds(wait_seconds)
    record = {
        "id": alert_id,
        "field_id": field_id,
        "field_name": field.get("name") or f"{str(field.get('crop', 'Field')).title()} field",
        "crop": field.get("crop", ""),
        "stage": field.get("stage", ""),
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
        "cycle_key": cycle,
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
    delivered_at = now_iso if delivery_status == "delivered" else None
    sent_at = now_iso if delivery_status in ("delivered", "queued") else None
    record.update(
        delivery_attempts=1,
        delivery_status=delivery_status,
        status=delivery_status,
        simulated=simulated,
        channel=channel,
        delivery_error=delivery_error,
        sent_at=sent_at,
        delivered_at=delivered_at,
        updated_at=now_iso,
    )
    record["escalation"]["status"] = "pending" if delivery_status != "failed" else "blocked"
    return store.update_alert(record)


def get_alert_record(alert_id: str, store=None) -> dict:
    alert_id = _safe_id(alert_id)
    record = (store or get_state_store()).get_alert(alert_id)
    if record is None:
        raise AlertNotFound("alert not found")
    return record


def list_alert_records(field_id: str | None = None, store=None) -> list[dict]:
    if field_id is not None:
        field_id = _safe_id(field_id)
    return (store or get_state_store()).list_alerts(field_id)


def record_acknowledgement(
    alert_id: str, text: str = "", source: str = "api", store=None, now_fn=None
) -> dict:
    """Record a parent/farmer acknowledgement. Idempotent; prevents future escalation."""
    alert_id = _safe_id(alert_id)
    store = store or get_state_store()
    record = store.get_alert(alert_id)
    if record is None:
        raise AlertNotFound("alert not found")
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
    store=None,
    now_fn=None,
    send_fn=None,
) -> dict:
    """Escalate to the child only after delivery, no acknowledgement, and the wait period.

    Duplicate calls do not send another escalation.
    """
    alert_id = _safe_id(alert_id)
    store = store or get_state_store()
    record = store.get_alert(alert_id)
    if record is None:
        raise AlertNotFound("alert not found")
    if record.get("decision") != "alert":
        raise AlertRefused("escalation refused: decision is not 'alert'")
    if record.get("delivery_status") not in ("delivered", "queued"):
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
    if delivery_status in ("delivered", "queued"):
        escalation.update(
            status="sent",
            sent_at=now_iso,
            channel=channel,
            simulated=simulated,
            error=None,
        )
        claimed.update(
            status="escalated",
            escalation_status="sent",
            escalation_sent_at=now_iso,
            escalation_error=None,
        )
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
    field_id: str, evaluation: dict, context: dict | None = None, store=None, now_fn=None
) -> dict:
    field_id = _safe_id(field_id)
    record = {
        "field_id": field_id,
        "evaluated_at": _now(now_fn).isoformat(),
        "evaluation": evaluation,
        "context": context or {},
    }
    (store or get_state_store()).save_risk_evaluation(field_id, record)
    return record


def get_risk_evaluation(field_id: str, store=None) -> dict | None:
    field_id = _safe_id(field_id)
    return (store or get_state_store()).get_risk_evaluation(field_id)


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
