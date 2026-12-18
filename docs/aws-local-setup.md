# Windows local AWS verification

This procedure uses DynamoDB Local, dummy credentials and the project local HTTP API.
It does not deploy resources to AWS or require billing.

## Prerequisites

- Python virtual environment at `.venv`
- Java 17 or newer
- AWS CLI
- SAM CLI
- DynamoDB Local extracted under `.local\dynamodb-local`

Docker is not required for DynamoDB Local or the local HTTP API. Docker/SAM local invocation
remains blocked until a working Docker daemon is available.

## Start the stack

From the repository root in PowerShell:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\setup_local_aws.ps1 -Port 3100
```

The setup script creates or verifies:

- `frost-guardian-fields-dev`
- `frost-guardian-state-dev`
- DynamoDB Local at `http://127.0.0.1:4566`
- Local API at `http://127.0.0.1:3100`

Existing `.local\dynamodb-data` data is preserved.

## Run the verification

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\run_local_aws.ps1 -Port 3100 -SkipSetup
```

The script creates a unique field, verifies create/read/update, forecast handling, invalid and
missing field errors, reminder storage, scheduled alerts, duplicate protection, notification
history and direct DynamoDB reads. It does not delete existing database data.

## Verify persistence manually

Stop only the current API and DynamoDB Local processes, then restart both while retaining
`.local\dynamodb-data`. Verify the field and tables:

```powershell
Invoke-RestMethod -Method Get -Uri "http://127.0.0.1:3100/fields/<field-id>"

aws dynamodb list-tables --endpoint-url http://127.0.0.1:4566 --region us-east-1 --output json
```

Set dummy credentials only for local commands:

```powershell
$env:AWS_ACCESS_KEY_ID = "test"
$env:AWS_SECRET_ACCESS_KEY = "test"
$env:AWS_DEFAULT_REGION = "us-east-1"
```

## SAM validation

```powershell
& "C:\Program Files\Amazon\AWSSAMCLI\bin\sam.cmd" validate -t infra/template.yaml
& "C:\Program Files\Amazon\AWSSAMCLI\bin\sam.cmd" build -t infra/template.yaml
```

Successful validation/build does not prove Lambda containers run. SAM local invocation requires
a working Docker daemon.
