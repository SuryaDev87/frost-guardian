import json

import pytest
from forecast.core import demo_forecast
from risk_engine import core, handler


def test_clear_frost_night_triggers_alert():
    risk = core.evaluate_frost_risk(demo_forecast("frost"), "mustard", "flowering")
    assert risk["score"] == 100
    assert risk["confidence"] == "high"
    assert risk["effective_min_c"] == -3.0  # -1.0 forecast minus 2.0 radiative adjustment
    assert core.decide(risk) == "alert"


def test_mild_night_is_ignored():
    risk = core.evaluate_frost_risk(demo_forecast("mild"), "mustard", "flowering")
    assert risk["score"] == 0
    assert core.decide(risk) == "ignore"


def _cloudy_cold_forecast(temp_c: float) -> dict:
    hours = [
        {"time": "2026-01-10T23:00", "temperature_c": temp_c, "wind_kmh": 15, "cloud_cover_pct": 90}
    ]
    return {"hours": hours}


def test_borderline_night_waits_for_recheck_then_alerts():
    risk = core.evaluate_frost_risk(_cloudy_cold_forecast(-0.5), "mustard", "flowering")
    assert risk["confidence"] == "low"  # only 0.5 degrees below the threshold
    assert core.decide(risk, is_recheck=False) == "recheck"
    assert core.decide(risk, is_recheck=True) == "alert"  # last chance: warn


def test_slightly_cold_night_stays_quiet_on_recheck():
    risk = core.evaluate_frost_risk(_cloudy_cold_forecast(1.0), "mustard", "flowering")
    assert 40 <= risk["score"] < 55
    assert core.decide(risk, is_recheck=False) == "recheck"
    assert core.decide(risk, is_recheck=True) == "ignore"


def test_missing_data_lowers_confidence():
    forecast = demo_forecast("frost")
    for hour in forecast["hours"][:10]:
        hour["temperature_c"] = None
    risk = core.evaluate_frost_risk(forecast, "mustard", "flowering")
    assert risk["confidence"] == "medium"  # was "high"
    assert any("no temperature data" in reason for reason in risk["reasons"])


def test_radiative_adjustment_levels():
    assert core.radiative_adjustment_c(10, 3) == 2.0
    assert core.radiative_adjustment_c(40, 10) == 1.0
    assert core.radiative_adjustment_c(90, 20) == 0.0
    assert core.radiative_adjustment_c(None, 3) == 0.0


def test_unknown_crop_and_stage_rejected():
    with pytest.raises(core.RiskError):
        core.evaluate_frost_risk(demo_forecast("frost"), "banana", "flowering")
    with pytest.raises(core.RiskError):
        core.evaluate_frost_risk(demo_forecast("frost"), "mustard", "harvest")


def test_no_usable_data_rejected():
    with pytest.raises(core.RiskError):
        core.evaluate_frost_risk(
            {"hours": [{"time": "x", "temperature_c": None}]}, "wheat", "tillering"
        )


def test_handler_roundtrip():
    body = {"forecast": demo_forecast("frost"), "crop": "mustard", "stage": "flowering"}
    out = handler.lambda_handler({"body": json.dumps(body)})
    assert out["statusCode"] == 200
    assert json.loads(out["body"])["decision"] == "alert"
    assert handler.lambda_handler({"body": "{}"})["statusCode"] == 400
