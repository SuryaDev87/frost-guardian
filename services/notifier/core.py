"""Notifier service: composes and delivers messages to the parent and the child.

Channels:
  * outbox   - writes each message as a JSON file in .local/outbox (default, no account)
  * telegram - real Telegram bot message (needs TELEGRAM_BOT_TOKEN; see README)

This service also remembers whether the parent has replied (.local/replies/<field_id>.json),
which the agent uses to decide when to escalate to the child.
"""

from __future__ import annotations

import json
import os
import re
import urllib.parse
import urllib.request
from datetime import UTC, datetime
from pathlib import Path

CROP_NAMES_HI = {"mustard": "सरसों", "potato": "आलू", "wheat": "गेहूँ"}
_SAFE_ID = re.compile(r"[A-Za-z0-9_-]{1,64}")


class NotifierError(Exception):
    """Raised when a message cannot be composed or delivered."""


def local_dir() -> Path:
    return Path(os.getenv("FG_LOCAL_DIR", ".local"))


def _safe_id(value: str) -> str:
    """Field ids become file names, so only allow plain characters (no path tricks)."""
    if not _SAFE_ID.fullmatch(value or ""):
        raise NotifierError("invalid field id")
    return value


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
    with urllib.request.urlopen(request, timeout=10) as response:
        body = json.loads(response.read())
    return {"channel": "telegram", "kind": kind, "to": chat_id, "ok": body.get("ok", False)}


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


# ---------- reply tracking ----------


def record_reply(field_id: str, text: str) -> None:
    folder = local_dir() / "replies"
    folder.mkdir(parents=True, exist_ok=True)
    payload = {"text": text, "at": datetime.now(UTC).isoformat()}
    (folder / f"{_safe_id(field_id)}.json").write_text(json.dumps(payload), encoding="utf-8")


def has_replied(field_id: str) -> bool:
    return (local_dir() / "replies" / f"{_safe_id(field_id)}.json").exists()


def clear_reply(field_id: str) -> None:
    (local_dir() / "replies" / f"{_safe_id(field_id)}.json").unlink(missing_ok=True)
