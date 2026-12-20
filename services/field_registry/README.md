# field_registry service

**One job:** remember which fields exist, what is grown there, and who to tell.

| | |
|---|---|
| Code | `core.py` (logic + two stores), `handler.py` (AWS Lambda entry) |
| Endpoints | `POST /fields`, `GET /fields`, `GET /fields/{field_id}`, `PATCH /fields/{field_id}`, `DELETE /fields/{field_id}` |
| Storage | local JSON file (default) or DynamoDB when `FG_FIELDS_TABLE` is set |
| AWS/local | SAM Lambda; set `FG_DYNAMODB_ENDPOINT` for LocalStack DynamoDB |
| Tests | `python -m pytest services/field_registry` |

## Validation

Fields validate names, language (`en`/`hi`), crop (`mustard`, `potato`, `wheat`), growth stage,
latitude/longitude ranges, and optional contact details (`name`, `contact_phone`, `child_phone`,
`whatsapp_consent`). `PATCH` accepts partial updates and rejects unknown keys.
Contact details are returned by `GET /fields` and `GET /fields/{field_id}` for the dashboard.
Do not log request bodies or contact details.

## Storage

- `JsonFileStore` is the default and works with no AWS account.
- `DynamoDBStore` is tested with a mocked table. LocalStack is supported by setting
  `FG_DYNAMODB_ENDPOINT`; see `infra/README.md`. It has **not** been run against a real AWS
  account or a live LocalStack container in this environment.
