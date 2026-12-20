# Frost Guardian Architecture

Frost Guardian is a local-first, microservice-style Python backend with a React dashboard. The
dashboard uses the local HTTP API and shared service contracts.

## Architecture diagrams

The [architecture diagrams](../.github/modernize/assessment/engines/facts/architecture-diagram.md)
show the local application architecture and how its major components relate.

## Components

| Component | Responsibility | Implementation |
|---|---|---|
| React dashboard | Field setup, forecast, risk, alerts, family, auth and settings | `frontend/src/` |
| Localization | 11 interface languages with matching translation keys | `frontend/src/i18n/` |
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

The local scheduler runs the forecast, deterministic risk evaluation and notifier workflow. An
alert is deduplicated, shown in the inbox and escalated to family only if it remains unacknowledged
after the configured wait.

## Storage and ownership

The auth authorizer adds the authenticated owner to protected operations. The frontend separates
demo state from connected state and clears field-specific weather/risk values when the selected
field changes.

Storage choices:

- **Local mode:** local JSON in `FG_LOCAL_DIR`, normally `.local/`.
- **Local integration mode:** DynamoDB Local stores fields and workflow state using `FG_FIELDS_TABLE`
  and `FG_STATE_TABLE`.
- **No valid weather:** no false-safe result is written.

## Local implementation and migration path

The project runs locally with AWS open-source Strands Agents, a local HTTP API, JSON storage or
DynamoDB Local, and a simulated notification outbox.

The independent service handlers, shared HTTP contracts and storage adapters make it straightforward
to migrate the application to AWS cloud services such as Lambda, API Gateway, DynamoDB and EventBridge.

## Security boundaries

- User content and secrets are not committed.
- API credentials and model keys stay in environment variables.
- Field, alert and notification operations are owner-scoped when auth is enabled.
- WhatsApp delivery requires consent and a country-coded recipient number.
- Provider errors are reduced to safe, readable responses; secrets are not echoed.
