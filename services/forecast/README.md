# forecast service

**One job:** give everyone else a clean hourly forecast for a place.

| | |
|---|---|
| Code | `core.py` (logic), `handler.py` (AWS Lambda entry) |
| Source | [Open-Meteo](https://open-meteo.com) - free, no API key |
| Endpoint | `GET /forecast?lat=..&lon=..[&hours=18][&scenario=frost\|mild\|borderline]` |
| AWS/local | Lambda handler; works through `scripts/local_api.py` or SAM CLI |
| Tests | `python -m pytest services/forecast` |

`scenario=frost` returns deterministic fake data (a clear, calm, sub-zero night) so the product
can be demonstrated on any day, even in summer. `scenario=mild` is a warm night, and
`scenario=borderline` is a cloudy, windy night just below 0°C (used to demo the recheck step).
Demo data is used only when `scenario` is explicitly requested. Connected mode never substitutes
fake weather on a provider error.

Provider failures (network errors, timeouts, invalid JSON, invalid shape, empty hourly data)
raise `ForecastUnavailable` and the handler returns `502`. Bad coordinates or hours return `400`.
Output shape is documented at the top of `core.py`.
