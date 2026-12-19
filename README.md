# Frost Guardian

**Frost Guardian is a field-specific frost early-warning and family-escalation system for Indian farming families.**

> पाला आए उससे पहले, परिवार को खबर मिले।  
> Know the frost risk before it reaches the crop, and make sure the family knows it arrived.

Built for the **WeMakeDevs × AWS Winter Hacks** hackathon.

[Architecture](docs/architecture.md) · [Demo guide](docs/demo.md) · [AWS implementation](docs/aws-implementation.md) ·
[Impact](docs/impact.md) · [Technology](docs/technology-and-credits.md)

---

## Why this project

A cold night can damage a flowering or young crop in hours. A general weather application is
often not enough: it does not know the crop, its growth stage, the field location, or who should
be contacted when a farmer does not reply.

Frost Guardian starts with one field and one moment: **what is the risk tonight, what should the farmer
do, and did the warning reach the family?**

## Who it is for

- A farmer or field owner who needs a simple, understandable frost warning.
- A son or daughter living elsewhere who wants to confirm that the warning was received.
- Families who need both an alert and an acknowledgement trail, not just a temperature chart.

The primary interface supports Hindi and English, plus Bengali, Gujarati, Kannada, Malayalam,
Marathi, Odia, Punjabi, Tamil and Telugu. New regional translations use English fallback until
they are reviewed.

## What works today

1. **Create a field:** enter a name, crop, growth stage, coordinates or place, language and
   family contact details.
2. **Get an hourly forecast:** Open-Meteo supplies the forecast for the field coordinates.
   Demo mode provides clearly labelled sample weather.
3. **Evaluate frost risk locally:** the deterministic engine calculates a score, confidence,
   low/moderate/high/critical level, reasons and crop-specific guidance.
4. **Keep AI outside the decision:** a Strands agent explains the saved evaluation. It cannot
   change the risk level or create an alert.
5. **Create an owned, persistent alert:** repeated checks are deduplicated for six hours.
6. **Acknowledge or delete:** the web inbox shows alert and reminder history, unread state,
   acknowledgement and honest delivery state.
7. **Escalate if there is no reply:** after the configured wait period, a family escalation can
   be recorded once. WhatsApp is used only when configured, consented and properly credentialed.
8. **Schedule reminders:** a field can be checked every 1, 6, 12, 24, 48 or 168 hours.

The implementation is available locally. AWS resources, live WhatsApp delivery and live AI
credentials have not been assumed as working.

## Why Frost Guardian is different

| Capability | Frost Guardian |
|---|---|
| Weather location | One forecast per registered field |
| Risk decision | Crop and growth-stage aware deterministic rules |
| AI role | Explains a completed evaluation only |
| Missing data | `unavailable` or HTTP 422, never false-safe |
| Alert history | Persistent alert, acknowledgement and escalation state |
| Family workflow | Alert, wait, escalation and acknowledgement |
| Languages | 11 interface locales |
| Local operation | No AWS account or model account required for the demo |

## Product flow

```mermaid
flowchart LR
    Farmer["Farmer / child"] --> UI["React dashboard"]
    UI --> API["HTTP API"]
    API --> Auth["Authentication"]
    Auth --> Fields["Field registry"]
    Fields --> Forecast["Forecast service"]
    Forecast --> Weather["Open-Meteo"]
    Forecast --> Risk["Deterministic risk engine"]
    Risk --> Agent["Strands agent"]
    Agent --> Explain["Contextual explanation"]
    Risk --> Alerts["Alert + notification state"]
    Alerts --> Inbox["Web inbox"]
    Alerts --> Delivery["WhatsApp / simulated outbox"]
    Delivery --> Family["Family escalation"]
```

The **risk engine decides**. The **Strands agent explains**. The **notifier records and delivers**.

## Screens

The frontend includes a landing page, overview, field list, field detail, weather view, alert
history, family contact page, authentication and settings.

