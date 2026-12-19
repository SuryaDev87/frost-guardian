# Frost Guardian

> Your father farms mustard 600 km away. Tonight a frost could destroy months of his work.
> **Frost Guardian watches the sky for him**, warns him in Hindi with crop-specific advice,
> tracks his acknowledgement, and tells you if he does not answer.

Built for the **WeMakeDevs x AWS Winter Hackathon**. Open source, MIT licensed.

## Problem and target users

Frost damages flowering and young crops in a single cold night. Farmers in India often get
generic warnings that do not match their crop, growth stage or exact field. Their children,
who live in cities, want to know that the warning arrived and that someone acted on it.

Frost Guardian is for farming families: the child registers the parent's field, the parent
receives the warning, and the family gets an escalation if there is no reply.

## What it does

1. A farmer or child creates an account (email, mobile, or name) and registers **any number
   of real fields**: name, crop, growth stage, coordinates or searched place, and family contacts.
2. For each field, the backend fetches the **real Open-Meteo hourly forecast** for that
   field's coordinates and evaluates frost risk with the **deterministic risk engine**.
3. The risk engine returns a score, confidence, four-level risk
   (low / moderate / high / critical), reasons and **crop- and stage-specific guidance**.
   Missing weather data returns "insufficient data", never "safe".
4. When risk is high or critical, an alert is saved and shown in the inbox. Repeated checks are
   deduplicated for six hours, then an ongoing dangerous field can alert again.
5. The alert appears in your **in-app web dashboard inbox** (`in_app` default) with a red unread
   notifier badge. Users can acknowledge or delete older alerts/notifications directly from the
   **Alerts** page. Delivery status is shown honestly: `in_app` is stored in your inbox, local
   outbox is simulated, WhatsApp is `sent` when Meta accepts the message, and `delivered` is never
   claimed without a delivery receipt.
6. If the backend WhatsApp service is configured and the field has WhatsApp consent, the
   alert goes to the farmer on **WhatsApp** (official Meta WhatsApp Business Cloud API).
7. If the farmer does not acknowledge within the wait period (default 45 minutes), the
   **family contact is escalated**. Escalation is idempotent and recorded in persistent history.
8. A **Strands agent** (Google Gemini, Ollama or Amazon Bedrock) explains the deterministic
   result in the selected language, rendered as formatted guidance with **Listen / Pause / Resume /
   Restart** voice playback and live word highlighting. The agent never decides risk or sends
   alerts on its own.
9. **Demo mode** lets a judge run the complete flow with labelled sample data and simulated
   acknowledgement/escalation. **Connected mode** uses the real backend and never falls back
   to demo data.

## Try it in 2 minutes (no AWS account, no AI model needed)

```bash
git clone https://github.com/SuryaDev87/frost-guardian.git
cd frost-guardian
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
python -m pytest                   # all backend tests should pass
python -m frost_agent.cli demo     # simulated frost night; messages land in .local/outbox/
```

Full local app (backend + dashboard):

```bash
# Terminal 1: local API using the same Lambda handlers
python scripts/local_api.py

# Terminal 2: frontend connected mode
cd frontend
cp .env.example .env   # then set VITE_FG_DATA_MODE=api and VITE_FG_API_BASE_URL=http://127.0.0.1:3000
npm install
npm run dev
```

Demo mode is the default when no API is set: `npm run dev` without `.env` runs the
clearly labelled demo dashboard. See [docs/setup.md](docs/setup.md) and
[docs/hackathon-demo.md](docs/hackathon-demo.md).

## Windows PowerShell: run and test locally

### 1. Start the backend and frontend

Terminal 1 (backend, local JSON storage in `.local/`):

```powershell
cd C:\Projects\frost-guardian
.\.venv\Scripts\python.exe scripts\local_api.py
```

The API listens on `http://127.0.0.1:3000`. Set `FG_LOCAL_API_PORT` to use another port.
The local API and CLI read backend settings from the repo-root `.env` file if it exists.
Environment variables already set in PowerShell take priority.

Terminal 2 (frontend, connected mode): create `frontend/.env` with:

```dotenv
VITE_FG_DATA_MODE=api
VITE_FG_API_BASE_URL=http://127.0.0.1:3000
```

