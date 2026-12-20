# Frost Guardian Local AWS Tooling

Frost Guardian is designed to run locally with AWS open-source tools. Strands Agents runs in the
local app, Lambda-compatible handlers run through the local HTTP API, and DynamoDB Local supports
the persistence workflow.

## Local runtime

| Tool | Use |
|---|---|
| AWS Strands Agents | Local agent loop and model-provider integration |
| Local HTTP API | Runs the service handlers on the developer machine |
| DynamoDB Local | Local persistence |
| JSON stores and simulated outbox | Local app state and notification flow |

## Service responsibilities

- **Auth:** signup/login and bearer-authorizer identity.
- **Field registry:** owner-scoped field CRUD and contact data.
- **Forecast:** Open-Meteo retrieval and normalized hourly forecast.
- **Risk engine:** deterministic frost scoring and crop/stage policy.
- **Notifier:** alert, inbox, acknowledgement, escalation and channel state.
- **Frost agent:** scheduled pipeline and AI explanation.

The handlers are independent service folders and share HTTP contracts rather than Python imports.

## Local data

The app uses JSON files in `.local/` by default. DynamoDB Local uses `FG_FIELDS_TABLE`,
`FG_STATE_TABLE` and `FG_DYNAMODB_ENDPOINT` for local persistence.

## Scheduling

The local scheduler and CLI run the scheduled handler for checks, reminders and escalations.
Persistent reminders use UTC `due_at` values and independent field intervals.

## Strands Agents

Strands builds the agent and its tools. Supported providers are:

- Ollama for local inference.
- Gemini for an external API key.

The agent is allowed to explain a completed deterministic evaluation. It cannot choose risk,
create an alert or alter crop thresholds.

The local demo records notifications in its simulated outbox; WhatsApp is an optional integration.
The modular service handlers and storage adapters make migration to AWS cloud services
straightforward.
