# Windows local AWS tooling

This procedure uses DynamoDB Local, dummy credentials and the project local HTTP API.

## Prerequisites

- Python virtual environment at `.venv`
- Java 17 or newer
- AWS CLI
- DynamoDB Local extracted under `.local\dynamodb-local`

## Start local services

From the repository root in PowerShell:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\setup_local_aws.ps1 -Port 3100
```

The setup script creates or confirms:

- `frost-guardian-users-dev`
- `frost-guardian-fields-dev`
- `frost-guardian-state-dev`
- DynamoDB Local at `http://127.0.0.1:4566`
- Local API at `http://127.0.0.1:3100`

Existing `.local\dynamodb-data` data is preserved.

## Run local workflows

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\run_local_aws.ps1 -Port 3100 -SkipSetup
```

The script creates a local test user and a unique field, then exercises authentication,
create/read/update, forecast handling, invalid and missing field errors, reminder storage,
scheduled alerts, duplicate protection, notification history and DynamoDB reads. Test records are
retained in `.local`; existing database data is preserved.

## Inspect persistent data

Restart the API and DynamoDB Local while retaining `.local\dynamodb-data`. Inspect the field and
tables:

```powershell
$token = "<valid local session token>"
Invoke-RestMethod -Method Get -Uri "http://127.0.0.1:3100/fields/<field-id>" `
  -Headers @{ Authorization = "Bearer $token" }

aws dynamodb list-tables --endpoint-url http://127.0.0.1:4566 --region us-east-1 --output json
```

Set dummy credentials only for local commands:

```powershell
$env:AWS_ACCESS_KEY_ID = "test"
$env:AWS_SECRET_ACCESS_KEY = "test"
$env:AWS_DEFAULT_REGION = "us-east-1"
```
