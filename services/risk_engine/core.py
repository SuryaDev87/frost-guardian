"""Risk engine: turns a forecast into a frost-risk score and an alert decision.

Pure Python, no network, no AWS. This is the heart of the product: *when* to wake a
farmer at night. A wrong alert costs trust, a missed alert costs a crop, so the engine
returns a score AND a confidence level, and `decide()` turns those into one of:

    "alert"   - warn the farmer now
    "recheck" - not sure yet; evaluate again later tonight with a fresher forecast
    "ignore"  - no meaningful risk

Crop thresholds live in data/crop_rules.json and are PROVISIONAL until an agricultural
expert verifies them (see docs/crop-rules-sources.md). Missing weather data never returns a
safe result: it raises RiskError so callers show "unable to evaluate", not "safe".
"""

from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path

RULES_PATH = Path(__file__).parent / "data" / "crop_rules.json"
WATCH_BAND_C = 3.0  # within this many degrees above the critical temp we call it "watch"


class RiskError(Exception):
    """Raised for unknown crops/stages or unusable forecasts."""


class InsufficientData(RiskError):
    """Raised when the forecast has no usable temperature data. Never treat as safe."""


def load_rules(path: Path = RULES_PATH) -> dict:
    with open(path, encoding="utf-8") as handle:
        rules = json.load(handle)
    return {crop: stages for crop, stages in rules.items() if not crop.startswith("_")}


def stage_rule(crop: str, stage: str, rules: dict | None = None) -> dict:
    rules = rules or load_rules()
    if crop not in rules:
        raise RiskError(f"unknown crop '{crop}', known: {sorted(rules)}")
    if stage not in rules[crop]:
        raise RiskError(f"unknown stage '{stage}' for {crop}, known: {sorted(rules[crop])}")
    return rules[crop][stage]


def critical_temperature(crop: str, stage: str, rules: dict | None = None) -> float:
    return float(stage_rule(crop, stage, rules)["critical_c"])


def radiative_adjustment_c(cloud_pct: float | None, wind_kmh: float | None) -> float:
    """How much colder than the forecast air temperature the crop surface may get.

    Clear, calm nights let the ground lose heat to the sky (radiative frost).
    """
    if cloud_pct is None or wind_kmh is None:
        return 0.0
    if cloud_pct < 30 and wind_kmh < 7:
        return 2.0
    if cloud_pct < 50 and wind_kmh < 12:
        return 1.0
    return 0.0


def _score(effective_min_c: float, critical_c: float) -> int:
    watch_c = critical_c + WATCH_BAND_C
    if effective_min_c >= watch_c:
        return 0
    if effective_min_c >= critical_c:  # in the watch band: 0..69
        return round(69 * (watch_c - effective_min_c) / WATCH_BAND_C)
    depth = min(critical_c - effective_min_c, WATCH_BAND_C)  # below critical: 70..100
    return round(70 + 30 * depth / WATCH_BAND_C)


def risk_level_for_score(score: float) -> str:
    """Four-level risk level: low, moderate, high, critical."""
    if score >= 90:
        return "critical"
    if score >= 70:
        return "high"
    if score >= 40:
        return "moderate"
    return "low"


def _confidence(effective_min_c: float, critical_c: float, missing_ratio: float) -> str:
    margin = abs(effective_min_c - critical_c)
    level = 2 if margin >= 2 else 1 if margin >= 1 else 0
    if missing_ratio > 0.25:
        level = max(0, level - 1)
    return ["low", "medium", "high"][level]


def evaluate_frost_risk(
    forecast: dict,
    crop: str,
    stage: str,
    rules: dict | None = None,
    field_id: str | None = None,
) -> dict:
    if not isinstance(forecast, dict):
        raise RiskError("forecast must be an object")
    rule = stage_rule(crop, stage, rules)
    critical_c = float(rule["critical_c"])
    hours = forecast.get("hours") or []
    if not isinstance(hours, list) or not hours:
        raise InsufficientData("forecast has no usable temperature data")
    usable = []
    for hour in hours:
        if not isinstance(hour, dict) or hour.get("temperature_c") is None:
            continue
        adjustment = radiative_adjustment_c(hour.get("cloud_cover_pct"), hour.get("wind_kmh"))
        usable.append((hour["temperature_c"] - adjustment, hour, adjustment))
    if not usable:
        raise InsufficientData("forecast has no usable temperature data")

    effective_min, worst, adjustment = min(usable, key=lambda item: item[0])
    missing_ratio = 1 - len(usable) / len(hours)
    score = _score(effective_min, critical_c)

    reasons = [f"Forecast low {worst['temperature_c']:.1f}°C at {worst['time']}"]
    if adjustment:
        reasons.append(
            f"Clear, calm sky: crop surface may be ~{adjustment:.0f}°C colder than the air"
        )
    reasons.append(f"{crop} ({stage}) damage threshold: {critical_c:.1f}°C")
    if missing_ratio > 0:
        reasons.append(f"{missing_ratio:.0%} of forecast hours had no temperature data")

    recommendations = list(rule.get("recommendations") or [])
    recommendations_hi = list(rule.get("recommendations_hi") or [])
    provisional = bool(rule.get("provisional", True))
    if provisional:
        reasons.append(
            "Crop threshold is provisional and not yet verified by an agriculture expert"
        )

    source = str(forecast.get("source") or "unknown")
    times = [str(hour.get("time")) for hour in hours if isinstance(hour, dict) and hour.get("time")]
    forecast_period = {"start": times[0], "end": times[-1]} if times else None

    return {
        "score": score,
        "risk_level": risk_level_for_score(score),
        "confidence": _confidence(effective_min, critical_c, missing_ratio),
        "worst_hour": worst["time"],
        "min_temp_c": worst["temperature_c"],
        "effective_min_c": round(effective_min, 1),
        "critical_c": critical_c,
        "crop": crop,
        "stage": stage,
        "provisional_threshold": provisional,
        "reasons": reasons,
        "recommendations": recommendations,
        "recommendations_hi": recommendations_hi,
        "data_quality": {
            "usable_hours": len(usable),
            "total_hours": len(hours),
            "missing_ratio": round(missing_ratio, 3),
            "sufficient": True,
        },
        "forecast_source": source,
        "forecast_period": forecast_period,
        "evaluated_at": datetime.now(UTC).isoformat(),
        "field_id": field_id,
        "advice_note": (
            "General guidance only, not expert agricultural advice. "
            "Following it does not guarantee protection from frost damage."
        ),
    }


def decide(risk: dict, is_recheck: bool = False) -> str:
    """Policy: alert on high-confidence danger; otherwise wait for a recheck.

    On the final recheck there is no later chance, so we err on the side of warning.
    """
    score, confidence = risk["score"], risk["confidence"]
    if score >= 70 and confidence != "low":
        return "alert"
    if score >= 40:
        if not is_recheck:
            return "recheck"
        return "alert" if score >= 55 else "ignore"
    return "ignore"