Then run:

```powershell
cd C:\Projects\frost-guardian\frontend
npm install
npm run dev
```

Without `frontend/.env`, the app opens in clearly labelled demo mode.

### 2. Test AI explanation

In `.env` (or PowerShell `$env:`) set:

```powershell
pip install -e ".[gemini]"
$env:FG_MODEL_PROVIDER = "gemini"
$env:GEMINI_API_KEY = "<your Google AI Studio key>"
```

Restart the local API, open a field, and press **Explain with AI**. The endpoint is
`POST /explain` with `{"field_id":"<id>","language":"en"}`. If the key is missing or quota
is exhausted, the API returns a readable `503` error and the deterministic risk remains visible.
The default provider `ollama` needs `pip install -e ".[ollama]"` and a running Ollama model;
without that, the API now tells you exactly which extra is missing instead of a bare
`ModuleNotFoundError`.

### 3. Create a reminder and trigger it immediately

1. Open a field in the frontend and choose **Remind me**.
2. Select one of: 1 hour, 6 hours, 12 hours, 24 hours, 48 hours, 1 week.
3. The field page shows the next scheduled check in your local time. The backend stores UTC.
4. To test without waiting, use **Settings -> Notification testing -> Run due reminders now (dev)**,
   or call the dev endpoint:

```powershell
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:3000/scheduled/reminders `
  -ContentType "application/json" -Body '{"force":true}'
