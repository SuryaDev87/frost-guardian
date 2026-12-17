import pytest
from forecast import core


def test_normalise_open_meteo_response():
    raw = {
        "hourly": {
            "time": ["2026-01-10T18:00", "2026-01-10T19:00"],
            "temperature_2m": [9.0, 7.5],
            "dew_point_2m": [6.0, 5.0],
            "wind_speed_10m": [3.0, 4.0],
            "cloud_cover": [5, 10],
            "relative_humidity_2m": [60, 62],
        }
    }
    result = core.normalise(raw, 26.2, 78.1)
    assert result["source"] == "open-meteo"
    assert len(result["hours"]) == 2
    assert result["hours"][1]["temperature_c"] == 7.5
    assert result["hours"][0]["cloud_cover_pct"] == 5


def test_normalise_pads_missing_columns_with_none():
    raw = {"hourly": {"time": ["2026-01-10T18:00"], "temperature_2m": [4.0]}}
    hour = core.normalise(raw, 0, 0)["hours"][0]
    assert hour["temperature_c"] == 4.0
    assert hour["wind_kmh"] is None


def test_build_url_contains_expected_parameters():
    url = core.build_url(26.2, 78.1, 12)
    assert "latitude=26.2" in url and "forecast_hours=12" in url
    assert "temperature_2m" in url


def test_invalid_coordinates_rejected():
    with pytest.raises(core.ForecastError):
        core.validate_coordinates(120, 10)


def test_demo_scenarios():
    frost = core.demo_forecast("frost")
    assert len(frost["hours"]) == 18
    assert min(h["temperature_c"] for h in frost["hours"]) < 0
    with pytest.raises(core.ForecastError):
        core.demo_forecast("tornado")


def test_borderline_scenario_is_cloudy_windy_and_just_below_zero():
    forecast = core.demo_forecast("borderline")
    assert forecast["source"] == "demo:borderline"
    assert len(forecast["hours"]) == 18
    assert min(h["temperature_c"] for h in forecast["hours"]) == -0.5
    assert all(h["cloud_cover_pct"] == 90 and h["wind_kmh"] == 15 for h in forecast["hours"])


def test_handler_requires_coordinates():
    from forecast import handler

    assert handler.lambda_handler({"queryStringParameters": {}})["statusCode"] == 400
    ok = handler.lambda_handler({"queryStringParameters": {"scenario": "mild"}})
    assert ok["statusCode"] == 200
