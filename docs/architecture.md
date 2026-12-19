# Architecture

## The idea in one picture

```mermaid
flowchart LR
    subgraph Trigger
      S[Scheduler<br/>evening + late recheck<br/>EventBridge / local scheduled handler]
    end
    subgraph Agent["frost_agent (Strands Agents)"]
      A[Agent loop and tools<br/>check - alert - wait - escalate]
      E[POST /explain<br/>AI explanation only]
    end
    subgraph Services["Service handlers (Lambda + API Gateway / local API)"]
      F[forecast]
      R[risk_engine]
      G[field_registry]
      N[notifier]
    end
    S --> A
    A -->|GET /forecast| F
    A -->|POST /risk/evaluate| R
    A -->|/fields| G
    A -->|POST /alerts, /ack, /escalate| N
    F --> OM[(Open-Meteo API)]
    G --> D[(Local JSON / DynamoDB)]
    N --> ST[(Workflow state: alerts, ack, escalation, risk evaluation)]
    N --> IN[In-app alert history]
    N --> WA([WhatsApp via Meta Cloud API<br/>only when configured + consented])
    N --> C([Family escalation])
    E --> R
    UI[React dashboard] -->|/fields, /forecast, /risk/evaluate, /alerts, /explain| Services
```

## Data flow (one night)

1. EventBridge (or local scheduler / `POST /scheduled/run`) starts the check.
2. For every registered field, `frost_agent` asks `forecast` for that field's coordinates.
3. `forecast` calls Open-Meteo, normalises hourly data, adds `fetched_at` and
   `forecast_period`, and caches the result briefly (10 minutes per coordinate).
4. `risk_engine` compares the forecast with the crop/stage rule and returns score, confidence,
   four-level risk, reasons, recommendations and data-quality notes. Missing temperature data
   raises `InsufficientData` (HTTP 422), never "safe".
5. When the decision is `alert`, `notifier` creates an owner-scoped alert and attempts delivery
   once. Repeated checks for the same owner and field are suppressed for six hours; ongoing risk
   can alert again in a later window. Delivery states are honest: `queued`+`simulated=true`
   for outbox, `sent` when WhatsApp accepts a message with an id, `delivered` only when a
   provider confirms delivery directly.
6. The farmer acknowledges in the app (or through a future inbound webhook). An acknowledgement
   cancels pending escalation.
7. After the wait period, the scheduled handler escalates unacknowledged, delivered alerts to
   the family contact once. Escalation claim is atomic and idempotent.
8. `POST /explain` lets the Strands agent explain the saved evaluation. The risk level and
   alert decisions never come from the model.

## Service boundaries

| Service | Owns | Does not know about |
|---|---|---|
| `forecast` | Fetching and normalising weather | crops, people, messages |
| `risk_engine` | Frost scoring, crop rules, recommendations, alert policy | forecast origin, who is notified |
| `field_registry` | Fields, contacts, consent | weather, risk |
| `notifier` | Message wording, delivery channels, alert/ack/escalation and risk-evaluation state | how risk is calculated |
| `frost_agent` | Step sequence, AI tools, explanations | internals of other services |

Services communicate only through `contracts/openapi.yaml`. `frost_agent/clients.py` is the
single place that calls other services.

## Two data modes in the frontend

| | Demo mode (`VITE_FG_DATA_MODE=demo`, default) | Connected mode (`api`) |
|---|---|---|
| Data | Deterministic sample weather and crops in the browser | Real backend handlers |
| Fields | Stored in browser localStorage | Backend field registry (JSON or DynamoDB) |
| Alerts | Generated from sample weather; ack/escalation simulated and labelled | Real persisted alerts |
| AI explanation | Labelled simulated text | Strands agent via `POST /explain` |
| Network | No backend calls | Calls `VITE_FG_API_BASE_URL`; errors shown, never demo fallback |

## Backend run modes

| | Local mode (`FG_MODE=local`) | Cloud mode (`FG_MODE=cloud`) |
|---|---|---|
| Service calls | In-process Python | HTTP to `FG_API_BASE_URL` |
| Storage | Local JSON in `.local/` | DynamoDB if tables are set, else local JSON |
| Notification | `outbox` (simulated) / `whatsapp` / legacy `telegram` | Same channels |

## Design decisions

- **Deterministic engine, AI explains only.** AI cannot set risk level, create alerts or skip
  safety rules.
- **No false-safe state.** A failed forecast, failed evaluation or missing field data shows
  "status unavailable", never a green safe banner.
- **Duplicate-safe alerts and escalation.** Alert id is derived from field + cycle key.
  Escalation uses an atomic claim in the state store.
- **Official WhatsApp channel with consent.** WhatsApp requires explicit field consent and
  backend credentials. Outbox remains simulated and clearly labelled.
- **Separate field data per field.** The selected field's weather, risk and AI explanation are
  cleared on switch, so stale values from another field cannot appear.
- **Self-contained services.** Each folder can deploy on its own; small duplication is accepted
  to keep service boundaries clean.

## Local-first implementation notes

- `scripts/local_api.py` runs the same Lambda handlers behind a stdlib HTTP server.
- `FG_DYNAMODB_ENDPOINT` points both DynamoDB adapters at LocalStack; adapters are covered by
  mocked-table tests. LocalStack/SAM were not run on the development laptop.
- Alert workflow state is persisted in `notifier/store.py` (local JSON or DynamoDB).
- The Strands agent tools (`frost_agent/tools.py`) still use their legacy direct-send path and
  per-process wait timer; the scheduler/API/pipeline workflow uses the persistent store.

## What is not built yet

Inbound WhatsApp webhooks (delivery receipts and replies), Telegram receive/webhook, voice
(TTS/STT), live browser testing of connected mode, deployed AWS resources, and expert-verified
crop thresholds.
