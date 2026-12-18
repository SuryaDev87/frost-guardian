"""AWS Lambda entry point for the risk engine.

POST /risk/evaluate
  body: {"forecast": {...}, "crop": "mustard", "stage": "flowering",
         "is_recheck": false, "field_id": "abc12345" (optional)}
  returns: {"risk": {...}, "decision": "alert" | "recheck" | "ignore",
            "risk_level": "safe" | "watch" | "warning",
            "evaluation": {"field_id", "evaluated_at", "recommendations", ...}}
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
        "body": json.dumps(body, ensure_ascii=False),
    }


def lambda_handler(event, context=None):
    try:
        payload = json.loads(event.get("body") or "{}")
        if not isinstance(payload, dict):
            raise ValueError("body must be a JSON object")
        field_id = payload.get("field_id")
        if field_id is not None and not isinstance(field_id, str):
            raise ValueError("field_id must be a string")
        risk = core.evaluate_frost_risk(
            payload["forecast"], payload["crop"], payload["stage"], field_id=field_id
        )
        decision = core.decide(risk, bool(payload.get("is_recheck", False)))
        score = risk["score"]
        risk_level = "warning" if score >= 70 else "watch" if score >= 40 else "safe"
        evaluation = {
            "field_id": field_id,
            "crop": risk["crop"],
            "stage": risk["stage"],
            "decision": decision,
            "risk_level": risk["risk_level"],
            "evaluated_at": risk["evaluated_at"],
            "forecast_source": risk["forecast_source"],
            "forecast_period": risk["forecast_period"],
            "recommendations": risk["recommendations"],
            "recommendations_hi": risk["recommendations_hi"],
            "data_quality": risk["data_quality"],
            "advice_note": risk["advice_note"],
        }
        return _response(
            200,
            {
                "risk": risk,
                "decision": decision,
                "risk_level": risk_level,
                "evaluation": evaluation,
            },
        )
    except (KeyError, json.JSONDecodeError, ValueError, TypeError):
        return _response(400, {"error": "body must be JSON with forecast, crop and stage"})
    except core.InsufficientData as exc:
        # Never report a missing-data forecast as safe.
        return _response(
            422, {"error": str(exc), "insufficient_data": True, "risk_level": "insufficient"}
        )
    except core.RiskError as exc:
        return _response(400, {"error": str(exc)})
