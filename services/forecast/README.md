# forecast service

**One job:** give everyone else a clean hourly forecast for a place.

| | |
|---|---|
| Code | `core.py` (logic), `handler.py` (AWS Lambda entry) |
| Source | [Open-Meteo](https://open-meteo.com) - free, no API key |
| Endpoint | `GET /forecast?lat=..&lon=..[&hours=18][&scenario=frost\|mild]` |
| AWS | Lambda + API Gateway |
| Tests | `python -m pytest services/forecast` |

`scenario=frost` returns deterministic fake data (a clear, calm, sub-zero night) so the product
can be demonstrated on any day, even in summer. Output shape is documented at the top of `core.py`.
