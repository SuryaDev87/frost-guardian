"""AWS Lambda entry point for the risk engine.

POST /risk/evaluate
  body: {"forecast": {...}, "crop": "mustard", "stage": "flowering", "is_recheck": false}
  returns: {"risk": {...}, "decision": "alert" | "recheck" | "ignore"}
"""

import json

try:
    import core
except ImportError:
    from . import core


def _response(status: int, body: dict) -> dict:
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(body),
    }


def lambda_handler(event, context=None):
    try:
        payload = json.loads(event.get("body") or "{}")
        risk = core.evaluate_frost_risk(payload["forecast"], payload["crop"], payload["stage"])
        decision = core.decide(risk, bool(payload.get("is_recheck", False)))
        score = risk["score"]
        risk_level = "warning" if score >= 70 else "watch" if score >= 40 else "safe"
        return _response(200, {"risk": risk, "decision": decision, "risk_level": risk_level})
    except (KeyError, json.JSONDecodeError):
        return _response(400, {"error": "body must be JSON with forecast, crop and stage"})
    except core.RiskError as exc:
        return _response(400, {"error": str(exc)})
