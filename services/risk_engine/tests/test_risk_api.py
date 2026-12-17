import json

from forecast.core import demo_forecast
from risk_engine import handler


def test_handler_returns_risk_level_and_context():
    body = {"forecast": demo_forecast("frost"), "crop": "mustard", "stage": "flowering"}
    out = handler.lambda_handler({"body": json.dumps(body)})
    payload = json.loads(out["body"])
    assert out["statusCode"] == 200
    assert payload["risk_level"] == "warning"
    assert payload["decision"] == "alert"
    assert payload["risk"]["crop"] == "mustard"
    assert payload["risk"]["stage"] == "flowering"
    assert payload["risk"]["min_temp_c"] == -1.0
    assert payload["risk"]["effective_min_c"] == -3.0
    assert payload["risk"]["reasons"]


def test_handler_returns_safe_level_for_mild_night():
    body = {"forecast": demo_forecast("mild"), "crop": "mustard", "stage": "flowering"}
    payload = json.loads(handler.lambda_handler({"body": json.dumps(body)})["body"])
    assert payload["risk_level"] == "safe"
    assert payload["decision"] == "ignore"
