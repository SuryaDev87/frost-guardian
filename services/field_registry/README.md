# field_registry service

**One job:** remember which fields exist, what is grown there, and who to tell.

| | |
|---|---|
| Code | `core.py` (logic + two stores), `handler.py` (AWS Lambda entry) |
| Endpoints | `POST /fields`, `GET /fields`, `GET /fields/{field_id}` |
| Storage | local JSON file (default) or DynamoDB when `FG_FIELDS_TABLE` is set |
| AWS | Lambda + API Gateway + DynamoDB |
| Tests | `python -m pytest services/field_registry` |

The JSON store is tested. The DynamoDB store is written but **not yet run against a real AWS
account** - verify it first when you deploy.
