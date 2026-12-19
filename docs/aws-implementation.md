# Frost Guardian AWS Implementation

Frost Guardian is designed for AWS serverless operation and is also runnable locally. The repository
contains the infrastructure and handler code, but it does not claim a live AWS deployment.

## Services

| AWS service | Implementation in Frost Guardian |
|---|---|
| AWS Lambda | Python handlers for auth, forecast, risk, fields, notifications and scheduled actions |
| Amazon API Gateway HTTP API | Public and authenticated routes described in `contracts/openapi.yaml` |
| Amazon DynamoDB | Optional pay-per-request user, field and workflow state stores |
| Amazon EventBridge | Night/scheduled check and local scheduled handler integration |
| AWS SAM | Packages and declares the serverless resources |
| AWS Strands Agents | Open-source agent framework and model-provider adapters |

## Lambda responsibilities

- **Auth:** signup/login and bearer-authorizer identity.
- **Field registry:** owner-scoped field CRUD and contact data.
- **Forecast:** Open-Meteo retrieval and normalized hourly forecast.
- **Risk engine:** deterministic frost scoring and crop/stage policy.
- **Notifier:** alert, inbox, acknowledgement, escalation and channel state.
- **Frost agent:** scheduled pipeline and AI explanation.

The handlers are independent service folders and share HTTP contracts rather than Python imports.

## Data services

The SAM template declares:

- `frost-guardian-users-${Stage}`
- `frost-guardian-fields-${Stage}`
- `frost-guardian-state-${Stage}`

Local development can instead use JSON files in `.local/`. DynamoDB adapters use
`FG_FIELDS_TABLE`, `FG_STATE_TABLE` and optional `FG_DYNAMODB_ENDPOINT`.

## Scheduling

EventBridge invokes the scheduled handler. The implementation also exposes a local scheduled
handler and CLI for one-time demo or development runs. Persistent reminders are processed with
UTC `due_at` values and independent field intervals.

The schedule is defined, but a deployed AWS schedule has not been run in this workspace.

## Strands Agents

Strands builds the agent and its tools. Supported providers are:

- Ollama for local inference.
- Gemini for an external API key.
- Amazon Bedrock for AWS-hosted inference.

The agent is allowed to explain a completed deterministic evaluation. It cannot choose risk,
create an alert or alter crop thresholds.

## Cost-conscious design

- DynamoDB pay-per-request tables avoid provisioned capacity.
- Lambda memory is set to 256 MB in the current template.
- Forecast results use a short coordinate cache.
- Alerts are deduplicated for six hours.
- Reminders stop or material-change notifications reduce duplicate work.

These settings are design choices; an AWS cost estimate is not made until actual resources,
traffic and model usage are defined.

## Verified status

Implemented or verified:

- SAM template syntax and lint.
- Lambda-compatible Python handlers.
- Local HTTP API over the handlers.
- Local JSON persistence and persistence across restarts.
- Mocked DynamoDB table behavior.
- Strands agent/tool code and provider error handling.
- Open-Meteo live fetch checks and provider failure handling.
- Scheduled, reminder and escalation logic through pytest/local runs.

Not verified as deployed:

- AWS API Gateway, Lambda, DynamoDB and EventBridge.
- Cloud DNS or HTTPS frontend hosting.
- Live Bedrock, Gemini or Ollama inference.
- Live Meta WhatsApp delivery.
- Live delivery receipts or reply webhooks.

## Deployment conditions

Before a real deployment:

1. Restrict CORS and credentials.
2. Set a strong auth secret and move secrets to AWS Secrets Manager or SSM.
3. Verify IAM permissions and DynamoDB indexes.
4. Approve crop thresholds with an agricultural expert.
5. Validate WhatsApp consent, templates and delivery receipts.
6. Enable model credentials and provider-specific quotas.
7. Run a staging flow over API Gateway and the real frontend.
8. Publish only deployment evidence obtained from that environment.
