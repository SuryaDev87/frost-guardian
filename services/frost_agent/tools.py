"""Tools the Strands agent can call. Each one is a thin wrapper over the service clients."""

from __future__ import annotations

import json

from strands import tool

from . import clients

_last_risk: dict[str, dict] = {}  # field_id -> most recent risk assessment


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
    evaluation = clients.evaluate_risk(forecast, field["crop"], field["stage"], is_recheck)
    _last_risk[field_id] = evaluation["risk"]
    return json.dumps(evaluation, ensure_ascii=False)


@tool
def send_alert_to_parent(field_id: str, note: str = "") -> str:
    """Send the frost alert to the parent. Only use after get_frost_risk returned 'alert'.

    Args:
        field_id: The id of the registered field.
        note: Optional extra sentence in simple Hindi to append to the standard alert.
    """
    field, risk = clients.get_field(field_id), _last_risk.get(field_id)
    if not field or not risk:
        return json.dumps({"error": "call get_frost_risk for this field first"})
    clients.clear_reply(field_id)
    return json.dumps(clients.send_alert(field, risk, note), ensure_ascii=False)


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

    Args:
        field_id: The id of the registered field.
    """
    field, risk = clients.get_field(field_id), _last_risk.get(field_id)
    if not field or not risk:
        return json.dumps({"error": "call get_frost_risk for this field first"})
    return json.dumps(clients.send_escalation(field, risk), ensure_ascii=False)


ALL_TOOLS = [get_frost_risk, send_alert_to_parent, check_parent_reply, escalate_to_child]
