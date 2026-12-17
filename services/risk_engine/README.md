# risk_engine service

**One job:** decide whether tonight is dangerous for a crop, and whether to wake the farmer.

| | |
|---|---|
| Code | `core.py` (logic), `handler.py` (AWS Lambda entry), `data/crop_rules.json` |
| Endpoint | `POST /risk/evaluate` |
| AWS | Lambda + API Gateway |
| Tests | `python -m pytest services/risk_engine` |

## How it decides

1. Take the coldest hour in the forecast. On clear, calm nights the crop surface is colder than
   the air, so subtract 1-2 degrees (`radiative_adjustment_c`).
2. Compare with the crop's damage threshold -> **score 0-100** (70+ means below the threshold).
3. Work out **confidence** from how close the call is and how much data is missing.
4. `decide()` returns `alert`, `recheck` or `ignore`. Borderline nights are rechecked later
   instead of alerting immediately, so the farmer is not woken by false alarms.

## Important: the crop thresholds are placeholders

`data/crop_rules.json` contains **placeholder numbers for development**. Before anyone relies
on this product, replace them with values from ICAR / state agriculture department advisories
and record the source for each in `docs/crop-rules-sources.md`. This is the most valuable
contribution an agriculture-savvy person can make.
