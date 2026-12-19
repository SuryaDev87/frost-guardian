"""The deterministic frost check: forecast -> risk -> decision -> alert -> wait -> escalate.

This works with no AI model at all, so the product is demonstrable (and testable) anywhere.
The Strands agent (agent.py) drives the same steps through tools and adds judgement and
conversation on top.

Alert records, delivery state, acknowledgements and escalations are stored in the notifier
state store: local JSON by default, or DynamoDB (including LocalStack) when configured.
"""

from __future__ import annotations

import time

from . import clients


def _alert_view(record: dict) -> dict:
    """Summary without private field snapshots."""
    return {key: value for key, value in record.items() if not key.startswith("_")}


def run_check(
    field: dict,
    scenario: str | None = None,
    is_recheck: bool = False,
    wait_seconds: int = 0,
    poll_seconds: int = 5,
    simulate_reply: str | None = None,
) -> dict:
    """Run one frost check for a registered field and return a summary of what happened."""
    forecast = clients.get_forecast(field["lat"], field["lon"], scenario)
    evaluation = clients.evaluate_risk(
        forecast, field["crop"], field["stage"], is_recheck, field_id=field["field_id"]
    )
    risk, decision = evaluation["risk"], evaluation["decision"]
    summary = {"field_id": field["field_id"], "decision": decision, "risk": risk, "events": []}
    if decision != "alert":
        return summary

    clients.clear_reply(field["field_id"])
    record = clients.create_alert(
        field,
        risk,
        decision,
        cycle_key=risk.get("worst_hour") or None,
        wait_seconds=wait_seconds,
    )
    summary["alert_id"] = record.get("id")
    summary["events"].append({"alert_sent": _alert_view(record)})
    if record.get("duplicate") and record.get("acknowledgement_status") == "acknowledged":
        summary["events"].append({"acknowledged": True})
        return summary
    if record.get("delivery_status") not in ("delivered", "sent", "queued", "in_app"):
        return summary

    if simulate_reply:
        clients.record_reply(field["field_id"], simulate_reply)
        clients.acknowledge_alert(record["id"], text=simulate_reply, source="simulate_reply")

    deadline = time.monotonic() + wait_seconds
    while True:
        if clients.has_replied(field["field_id"]):
            if not simulate_reply:
                clients.acknowledge_alert(record["id"], source="reply")
            summary["events"].append({"acknowledged": True})
            return summary
        if time.monotonic() >= deadline:
            break
        time.sleep(poll_seconds)

    if record.get("escalation_status") == "sent":
        summary["events"].append({"acknowledged": False})
        return summary
    escalated = clients.escalate_alert(record["id"])
    summary["events"].append({"escalated_to_child": escalated})
    return summary
