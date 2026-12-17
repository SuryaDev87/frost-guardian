"""The deterministic frost check: forecast -> risk -> decision -> alert -> wait -> escalate.

This works with no AI model at all, so the product is demonstrable (and testable) anywhere.
The Strands agent (agent.py) drives the same steps through tools and adds judgement and
conversation on top.
"""

from __future__ import annotations

import time

from . import clients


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
    evaluation = clients.evaluate_risk(forecast, field["crop"], field["stage"], is_recheck)
    risk, decision = evaluation["risk"], evaluation["decision"]
    summary = {"field_id": field["field_id"], "decision": decision, "risk": risk, "events": []}
    if decision != "alert":
        return summary

    clients.clear_reply(field["field_id"])
    summary["events"].append({"alert_sent": clients.send_alert(field, risk)})

    if simulate_reply:
        clients.record_reply(field["field_id"], simulate_reply)

    deadline = time.monotonic() + wait_seconds
    while True:
        if clients.has_replied(field["field_id"]):
            summary["events"].append({"acknowledged": True})
            return summary
        if time.monotonic() >= deadline:
            break
        time.sleep(poll_seconds)

    summary["events"].append({"escalated_to_child": clients.send_escalation(field, risk)})
    return summary
