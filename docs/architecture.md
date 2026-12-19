# Frost Guardian Architecture

Frost Guardian is a microservice-style Python backend with a React dashboard. It has two modes:
a local demo that requires no credentials, and a connected service mode backed by the same
handlers and contracts.

## System view

```mermaid
flowchart TB
    subgraph Experience
        F["Farmer / family"]
        UI["React dashboard"]
    end

    subgraph LocalOrCloud["Local API or AWS HTTP API"]
        Auth["Auth + Bearer authorizer"]
        Fields["Field registry"]
        Forecast["Forecast service"]
        Risk["Deterministic risk engine"]
        Alerts["Notifier"]
        Agent["Strands agent"]
    end

    subgraph External
        OM["Open-Meteo"]
        AI["Ollama / Gemini / Bedrock"]
        WA["Meta WhatsApp Cloud API"]
    end

    subgraph State
        DB["DynamoDB or local JSON"]
    end

    F --> UI
    UI -->|"HTTP contracts"| Auth
    Auth --> Fields
    Fields --> Forecast
    Forecast --> OM
    Forecast --> Risk
    Risk -->|"saved evaluation"| Alerts
    Risk -->|"saved evaluation"| Agent
    Agent --> AI
    Agent -->|"AI explanation"| UI
    Alerts --> Inbox["Authenticated web inbox"]
    Alerts --> WA
    Fields --> DB
    Alerts --> DB
    Auth --> DB
```

## Components

| Component | Responsibility | Implementation |
|---|---|---|
| React dashboard | Field setup, forecast, risk, alerts, family, auth and settings | `frontend/src/` |
| Authentication | Signup, login, profile, account deletion and ownership | `services/auth/` |
| Field registry | Field, crop, stage, location and consent data | `services/field_registry/` |
| Forecast | Hourly weather, normalisation, cache and demo scenarios | `services/forecast/` |
| Risk engine | Score, confidence, risk level, reasons and recommendations | `services/risk_engine/` |
| Notifier | Alert state, inbox, acknowledgements, reminders and delivery | `services/notifier/` |
| Frost agent | Scheduled frost checks and Strands AI explanation tools | `services/frost_agent/` |
| Storage | Local JSON or DynamoDB-compatible adapters | `store.py` modules |

## Request flow

1. The dashboard authenticates or uses demo mode.
2. A field is registered with its crop, stage and coordinates.
3. The forecast service requests Open-Meteo or returns an explicitly selected demo scenario.
4. The risk engine receives the normalized forecast and applies the crop/stage rule.
5. The result contains a score, risk level, worst hour, confidence and data quality.
6. A high-confidence alert decision creates a deduplicated alert owned by the authenticated user.
7. The notification service records an in-app event and, if configured, attempts the approved
   delivery channel.
8. Acknowledgement stops escalation. An unacknowledged, successfully delivered alert can escalate
   once after the configured wait period.
9. A Strands request receives the saved deterministic evaluation and returns an explanation only.

## Deterministic safety boundary

The AI model never decides whether frost is present, whether to alert or which crop threshold to
use. Missing temperature data raises `InsufficientData`; callers show unavailable rather than safe.
All crop thresholds are marked provisional until expert validation.

## Scheduled and reminder flow

```mermaid
sequenceDiagram
    participant S as EventBridge / local scheduler
    participant A as Frost agent
    participant F as Forecast
    participant R as Risk engine
    participant N as Notifier
    participant U as User / family

    S->>A: Run scheduled check
    A->>F: Get field forecast
    F-->>A: Normalized hours
    A->>R: Evaluate crop and stage
    R-->>A: Risk plus decision
    alt Decision is alert
        A->>N: Create deduplicated alert
        N-->>U: In-app / WhatsApp
        U->>N: Acknowledge
    else No acknowledgement before wait
        N-->>U: Escalate to family
    end
```

## Storage and ownership

The field table and state table use separate AWS resources in the SAM design. The auth authorizer
adds the authenticated owner to protected operations. The frontend also separates demo state from
connected state and clears field-specific weather/risk values when the selected field changes.

Storage choices:

- **Local mode:** local JSON in `FG_LOCAL_DIR`, normally `.local/`.
- **DynamoDB mode:** fields and state stores use `FG_FIELDS_TABLE` and `FG_STATE_TABLE`.
- **No valid weather:** no false-safe result is written.

## AWS deployment design

The SAM template defines:

- HTTP API Gateway routes.
- One Lambda function and DynamoDB table for authentication.
- Field, forecast, risk, notifier and scheduling functions.
- DynamoDB pay-per-request tables for fields and workflow state.
- An EventBridge schedule for periodic checks.

The template is validated with `sam validate` and `cfn-lint` in prior development checks. The
development environment did not have Docker/AWS deployment access, so Lambda containers and the
cloud stack were not built or run as deployed AWS resources.

## Verification status

Verified by current or recorded repository evidence:

- Backend pytest suite, local API smoke tests and ruff.
- Frontend Vitest, lint, typecheck and production build.
- SAM template syntax and CloudFormation lint.
- Open-Meteo live fetch checks and mocked provider failures.
- Mocked DynamoDB adapters and local JSON persistence.

Not verified as deployed or live:

- AWS Lambda/API Gateway/DynamoDB/EventBridge.
- Live Gemini, Ollama, Bedrock or WhatsApp delivery.
- Native-speaker agricultural review.

## Security boundaries

- User content and secrets are not committed.
- API credentials and model keys stay in environment variables.
- Field, alert and notification operations are owner-scoped when auth is enabled.
- WhatsApp delivery requires consent and a country-coded recipient number.
- Provider errors are reduced to safe, readable responses; secrets are not echoed.
