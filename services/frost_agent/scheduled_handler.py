"""Lambda handler for EventBridge-triggered frost monitoring.

It can also be invoked locally with SAM CLI. Flow:
  1. List all registered fields.
  2. Fetch each forecast, evaluate risk, and save the risk evaluation.
  3. Create a duplicate-safe alert when the decision is `alert`.
  4. Process pending escalations after the reply wait period.
  5. Process due field reminders (fresh forecast, deterministic risk, in-app notification).
  6. Continue with other fields if one field fails.
"""

from __future__ import annotations

import json
from datetime import UTC, datetime

from . import clients
from .reminders import process_due_reminders


def _iso(now_fn=None) -> str:
    return (now_fn() if now_fn else datetime.now(UTC)).isoformat()


def run_scheduled_check(
    scenario: str | None = None,
    phase: str = "evening",
    now_fn=None,
) -> list[dict]:
    """Run one monitoring pass and return event records (no private contact data)."""
    events: list[dict] = []
    is_recheck = phase == "recheck"
    fields = clients.list_fields()
    for field in fields:
        field_id = str(field.get("field_id", "unknown"))
        event = {"field_id": field_id, "phase": phase, "timestamp": _iso(now_fn)}
        try:
            forecast = clients.get_forecast(field["lat"], field["lon"], scenario)
            evaluation = clients.evaluate_risk(
                forecast, field["crop"], field["stage"], is_recheck, field_id=field_id
            )
            risk, decision = evaluation["risk"], evaluation["decision"]
            clients.save_risk_evaluation(
                field_id,
                evaluation,
                context={"phase": phase, "scenario": scenario or "live"},
                owner_id=field.get("owner_id"),
            )
            event["decision"] = decision
            if risk.get("risk_level") in ("high", "critical"):
                record = clients.create_alert(
                    field,
                    risk,
                    "alert",
                    cycle_key=risk.get("worst_hour") or None,
                    owner_id=field.get("owner_id"),
                    now_fn=now_fn,
                )
                event["alert_id"] = record.get("id")
                event["delivery_status"] = record.get("delivery_status")
                event["duplicate"] = bool(record.get("duplicate"))
            events.append(event)
        except Exception as exc:
            event["decision"] = "error"
            event["error"] = f"{type(exc).__name__}: {exc}"
            events.append(event)

    events.extend(process_pending_escalations(now_fn=now_fn))
    events.extend(process_due_reminders(scenario=scenario, now_fn=now_fn))
    return events


def process_pending_escalations(now_fn=None) -> list[dict]:
    """Try to escalate delivered, unacknowledged alerts after the wait period."""
    events: list[dict] = []
    try:
        alerts = clients.list_alerts()
    except Exception as exc:
        return [
            {
                "phase": "escalation",
                "decision": "error",
                "error": f"{type(exc).__name__}: {exc}",
                "timestamp": _iso(now_fn),
            }
        ]
    for alert in alerts:
        if alert.get("acknowledgement_status") == "acknowledged":
            continue
        if alert.get("delivery_status") not in ("delivered", "sent", "queued", "in_app"):
            continue
        if alert.get("escalation_status") in ("sent", "sending", "cancelled", "blocked"):
            continue
        alert_id = alert.get("id")
        event = {
            "phase": "escalation",
            "alert_id": alert_id,
            "field_id": alert.get("field_id"),
            "timestamp": _iso(now_fn),
        }
        try:
            result = clients.escalate_alert(alert_id)
            event["decision"] = "escalated"
            event["status"] = result.get("status")
            event["simulated"] = result.get("simulated")
        except Exception as exc:
            message = str(exc)
            if "waiting period" in message.lower():
                event["decision"] = "waiting_period"
            elif "acknowledged" in message.lower():
                event["decision"] = "acknowledged"
            elif "not found" in message.lower():
                event["decision"] = "not_found"
            else:
                event["decision"] = "error"
                event["error"] = f"{type(exc).__name__}: {message}"
        events.append(event)
    return events


def _dev_endpoints_enabled() -> bool:
    import os

    raw = os.getenv("FG_ENABLE_DEV_ENDPOINTS")
    if raw is not None and raw.strip() != "":
        return raw.strip().lower() in ("1", "true", "yes", "on")
    if os.getenv("FG_MODE", "local").strip().lower() == "cloud":
        return False
    return not bool(os.getenv("FG_STATE_TABLE"))


def lambda_handler(event=None, context=None):
    event = event if isinstance(event, dict) else {}
    phase = str(event.get("phase") or "evening")
    scenario = event.get("scenario") or None
    if scenario is not None:
        scenario = str(scenario)
    if event.get("reminders_only"):
        if not _dev_endpoints_enabled():
            return {
                "statusCode": 403,
                "headers": {"Content-Type": "application/json"},
                "body": json.dumps(
                    {"error": "dev reminder trigger is disabled in this environment"}
                ),
            }
        events = process_due_reminders(scenario=scenario, force=bool(event.get("force")))
    else:
        events = run_scheduled_check(scenario=scenario, phase=phase)
    return {
        "statusCode": 200,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps({"events": events, "count": len(events)}, ensure_ascii=False),
    }