```

Or use the CLI (add `--scenario frost` for offline demo weather):

```powershell
.\.venv\Scripts\python.exe -m frost_agent.cli reminders --force --scenario frost
```

`force=true` / `--force` is for local development only and runs active reminders before their
normal due time. Without `force`, the endpoint and CLI process only reminders whose `due_at` is
at or before the current UTC time. The normal EventBridge/scheduled handler calls the same
reminder step for due reminders only. These test triggers return `403` when dev endpoints are
disabled (`FG_ENABLE_DEV_ENDPOINTS=false`, or a production-like environment with
`FG_STATE_TABLE` set).

### 4. Inspect notifications, test alerts, and manage history

- Open **Alerts** or a field's detail page to view frost alerts, reminders, and escalations,
  acknowledge items without page reloads, or delete older items/clear acknowledged history.
- Use **Settings -> Notification testing** to send a test notification (`POST /notifications/test`),
  trigger a dev frost alert (`POST /alerts/test`), schedule a reminder with an optional note
  (`POST /reminders`), or run due reminders (`POST /scheduled/reminders` with `force=true`).
- `GET /notifications` returns in-app notifications and frost alerts with type, field, timestamp,
  acknowledgement status, unread count and honest delivery state.
- `POST /notifications/{id}/ack` acknowledges an alert (`al_...`) or stored notification (`nt_...`),
  and `DELETE /alerts/{id}` / `DELETE /notifications/{id}` remove items from history.

### 5. What works locally vs what needs AWS or credentials

| Feature | Works locally now | Needs deployment or credentials |
|---|---|---|
| Fields, forecast, deterministic risk, alerts, escalation, acknowledgements | Yes with local JSON or mocked DynamoDB | Real AWS DynamoDB needs a table + `FG_STATE_TABLE` or deployment |
| Field reminders and due processing | Yes (`scripts/local_api.py`, CLI, scheduled handler) | EventBridge automatic trigger needs AWS SAM deployment; template is configured but not deployed here |
| In-app notifications, history, unread count, ack | Yes | No external service needed |
| AI explanation | Yes with mocked tests; real Gemini needs `GEMINI_API_KEY`; real Ollama needs local Ollama | Gemini key or Ollama model; `/explain` is not routed in `infra/template.yaml` |
| Local outbox delivery | Yes, simulated only | Not real delivery |
| WhatsApp delivery | Code + mocked tests only | Official Meta WhatsApp credentials and field consent; live delivery not verified |
| Family escalation | Local outbox simulated; WhatsApp needs credentials | Real WhatsApp escalation not verified |

## Supported crops (provisional thresholds)

Mustard, potato, wheat, tomato, peas, chickpea (gram), barley, lentil and onion.
Each crop has growth stages, a damage threshold, English and Hindi guidance, and a
`provisional: true` flag. **No threshold is verified by an agricultural expert yet.** See
[docs/crop-rules-sources.md](docs/crop-rules-sources.md). Do not present these thresholds as
scientifically established.

## How it is built

One folder per service under `services/`, each with its own README, logic, Lambda handler and
tests. Services talk only through the HTTP contracts in
[contracts/openapi.yaml](contracts/openapi.yaml); `frost_agent/clients.py` is the single client.

| Service | Job | Status |
|---|---|---|
| [`auth`](services/auth) | User signup/login (email/mobile/name), profile/avatar, account deletion, `BearerAuthorizer` | Working locally; DynamoDB store mock-tested |
| [`forecast`](services/forecast) | Hourly Open-Meteo forecast with short cache, source and fetch timestamp | Working; live network calls tested manually, failure paths tested with mocks |
| [`risk_engine`](services/risk_engine) | Deterministic risk score, confidence, 4-level risk, crop guidance | Working; thresholds provisional |
| [`field_registry`](services/field_registry) | Fields, crops, contacts, WhatsApp consent, updates, deletes | Working; DynamoDB adapter mock-tested |
| [`notifier`](services/notifier) | Hindi alert, in-app alert history, WhatsApp channel, ack, escalation | Local/outbox and mocked WhatsApp tests pass; live WhatsApp needs official credentials |
| [`frost_agent`](services/frost_agent) | Nightly check, scheduler, scheduled handler, Strands agent, AI explain | Working; live Gemini manual test recorded, automated tests use mocks |
| [`frontend`](frontend) | React dashboard for farmers and family | Built and tested; connected mode verified with mocked fetch and local handlers |
| [`voice_gateway`](services/voice_gateway) | Hindi voice (planned) | Not built |

Architecture and data flow: [docs/architecture.md](docs/architecture.md).

## Where AWS fits (honest status)

| AWS/open-source tool | Role | Verified status |
|---|---|---|
| **AWS Strands Agents** (open source) | Agent loop, tools, AI explanation | Real execution path through `frost_agent` CLI and `POST /explain`; live Gemini test ran on 2026-12-17 |
| **Amazon DynamoDB design** | Fields table + single-table workflow state | Adapters covered by mocked-table tests; LocalStack not installed on dev laptop |
| **AWS Lambda handlers** | Each service has `handler.lambda_handler` | Run locally through `scripts/local_api.py`; not deployed |
| **AWS SAM** (`infra/template.yaml`) | HTTP API, functions, tables, EventBridge schedule | `cfn-lint` passes; SAM CLI/Docker not installed, so not built or deployed |
| **API Gateway HTTP API** | Routes in template | Defined; not deployed |
| **EventBridge Scheduler** | Scheduled frost check event | Template schedule defined; local scheduled handler tested |
| **LocalStack** | Local DynamoDB | Scripts provided; not run on dev laptop |

No AWS resource has been deployed and no billing was enabled.

## Environment variables

Copy [.env.example](.env.example). Key variables (details in [docs/setup.md](docs/setup.md)):

- `FG_MODE` (`local`/`cloud`), `FG_API_BASE_URL`, `FG_LOCAL_DIR`
- `FG_NOTIFY_CHANNEL` (`outbox`/`whatsapp`/`telegram` legacy)
- `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, optional `WHATSAPP_TEMPLATE_NAME`,
  `WHATSAPP_TEMPLATE_LANG` — backend only, never in frontend code
- `FG_MODEL_PROVIDER` (`ollama`/`gemini`/`bedrock`), `FG_MODEL_ID`, `GEMINI_API_KEY`
- `FG_FIELDS_TABLE`, `FG_STATE_TABLE`, `FG_DYNAMODB_ENDPOINT` (DynamoDB/LocalStack only)
- Frontend: `VITE_FG_DATA_MODE`, `VITE_FG_API_BASE_URL`, `VITE_FG_DEMO_SCENARIO`

## Notifications and escalation

Workflow: risk evaluation → owner-scoped alert creation (six-hour repeat deduplication) →
in-app notification →
WhatsApp when configured and consented → acknowledgement tracking → family escalation after
the wait period.

