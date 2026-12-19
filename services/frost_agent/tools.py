"""Tools the Strands agent can call. Each one is a thin wrapper over the service clients."""

from __future__ import annotations

import json
import os
import time

try:
    from strands import tool
except ImportError:  # allow importing tool helpers in [dev]-only test environments

    def tool(fn):
        return fn


from . import clients

_last_risk: dict[str, dict] = {}  # field_id -> most recent risk assessment
_last_decision: dict[str, str] = {}  # field_id -> most recent decision (alert/recheck/ignore)
_alert_sent_at: dict[str, float] = {}  # field_id -> monotonic time of the last sent alert

DEFAULT_REPLY_WAIT_SECONDS = 2700  # 45 minutes, same as the scheduler default


def _reply_wait_seconds() -> float:
    raw = os.getenv("FG_REPLY_WAIT_SECONDS", "")
    if not raw:
        return float(DEFAULT_REPLY_WAIT_SECONDS)
    try:
        value = float(raw)
    except ValueError:
        return float(DEFAULT_REPLY_WAIT_SECONDS)
    return max(value, 0.0)


def _refuse(error: str, **extra) -> str:
    return json.dumps({"allowed": False, "error": error, **extra}, ensure_ascii=False)


def _alert_delivery_ok(result: dict) -> bool:
    """Check the notifier result shape for each channel before trusting delivery."""
    if not isinstance(result, dict):
        return False
    channel = result.get("channel")
    if channel == "in_app":
        return result.get("ok") is True or result.get("delivery_status") == "in_app"
    if channel == "whatsapp":
        return result.get("ok") is True and bool(result.get("message_id"))
    if channel == "telegram":
        return result.get("ok") is True
    if channel == "outbox":
        return (result.get("kind") == "alert" and bool(result.get("file"))) or result.get(
            "delivery_status"
        ) == "queued"
    return False


@tool
def get_frost_risk(field_id: str, scenario: str = "", is_recheck: bool = False) -> str:
    """Check tonight's frost risk for a registered field.

    Args:
        field_id: The id of the registered field.
        scenario: Leave empty for the real forecast, or 'frost' / 'mild' for a demo night.
        is_recheck: True when this is the later recheck of a borderline night.
    """
    field = clients.get_field(field_id)
    if not field:
        return json.dumps({"error": f"no field with id {field_id}"})
    forecast = clients.get_forecast(field["lat"], field["lon"], scenario or None)
    evaluation = clients.evaluate_risk(
        forecast, field["crop"], field["stage"], is_recheck, field_id=field_id
    )
    clients.save_risk_evaluation(
        field_id,
        evaluation,
        context={"scenario": scenario or "live", "is_recheck": is_recheck},
    )
    _last_risk[field_id] = evaluation["risk"]
    _last_decision[field_id] = evaluation["decision"]
    _alert_sent_at.pop(field_id, None)
    return json.dumps(evaluation, ensure_ascii=False)


@tool
def send_alert_to_parent(field_id: str, note: str = "") -> str:
    """Send the frost alert to the parent. Only use after get_frost_risk returned 'alert'.

    Args:
        field_id: The id of the registered field.
        note: Optional extra sentence in simple Hindi to append to the standard alert.
    """
    field = clients.get_field(field_id)
    saved = clients.get_risk_evaluation(field_id) if field else None
    evaluation = (saved or {}).get("evaluation") if saved else None
    risk = evaluation["risk"] if evaluation else _last_risk.get(field_id)
    decision = evaluation["decision"] if evaluation else _last_decision.get(field_id)
    if not field or not risk or not decision:
        return _refuse(
            f"refused: no risk evaluation for field {field_id}. "
            "Call get_frost_risk for this field first."
        )
    if decision != "alert":
        return _refuse(
            f"refused: risk decision for field {field_id} is '{decision}', not 'alert'. "
            "Do not send an alert.",
            decision=decision,
        )
    clients.clear_reply(field_id)
    try:
        result = clients.create_alert(
            field,
            risk,
            decision,
            note=note,
            cycle_key=risk.get("worst_hour") or None,
            wait_seconds=_reply_wait_seconds(),
        )
    except Exception as exc:
        return _refuse(
            f"refused: alert delivery failed for field {field_id}: {exc}. The alert was not sent.",
            delivered=False,
        )
    if not _alert_delivery_ok(result) or result.get("delivery_status") == "failed":
        return _refuse(
            f"refused: alert delivery was not confirmed for field {field_id}. "
            "The alert was not sent.",
            delivered=False,
            delivery=result,
        )
    _alert_sent_at[field_id] = time.monotonic()
    return json.dumps(result, ensure_ascii=False)


@tool
def check_parent_reply(field_id: str) -> str:
    """Check whether the parent has replied to the alert.

    Args:
        field_id: The id of the registered field.
    """
    return json.dumps({"replied": clients.has_replied(field_id)})


@tool
def escalate_to_child(field_id: str) -> str:
    """Tell the child the parent has not replied and should be called.

    Refused unless: the field has an 'alert' risk decision, an alert was sent for it, the
    parent has not replied, and the reply waiting period has expired.

    Args:
        field_id: The id of the registered field.
    """
    field = clients.get_field(field_id)
    saved = clients.get_risk_evaluation(field_id) if field else None
    evaluation = (saved or {}).get("evaluation") if saved else None
    risk = evaluation["risk"] if evaluation else _last_risk.get(field_id)
    decision = evaluation["decision"] if evaluation else _last_decision.get(field_id)
    if not field or not risk or not decision:
        return _refuse(
            f"refused: no risk evaluation for field {field_id}. "
            "Call get_frost_risk for this field first."
        )
    if decision != "alert":
        return _refuse(
            f"refused: risk decision for field {field_id} is '{decision}', not 'alert'. "
            "Do not escalate.",
            decision=decision,
        )
    sent_at = _alert_sent_at.get(field_id)
    if sent_at is None:
        return _refuse(
            f"refused: no alert has been sent for field {field_id}. "
            "Call send_alert_to_parent first."
        )
    if clients.has_replied(field_id):
        return _refuse(
            f"refused: the parent has already replied for field {field_id}. Do not escalate.",
            replied=True,
        )
    wait_seconds = _reply_wait_seconds()
    elapsed = time.monotonic() - sent_at
    if elapsed < wait_seconds:
        remaining = max(wait_seconds - elapsed, 0.0)
        return _refuse(
            f"refused: the reply waiting period for field {field_id} has not expired. "
            f"Wait {remaining:.0f} more seconds.",
            remaining_seconds=round(remaining, 1),
            wait_seconds=wait_seconds,
        )
    alerts = clients.list_alerts(field_id)
    if alerts:
        latest = alerts[0]
        try:
            result = clients.escalate_alert(latest["id"])
            return json.dumps({**result, "allowed": True, "escalated": True}, ensure_ascii=False)
        except Exception as exc:
            return _refuse(f"refused: {exc}")
    result = clients.send_escalation(field, risk)
    return json.dumps({**result, "allowed": True, "escalated": True}, ensure_ascii=False)


ALL_TOOLS = [get_frost_risk, send_alert_to_parent, check_parent_reply, escalate_to_child]