<!-- Add judged screenshots only after recording the final UI. -->

- **Landing:** plain-language problem, current status and primary action.
- **Field detail:** weather, crop threshold, risk, reasons, recommendations and AI explanation.
- **Alerts:** in-app history, delivery state and acknowledgement.
- **Family:** parent, child and consent details for the registered field.

## AWS implementation

| AWS or open-source tool | Actual role |
|---|---|
| AWS Lambda | A handler for auth, forecast, risk, fields, notifications and scheduling |
| Amazon API Gateway HTTP API | Routes `/auth`, `/fields`, `/forecast`, `/risk`, `/alerts` and `/notifications` |
| Amazon DynamoDB | Optional field and workflow persistence |
| Amazon EventBridge | Optional scheduled and reminder triggers |
| AWS SAM | Infrastructure definition and resource packaging |
| AWS Strands Agents | Agent loop and model-provider integration |
| LocalStack / DynamoDB Local | Local persistence verification target |

The repository includes a deployable SAM design, but no AWS account or live resources have been
deployed in this workspace. Lambda handlers run through `scripts/local_api.py`; the Strands path,
DynamoDB adapters and scheduled workflow have local/test evidence. See
[AWS implementation](docs/aws-implementation.md).

## Technology

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, React Router, Vitest.
- **Backend:** Python 3.12, standard-library HTTP and JSON storage, Lambda-compatible handlers.
- **Weather:** Open-Meteo, with demo forecast scenarios.
- **AI:** AWS open-source Strands Agents; Ollama, Gemini or Amazon Bedrock provider adapters.
- **Messaging:** in-app inbox, official Meta WhatsApp Cloud API, local simulated outbox.
- **Infrastructure:** AWS SAM, API Gateway HTTP API, DynamoDB, EventBridge.
- **Testing:** pytest, ruff, cfn-lint, Vitest, ESLint and TypeScript.

## Run the application

### Windows PowerShell

Backend:

```powershell
cd C:\Projects\frost-guardian
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e ".[dev]"
python scripts\local_api.py
```

Frontend in a second terminal:

```powershell
cd C:\Projects\frost-guardian\frontend
npm install
# Create frontend\.env:
# VITE_FG_DATA_MODE=api
# VITE_FG_API_BASE_URL=http://127.0.0.1:3000
npm run dev
```

To open the explicitly labelled demo with no backend:

```powershell
cd C:\Projects\frost-guardian\frontend
npm install
npm run dev
```

The default frontend demo is independent of AWS and AI credentials.

## Run tests

```powershell
python -m pytest
ruff check . && ruff format --check .
cfn-lint infra/template.yaml

cd frontend
npm run lint
npm run typecheck
npm test
npm run build
```

## Safety and limits

- Crop thresholds are **provisional** and are not expert-validated.
- Frost Guardian provides advisory warnings, not crop-loss predictions or guarantees.
- A missing forecast or evaluation is shown as unavailable, never safe.
- WhatsApp `sent` means provider acceptance; it does not prove physical delivery.
- Live Web, AWS, WhatsApp and AI provider validation still require credentials and deployment.

See [crop rule sources](docs/crop-rules-sources.md) and [demo evidence](docs/hackathon-demo.md).

## Repository structure

```text
services/          independent service modules and Lambda handlers
frontend/          React farmer and family dashboard
infra/             AWS SAM template and local AWS setup
contracts/         OpenAPI HTTP contract
docs/              architecture, demo, impact and AWS evidence
scripts/           local HTTP API and setup tools
events/            scheduled-event examples
```

## Development credits

The implementation uses AI-assisted development tools, including GitHub Copilot, ChatGPT, Claude,
Codebuff and Antigravity. These tools assisted development; Frost Guardian's product behavior is
implemented and reviewed in the repository. The runtime product separately uses Strands Agents
and a configured Ollama, Gemini or Bedrock model.

## License

MIT — see [LICENSE](LICENSE).
