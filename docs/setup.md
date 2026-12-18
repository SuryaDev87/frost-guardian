# Setup

Everything below works on Windows, macOS and Linux. The **core demo needs only Git and Python**.

## 1. What to install

| Tool | Needed for | Required? |
|---|---|---|
| [Git](https://git-scm.com) | Version control | Yes |
| [Python 3.12+](https://www.python.org/downloads/) | All services and tests | Yes |
| [VS Code](https://code.visualstudio.com) | Editing (extensions: Python, Ruff, YAML) | Recommended |
| [GitHub CLI](https://cli.github.com) | Creating/pushing the repo from the terminal | Recommended |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) | LocalStack and `sam local` containers | Optional (not needed for local JSON mode) |
| [AWS SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html) | Build and run the Lambda handlers locally | Optional (not needed for local JSON mode) |
| [LocalStack](https://docs.localstack.cloud/) | Local DynamoDB emulation | Optional |
| [Ollama](https://ollama.com) | Run the Strands agent with a free local model | For the AI agent |
| [Node.js 20+](https://nodejs.org) | The frontend dashboard | Yes for the dashboard |
| [ffmpeg](https://ffmpeg.org) | Voice processing (planned) | Later |

### Windows (PowerShell, using winget)

```powershell
winget install Git.Git
winget install Python.Python.3.12
winget install Microsoft.VisualStudioCode
winget install GitHub.cli
winget install Docker.DockerDesktop
winget install Amazon.SAM-CLI
winget install Ollama.Ollama
```

### macOS (Homebrew)

```bash
brew install git python@3.12 gh node ffmpeg
brew install --cask visual-studio-code docker
brew install aws-sam-cli
brew install ollama
```

### Ubuntu / Debian

```bash
sudo apt update && sudo apt install -y git python3.12 python3.12-venv
# Docker, SAM CLI and Ollama: follow the links in the table above
```

Check your versions (open a **new** terminal first):

```bash
git --version
python --version        # 3.12 or newer
sam --version           # only if you installed it
docker --version        # only if you installed it
```

## 2. Get the code and install

```bash
git clone https://github.com/SuryaDev87/frost-guardian.git
cd frost-guardian
python -m venv .venv

# activate the virtual environment
source .venv/bin/activate        # macOS / Linux
.venv\Scripts\activate           # Windows PowerShell (if blocked, see Troubleshooting)

pip install -e ".[dev]"
```

## 3. Check it works

```bash
python -m pytest                          # all tests pass
python -m frost_agent.cli demo            # simulated frost night
python -m frost_agent.cli demo --reply    # parent replies: no escalation
python -m frost_agent.cli demo --scenario mild   # no frost: nothing is sent
```

Messages appear in `.local/outbox/` as JSON files (this folder is git-ignored).

## 4. Optional: run the AI agent with a local model

```bash
pip install -e ".[agent,ollama]"
ollama pull llama3.1
python -m frost_agent.cli demo                       # note the field id it prints
python -m frost_agent.cli agent <field_id> --scenario frost
```

Small local models can be weak at tool-calling and Hindi. Test before relying on one. To use
Amazon Bedrock instead: set `FG_MODEL_PROVIDER=bedrock`, `FG_MODEL_ID=<a model you have access to>`
and configure AWS credentials.

### Google Gemini instead of Ollama

Gemini is a cloud API. It does not need Ollama or a local model.

```powershell
pip install -e ".[gemini]"
$env:GEMINI_API_KEY = "<your key from Google AI Studio>"
$env:FG_MODEL_PROVIDER = "gemini"
# Optional. The default is gemini-2.5-flash.
$env:FG_MODEL_ID = "gemini-2.5-flash"
# Manual test used: $env:FG_MODEL_ID = "gemini-3.5-flash-lite"
python -m frost_agent.cli agent <field_id> --scenario frost
```

`GEMINI_API_KEY` is read only from the environment. Never put a real key in a file that is
committed. Usage is subject to Google's free-tier limits and billing policies. API usage is
not guaranteed to be free.

AI explanations in the UI: the connected-mode field detail page has an **Explain with AI**
button. It calls `POST /explain` on `scripts/local_api.py`, which asks the Strands agent to
explain the saved deterministic evaluation. If the model is missing, quota is exhausted or
the call fails, the endpoint returns 503 and the UI shows a clear error while the
deterministic risk result stays visible. `/explain` is not routed in `infra/template.yaml`
yet because the Strands package is not bundled in the SAM template.

Tested: a manual integration test succeeded on 2026-12-17 with `FG_MODEL_PROVIDER=gemini`,
`FG_MODEL_ID=gemini-3.5-flash-lite`, field `8ef1a744`, and `--scenario frost`. All four tools
were invoked. The automated tests use a mocked Gemini model and make no real API calls.

## 5. Optional: WhatsApp messages (official Meta Cloud API)

WhatsApp is the intended farmer-facing channel. Telegram below is only a legacy
development adapter.

1. Create a Meta developer app with the WhatsApp product and a WhatsApp Business phone
   number. This is an external account step and may involve Meta pricing after the free
   test allowance. Do not enable billing without approval.
2. Copy `.env.example` to `.env` and set these **backend-only** variables:
   `FG_NOTIFY_CHANNEL=whatsapp`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`.
   Optional: `WHATSAPP_TEMPLATE_NAME` and `WHATSAPP_TEMPLATE_LANG` for an approved template
   whose body has one variable `{{1}}`.
3. In the app, open a field and tick **Allow WhatsApp messages** (`whatsapp_consent=true`).
   Add the farmer's phone number and the family phone number with country code (+91...).
4. Never put WhatsApp credentials in `frontend/.env` or frontend code.

Status honesty: WhatsApp returns a message id, which is stored and shown as `sent`
(provider accepted). `delivered` needs a webhook receipt, which is not built. Live WhatsApp
delivery has **not** been verified because official credentials were not available; the
provider is covered by mocked tests (success, consent, missing config, rate limit, template).

## 5b. Optional (legacy): Telegram messages

Telegram is kept only as an optional development adapter, not the production channel.

1. In Telegram, talk to **@BotFather**, send `/newbot`, copy the token.
2. Copy `.env.example` to `.env` and set `TELEGRAM_BOT_TOKEN` and `FG_NOTIFY_CHANNEL=telegram`.
3. Message your bot once, then put your chat id in the field's `parent_chat_id`.

**Never commit `.env`.** If a token leaks, revoke it in @BotFather straight away.
(The Telegram sender has not been tested against the live API yet.)

## 6. Run the complete application locally (no AWS account)

### Option A: local API with JSON files (works with Python and Node only)

Terminal 1 (backend handlers behind a small local HTTP server):

```powershell
cd C:\Projects\frost-guardian
.venv\Scripts\python.exe scripts\local_api.py
```

Terminal 2 (frontend in connected mode): copy `frontend/.env.example` to `frontend/.env` and set:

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

Register a field, open its detail page, check forecast/risk, and use the Alerts screen. Alerts
appear after the scheduler or alert API runs, for example:

```powershell
cd C:\Projects\frost-guardian
.venv\Scripts\python.exe -m frost_agent.cli schedule --scenario frost --once
```

Use `outbox` channel (default) to get simulated `.local/outbox/*.json` files. They are marked
`simulated=true` and `queued`; they are not real messages. Connected mode does not fall back to
fake weather when the forecast provider fails.

Field reminders: open a field and press **Remind me** (1, 6, 12, 24, 48 hours or 1 week). The
local API and CLI automatically load backend settings from the repo-root `.env`. To test a
reminder immediately without waiting, use **Settings -> Notification testing -> Run due
reminders now (dev)** or run:

```powershell
.venv\Scripts\python.exe -m frost_agent.cli reminders --force --scenario frost
```

Or call `POST http://127.0.0.1:3000/scheduled/reminders` with `{"force":true}`. `--force` /
`force` is a local development option guarded by the dev-endpoint check. Without it, only
reminders whose UTC `due_at` is at or before now run. Notification history is shown in the field
page and in **Settings -> Notification testing** (also `GET /notifications`). Local outbox is
simulated; in-app notifications are `delivery_status=in_app` (stored in the app inbox).

The repo-root `.env` is also read by `python -m frost_agent.cli` and `scripts/local_api.py`.
Existing environment variables take priority. For Gemini, set `FG_MODEL_PROVIDER=gemini` and
`GEMINI_API_KEY` in `.env` or PowerShell; for Ollama, install the Ollama extra
(`pip install -e ".[ollama]"`) and run a model. A missing provider extra or key now returns a
clear message instead of a bare `ModuleNotFoundError`.

### Option B: LocalStack DynamoDB and SAM CLI (optional, local emulation)

Install Docker Desktop, SAM CLI, and LocalStack yourself if you want to test the Lambda/DynamoDB
integration locally. **Do not deploy to AWS and do not enter real AWS credentials.**
On an i3 / 8 GB laptop, run LocalStack with DynamoDB only. Full commands are in
[`infra/README.md`](../infra/README.md): start LocalStack, run
`python infra/localstack_init.py`, then use either `scripts/local_api.py` with
`FG_DYNAMODB_ENDPOINT=http://localhost:4566` or `sam local start-api -t infra/template.yaml
--env-vars infra/env.local.json`.

SAM CLI, LocalStack, Docker, and Finch were not installed on the development laptop used for
this change, so the SAM/LocalStack commands are documented but not run there. The DynamoDB
adapters are covered by mocked-table tests. The template includes an EventBridge schedule and a
`ScheduledCheckFunction`; invoke it locally with `sam local invoke ScheduledCheckFunction` and
one of the event files in `infra/events/`.

## Troubleshooting

- **PowerShell refuses to activate the venv:** run
  `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, then activate again.
- **`python` not found on Windows:** reinstall Python and tick "Add python.exe to PATH", or use `py -3.12`.
- **`ModuleNotFoundError: forecast`:** you are not in the virtual environment, or skipped
  `pip install -e ".[dev]"`.
- **Hindi text looks garbled in the terminal:** open the JSON in VS Code instead.
