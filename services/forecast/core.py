"""Forecast service: fetch and normalise an hourly weather forecast.

Pure Python, standard library only. Uses the free Open-Meteo API (no API key).
Every other service sees the same normalised shape, whatever the source:

    {"lat": 26.2, "lon": 78.1, "source": "open-meteo",
     "hours": [{"time": "2026-01-10T18:00", "temperature_c": 9.0, "dew_point_c": 6.0,
                "wind_kmh": 3.0, "cloud_cover_pct": 5, "humidity_pct": 60}, ...]}
"""

from __future__ import annotations

import json
import urllib.error
import urllib.parse
import urllib.request
from datetime import UTC, datetime, timedelta

OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"
HOURLY_FIELDS = [
    "temperature_2m",
    "dew_point_2m",
    "wind_speed_10m",
    "cloud_cover",
    "relative_humidity_2m",
]
# Short in-process cache so dashboard refreshes do not hammer Open-Meteo.
CACHE_TTL_SECONDS = 600
_CACHE: dict[tuple[float, float, int], tuple[float, dict]] = {}


class ForecastError(Exception):
    """Raised when a forecast request is invalid or cannot be understood."""


class ForecastUnavailable(ForecastError):
    """Raised when the weather provider is unavailable or returns unusable data."""


def validate_coordinates(lat: float, lon: float) -> tuple[float, float]:
    lat, lon = float(lat), float(lon)
    if not -90 <= lat <= 90 or not -180 <= lon <= 180:
        raise ForecastError("lat must be within -90..90 and lon within -180..180")
    return lat, lon


def build_url(lat: float, lon: float, hours: int = 18) -> str:
    params = {
        "latitude": lat,
        "longitude": lon,
        "hourly": ",".join(HOURLY_FIELDS),
        "forecast_hours": hours,
        "timezone": "auto",
    }
    return f"{OPEN_METEO_URL}?{urllib.parse.urlencode(params)}"


def normalise(raw: dict, lat: float, lon: float) -> dict:
    """Convert an Open-Meteo response into the shape documented above."""
    hourly = raw.get("hourly") or {}
    times = hourly.get("time") or []

    def column(name: str) -> list:
        values = list(hourly.get(name) or [])
        return values + [None] * (len(times) - len(values))

    temp, dew, wind = column("temperature_2m"), column("dew_point_2m"), column("wind_speed_10m")
    cloud, humidity = column("cloud_cover"), column("relative_humidity_2m")
    hours = [
        {
            "time": t,
            "temperature_c": temp[i],
            "dew_point_c": dew[i],
            "wind_kmh": wind[i],
            "cloud_cover_pct": cloud[i],
            "humidity_pct": humidity[i],
        }
        for i, t in enumerate(times)
    ]
    now_iso = datetime.now(UTC).isoformat()
    return {
        "lat": lat,
        "lon": lon,
        "source": "open-meteo",
        "fetched_at": now_iso,
        "forecast_period": (
            {"start": hours[0]["time"], "end": hours[-1]["time"]} if hours else None
        ),
        "hours": hours,
    }


def fetch_forecast(
    lat: float, lon: float, hours: int = 18, timeout: int = 10, use_cache: bool = True
) -> dict:
    import time

    lat, lon = validate_coordinates(lat, lon)
    hours = int(hours)
    if not 1 <= hours <= 48:
        raise ForecastError("hours must be between 1 and 48")
    key = (round(lat, 4), round(lon, 4), hours)
    if use_cache:
        cached = _CACHE.get(key)
        if cached and time.monotonic() - cached[0] < CACHE_TTL_SECONDS:
            return json.loads(json.dumps(cached[1]))
    try:
        with urllib.request.urlopen(build_url(lat, lon, hours), timeout=timeout) as resp:
            raw = json.loads(resp.read())
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError) as exc:
        raise ForecastUnavailable(f"could not fetch forecast: {exc}") from exc
    if not isinstance(raw, dict) or not isinstance(raw.get("hourly"), dict):
        raise ForecastUnavailable("forecast provider returned an invalid response")
    times = raw["hourly"].get("time")
    if not isinstance(times, list):
        raise ForecastUnavailable("forecast provider returned no hourly times")
    forecast = normalise(raw, lat, lon)
    if not forecast["hours"]:
        raise ForecastUnavailable("forecast provider returned no hourly data")
    if use_cache:
        _CACHE[key] = (time.monotonic(), json.loads(json.dumps(forecast)))
    return forecast


# --- Demo scenarios: deterministic data so the product can be shown on any day ---

_DEMO_TEMPS = {
    "frost": [9, 7, 5, 3, 2, 1, 1, 0.5, 0, -0.5, -1, -1, -0.5, 0, 2, 5, 8, 10],
    "mild": [14, 13, 12, 11, 10, 10, 9, 9, 9, 8, 8, 8, 9, 10, 12, 14, 16, 17],
    "borderline": [8, 6, 4, 3, 2, 1.5, 1, 0.5, 0, 0, -0.5, -0.5, 0, 0.5, 2, 4, 6, 8],
}
_DEMO_SKY = {"frost": (5, 3), "mild": (80, 14), "borderline": (90, 15)}  # (cloud %, wind km/h)


def demo_forecast(scenario: str = "frost", lat: float = 26.2183, lon: float = 78.1828) -> dict:
    """A synthetic 18-hour forecast starting at 18:00. Scenarios: frost, mild, borderline."""
    if scenario not in _DEMO_TEMPS:
        raise ForecastError(f"unknown scenario '{scenario}', choose from {sorted(_DEMO_TEMPS)}")
    cloud, wind = _DEMO_SKY[scenario]
    start = datetime(2026, 1, 10, 18, 0)
    hours = [
        {
            "time": (start + timedelta(hours=i)).isoformat(timespec="minutes"),
            "temperature_c": t,
            "dew_point_c": t - 3,
            "wind_kmh": wind,
            "cloud_cover_pct": cloud,
            "humidity_pct": 60,
        }
        for i, t in enumerate(_DEMO_TEMPS[scenario])
    ]
    return {
        "lat": lat,
        "lon": lon,
        "source": f"demo:{scenario}",
        "simulated": True,
        "fetched_at": "2026-01-10T17:00:00+00:00",
        "forecast_period": {"start": hours[0]["time"], "end": hours[-1]["time"]},
        "hours": hours,
    }