- **In-app alerts** are stored in `services/notifier/store.py` (local JSON or DynamoDB).
- **WhatsApp** is implemented in `notifier/core.py` using the Meta Cloud API. It needs
  `WHATSAPP_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID`, a phone number with country code, and
  `whatsapp_consent=true` on the field. Optional approved template support is included.
  **Live delivery has not been verified** because no official credentials were available.
  Meta WhatsApp Business API is not free in general; check Meta pricing before subscribing.
  Do not activate billing without approval.
- **Telegram** remains as an optional legacy development adapter. It is not the intended
  farmer-facing channel.
- **Family escalation** is idempotent, requires successful delivery, no acknowledgement and
  an expired wait period. In demo mode escalation is simulated and labelled.

## AI (Strands + Gemini)

- The deterministic risk engine is the authority for risk level and alerts.
- `POST /explain` (local API) asks the Strands agent to explain the saved evaluation.
  The UI labels AI explanations clearly and keeps the deterministic result when AI fails.
  The full traceback is logged server-side; the API returns a short, secret-safe error.
- Root cause of the earlier `ModuleNotFoundError`: `FG_MODEL_PROVIDER` defaulted to `ollama`, but
  the optional `ollama` Python package was not installed (`strands.models.ollama` imports it).
  The repo-root `.env` was also not loaded by the local API/CLI. Both are fixed: `.env` loads
  automatically, missing provider extras explain the install command, and missing
  `GEMINI_API_KEY` returns a clear `503` message.
- **Gemini** setup: `pip install -e ".[gemini]"`, set `FG_MODEL_PROVIDER=gemini`,
  `GEMINI_API_KEY`, optional `FG_MODEL_ID` (default `gemini-3.5-flash-lite`).
  Check Google's free-tier and billing terms. The automated tests use mocks; a real-provider test
  runs only when `GEMINI_API_KEY` is present.

## Demo, testing and docs

- **Hackathon demo guide, verification table and 3-minute script:** [docs/hackathon-demo.md](docs/hackathon-demo.md)
- **Setup, backend, frontend, Gemini, WhatsApp:** [docs/setup.md](docs/setup.md)
- **Local AWS/SAM/LocalStack notes:** [infra/README.md](infra/README.md)
- **Progress and changelog:** [PROGRESS.md](PROGRESS.md)
- **Task checklist:** [Task.md](Task.md)

```bash
python -m pytest                       # backend tests
ruff check . && ruff format --check .  # Python lint/format
cfn-lint infra/template.yaml           # SAM template validation
cd frontend && npm run lint && npm run typecheck && npm test && npm run build
```

## Known limitations

- Reminder schedules are stored and processed by the local scheduler/CLI/dev endpoint. The
  EventBridge schedule in `infra/template.yaml` includes the same reminder step, but the stack is
  not deployed here, so automatic cloud execution is unverified.
- In-app notifications are confirmed only as stored in the app inbox. WhatsApp `sent` is provider
  acceptance, not read/delivery confirmation.
- Crop thresholds are provisional and not verified by an agriculture expert.
- Live WhatsApp delivery is unverified (no official credentials). No inbound WhatsApp webhook
  for replies is built; acknowledgements are recorded through the app/API.
- SAM, LocalStack, API Gateway, Lambda and EventBridge deployment is not verified: tools were
  not installed; handlers run locally.
- `/explain` is available in the local API only; it is not routed in the SAM template because
  Strands is not bundled there yet.
- Frontend connected mode was tested with mocked fetch and local handlers, not in a live
  browser against a deployed API.
- Non-English/non-Hindi regional UI strings (Telugu, Tamil, Kannada, Malayalam, Bengali, Marathi,
  Gujarati, Odia, Punjabi) are translated in the frontend dictionaries, but have not yet been
  reviewed by native-speaker agriculture experts.
- Voice gateway and hosting are not built.

## Contributing and safety

Start with [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md).
Frost Guardian gives **advisory early warnings** from public forecasts. It cannot guarantee
frost, and the farmer decides. Advice is general guidance, not expert agricultural advice.
See [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
