import json

import pytest
from forecast.core import demo_forecast
from risk_engine import core, handler


def test_all_supported_crops_have_stages_and_provisional_flag():
    rules = core.load_rules()
    expected = {
        "mustard",
        "potato",
        "wheat",
        "tomato",
        "peas",
        "chickpea",
        "barley",
        "lentil",
        "onion",
    }
    assert expected <= set(rules)
    for crop, stages in rules.items():
        assert stages, crop
        for stage, rule in stages.items():
            assert rule["provisional"] is True, (crop, stage)
            assert rule["recommendations"], (crop, stage)
            assert rule["recommendations_hi"], (crop, stage)


def test_risk_levels_are_four_level_and_include_recommendations():
    risk = core.evaluate_frost_risk(demo_forecast("frost"), "tomato", "flowering")
    assert risk["risk_level"] in ("low", "moderate", "high", "critical")
    assert risk["score"] == 100
    assert risk["risk_level"] == "critical"
    assert risk["recommendations"]
    assert risk["provisional_threshold"] is True
    assert risk["forecast_source"] == "demo:frost"
    assert risk["forecast_period"]["start"] and risk["forecast_period"]["end"]
    assert risk["data_quality"]["usable_hours"] > 0
    assert "not expert agricultural advice" in risk["advice_note"]


def test_new_crop_stage_boundary_and_unknown_stage():
    # Tomato at fruiting has a provisional 1.0 C threshold.
    forecast = {
        "source": "fixture",
        "hours": [
            {
                "time": "2026-01-10T23:00",
                "temperature_c": 1.0,
                "wind_kmh": 15,
                "cloud_cover_pct": 90,
            }
        ],
    }
    risk = core.evaluate_frost_risk(forecast, "tomato", "fruiting")
    # At the exact threshold the score is in the upper watch band (moderate risk).
    assert risk["score"] == 69
    assert risk["risk_level"] == "moderate"
    colder = {
        "source": "fixture",
        "hours": [
            {
                "time": "2026-01-10T23:00",
                "temperature_c": 0.0,
                "wind_kmh": 15,
                "cloud_cover_pct": 90,
            }
        ],
    }
    assert core.evaluate_frost_risk(colder, "tomato", "fruiting")["risk_level"] == "high"
    with pytest.raises(core.RiskError):
        core.evaluate_frost_risk(forecast, "tomato", "tillering")


def test_missing_weather_data_is_insufficient_not_safe():
    with pytest.raises(core.InsufficientData):
        core.evaluate_frost_risk({"hours": []}, "wheat", "tillering")
    body = {"forecast": {"hours": []}, "crop": "wheat", "stage": "tillering"}
    out = handler.lambda_handler({"body": json.dumps(body)})
    payload = json.loads(out["body"])
    assert out["statusCode"] == 422
    assert payload["insufficient_data"] is True
    assert payload["risk_level"] == "insufficient"


def test_handler_includes_evaluation_context_and_field_id():
    body = {
        "forecast": demo_forecast("frost"),
        "crop": "barley",
        "stage": "flowering",
        "field_id": "abc12345",
    }
    payload = json.loads(handler.lambda_handler({"body": json.dumps(body)})["body"])
    evaluation = payload["evaluation"]
    assert evaluation["field_id"] == "abc12345"
    assert evaluation["evaluated_at"]
    assert evaluation["forecast_source"] == "demo:frost"
    assert evaluation["recommendations"]
    assert payload["risk"]["risk_level"] in ("high", "critical")
