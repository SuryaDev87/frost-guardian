# Setup

Everything below works on Windows, macOS and Linux. The **core demo needs only Git and Python**.

## 1. What to install

| Tool | Needed for | Required? |
|---|---|---|
| [Git](https://git-scm.com) | Version control | Yes |
| [Python 3.12+](https://www.python.org/downloads/) | All services and tests | Yes |
| [VS Code](https://code.visualstudio.com) | Editing (extensions: Python, Ruff, YAML) | Recommended |
| [GitHub CLI](https://cli.github.com) | Creating/pushing the repo from the terminal | Recommended |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) | `sam local` (runs Lambdas in containers) | For SAM only |
| [AWS SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html) | Run/deploy the serverless backend | For AWS only |
| [Ollama](https://ollama.com) | Run the Strands agent with a free local model | For the AI agent |
| [Node.js 20+](https://nodejs.org) | The dashboard (planned) | Later |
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

Tested: a manual integration test succeeded on 2026-12-17 with `FG_MODEL_PROVIDER=gemini`,
`FG_MODEL_ID=gemini-3.5-flash-lite`, field `8ef1a744`, and `--scenario frost`. All four tools
were invoked. The automated tests use a mocked Gemini model and make no real API calls.

## 5. Optional: real Telegram messages

1. In Telegram, talk to **@BotFather**, send `/newbot`, copy the token.
2. Copy `.env.example` to `.env` and set `TELEGRAM_BOT_TOKEN` and `FG_NOTIFY_CHANNEL=telegram`.
3. Message your bot once, then put your chat id in the field's `parent_chat_id`.

**Never commit `.env`.** If a token leaks, revoke it in @BotFather straight away.
(The Telegram sender has not been tested against the live API yet.)

## 6. Optional: the serverless backend with SAM

```bash
sam build -t infra/template.yaml
sam local start-api -t infra/template.yaml     # needs Docker running
```

Then, in another terminal: `curl "http://127.0.0.1:3000/forecast?scenario=frost"`.

To deploy for real you need an AWS account or a free sandbox:
`sam deploy --guided -t infra/template.yaml`.

## Troubleshooting

- **PowerShell refuses to activate the venv:** run
  `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, then activate again.
- **`python` not found on Windows:** reinstall Python and tick "Add python.exe to PATH", or use `py -3.12`.
- **`ModuleNotFoundError: forecast`:** you are not in the virtual environment, or skipped
  `pip install -e ".[dev]"`.
- **Hindi text looks garbled in the terminal:** open the JSON in VS Code instead.
