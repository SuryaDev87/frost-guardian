# Local backend setup (SAM, LocalStack, local API)

Frost Guardian is **local-first** for the hackathon. No real AWS account, cloud deployment, or
billing is needed. This folder contains the SAM template, a LocalStack table setup script, and
local event files for the scheduled handler.

## Tool status in this repository

| Tool | Status | Notes |
|---|---|---|
| Strands Agents | Existing, optional | Agent code in `services/frost_agent/agent.py`; tests use a mocked model unless you install `.[agent]` |
| Local JSON storage | Integrated and tested | Default store for fields and workflow state |
| DynamoDB adapter | Integrated; mocked tests pass | Talks to LocalStack when `FG_DYNAMODB_ENDPOINT` is set |
| Local HTTP API (`scripts/local_api.py`) | Integrated | Runs all Lambda handlers locally with the standard library |
| AWS SAM template (`infra/template.yaml`) | Written, not run on this laptop | SAM CLI was not found on the laptop during this work |
| LocalStack | Configured in code/scripts, not run on this laptop | LocalStack and Docker were not found on the laptop |
| Finch | Planned/optional, not tested | Use only if it works with your Windows setup. SAM CLI normally expects Docker. |

EKS Anywhere, Firecracker, Corretto, PartyRock, Cedar, and OpenSearch are not needed for this
project. LocalStack runs only DynamoDB here to keep memory use low on an i3 / 8 GB laptop.

## Windows quick start: run the complete app locally (no Docker, no AWS)

This path works with only Python and Node.js. Data is stored in `.local/fields.json` and
`.local/workflow.json`.

Terminal 1 (backend):

```powershell
cd C:\Projects\frost-guardian
.venv\Scripts\python.exe scripts\local_api.py
```

Terminal 2 (frontend connected mode):

```powershell
cd C:\Projects\frost-guardian\frontend
# Create frontend/.env with:
# VITE_FG_DATA_MODE=api
# VITE_FG_API_BASE_URL=http://127.0.0.1:3000
npm run dev
```

Open the Vite URL. In connected mode you can register a field, see its forecast and risk, load
alerts, and mark an alert as acknowledged. `outbox` alerts are simulated local files; the UI
labels them as simulated. To trigger an alert workflow locally, run:

```powershell
.venv\Scripts\python.exe -m frost_agent.cli schedule --scenario frost --once
```

Then reload the Alerts screen.

## Optional: LocalStack DynamoDB (mocked AWS locally)

These commands are for you to run when Docker and LocalStack are installed. They are **not
installed or started automatically**. On an 8 GB laptop, run LocalStack with DynamoDB only.

1. Start LocalStack with Docker (keep this terminal open):

```powershell
docker run --rm -p 4566:4566 -e SERVICES=dynamodb -e EAGER_SERVICES=dynamodb --name frost-localstack localstack/localstack:3
```

2. Create the local tables (dummy `test` credentials, no AWS account):

```powershell
cd C:\Projects\frost-guardian
.venv\Scripts\python.exe infra\localstack_init.py
```

3. Point the local API at LocalStack and start it:

```powershell
$env:FG_DYNAMODB_ENDPOINT = "http://localhost:4566"
$env:AWS_DEFAULT_REGION = "us-east-1"
$env:AWS_ACCESS_KEY_ID = "test"
$env:AWS_SECRET_ACCESS_KEY = "test"
$env:FG_FIELDS_TABLE = "frost-guardian-fields-dev"
$env:FG_STATE_TABLE = "frost-guardian-state-dev"
.venv\Scripts\python.exe scripts\local_api.py
```

If `boto3` is missing, install the extra once: `.venv\Scripts\pip.exe install -e ".[aws]"`.

To use the local JSON store again, remove `FG_FIELDS_TABLE` and `FG_STATE_TABLE` from the
environment.

## Optional: SAM CLI local Lambda invocation

SAM CLI, Docker, and LocalStack were not available on this laptop, so these commands are
documented but have not been run here. Install Docker Desktop and AWS SAM CLI yourself first.

```powershell
cd C:\Projects\frost-guardian
sam build -t infra\template.yaml
sam local start-api -t infra\template.yaml --env-vars infra\env.local.json --port 3000
```

`infra/env.local.json` uses `host.docker.internal:4566` so containers can reach LocalStack on
Windows. Adjust it if you use another Docker setup. Do not put real AWS keys or a real Telegram
token in this file.

Invoke the EventBridge-style scheduled handler locally:

```powershell
# Demo scenario (frost night)
sam local invoke ScheduledCheckFunction -t infra\template.yaml --env-vars infra\env.local.json --event infra\events\evening.json

# Recheck scenario (borderline night)
sam local invoke ScheduledCheckFunction -t infra\template.yaml --env-vars infra\env.local.json --event infra\events\recheck.json
```

For a live weather forecast, pass an empty JSON object `{}` as the event instead of a file
with `scenario`. The template also defines an EventBridge `rate(30 minutes)` schedule for
periodic checks and escalation processing.

## What is simulated

- `FG_NOTIFY_CHANNEL=outbox` writes JSON files to `.local/outbox/` (or `/tmp/fg/outbox` in a
  Lambda). Delivery status is recorded as `queued` with `simulated=true`. Escalation in this
  mode is also simulated; no real person receives a message.
- `FG_NOTIFY_CHANNEL=telegram` uses the real Telegram API, but it has not been tested against
  the live API in this repository. Set `TELEGRAM_BOT_TOKEN` through the environment for local
  runs. For any real deployment, move that token to AWS Secrets Manager or SSM Parameter Store
  first (see `SECURITY.md`); the template does not store it in plain environment variables.
- Forecast demo scenarios (`frost`, `mild`, `borderline`) are deterministic fake data. They
  are only used when a `scenario` is explicitly requested. Connected mode never substitutes
  demo weather when the provider fails; the forecast endpoint returns 502 instead.
