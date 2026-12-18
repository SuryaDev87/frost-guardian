# Progress

**Rule: update this file every time new progress is made.** Add or change the items, the
status, the verification notes, and the changelog in the same change as the work.

Last updated: 2026-12-18
Development branch: `ayushmani` (branched from `main`/`surya`)
Architecture: local-first (no AWS account, deployment, or billing required)

## Done

- [x] Forecast service: hourly forecast from Open-Meteo, plus demo scenarios (`frost`, `mild`,
      `borderline`). Provider failures, timeouts, invalid responses, and empty data return
      `502`; connected mode never substitutes fake weather.
- [x] Risk engine: frost score, confidence, and `alert` / `recheck` / `ignore` decisions.
      Handler also returns `risk_level` (`safe` / `watch` / `warning`) and context/reasons.
      Crop thresholds are still placeholders.
- [x] Field registry: field storage and validation for names, language, crop, growth stage,
      coordinates, and optional contact details. Local JSON store works; DynamoDB store is
      mock-tested. `PATCH /fields/{field_id}` updates field/contact details and
      `DELETE /fields/{field_id}` deletes a field (wired through `scripts/local_api.py`,
      `infra/template.yaml`, and `contracts/openapi.yaml`).
- [x] Notifier: Hindi alert, escalation to the child, alert history, delivery state,
      acknowledgements, escalation state, risk-evaluation persistence, and local outbox.
      Telegram sender exists but is untested against the live API.
- [x] Workflow persistence abstraction in `services/notifier/store.py`: local JSON
      (`.local/workflow.json`) by default; DynamoDB `pk`/`sk` table when `FG_STATE_TABLE` is set.
      DynamoDB adapter supports `FG_DYNAMODB_ENDPOINT` for LocalStack and is tested with a mocked
      table.
- [x] Alert workflow safety: only decision `alert` creates alerts; `recheck`/`ignore` are
      refused. Duplicate field/cycle requests return the existing alert without sending again.
      Escalation requires successful delivery, no acknowledgement, and an expired wait period
      (`FG_REPLY_WAIT_SECONDS`, default 2700). Escalation claim is atomic; duplicate runs do not
      send twice. Outbox delivery is `queued` and `simulated=true`, never reported as real
      delivered delivery.
- [x] Pipeline and scheduled monitoring handler (`frost_agent/scheduled_handler.py`) use the
      persisted alert workflow. Scheduled handler checks fields, saves risk evaluations,
      creates alerts, processes pending escalations, and isolates per-field failures. Tested
      locally; EventBridge schedule is defined in `infra/template.yaml` but not deployed.
- [x] Local HTTP API (`scripts/local_api.py`) runs the Lambda handlers with local JSON storage,
      so the complete app works locally without Docker, SAM, LocalStack, or AWS.
- [x] Frontend connected mode uses real endpoints for fields, field updates, forecast, risk,
      alert history, and acknowledgements. Family contact number is saved through the field
      update API. Demo mode remains clearly labelled and separate.
- [x] Agent loop as plain code (`pipeline.py`) and as a Strands agent (`agent.py`, `tools.py`,
      `prompts.py`).
- [x] Demo mode: `python -m frost_agent.cli demo` (no AI model, no AWS account).
- [x] Nightly scheduler with evening check, recheck, and configurable reply wait
      (`scheduler.py`), plus `borderline` demo scenario.
- [x] Google Gemini model provider (`FG_MODEL_PROVIDER=gemini`, `GEMINI_API_KEY`,
      `FG_MODEL_ID`, default `gemini-2.5-flash`), with `gemini` extra in `pyproject.toml`.
- [x] Manual Gemini integration test succeeded on 2026-12-17 with
      `FG_MODEL_ID=gemini-3.5-flash-lite`, field `8ef1a744`, `--scenario frost`. All four tools
      were invoked. Alert was saved to the local outbox, not sent by Telegram.
- [x] CLI `agent` command prints the final answer once (`callback_handler=None` for that
      invocation only).
- [x] System prompt explains the escalation wait period and that an early refusal is expected.
- [x] Frontend foundation in `frontend/`: React + TypeScript + Vite + Tailwind + Lucide +
      Recharts + GSAP. Screens: landing, dashboard, fields, field details, forecast, alerts,
      family, settings. English and Hindi strings. Demo mode uses clearly labelled simulated
      data for field `8ef1a744` (mustard flowering, `frost` / `mild` / `borderline`).
- [x] Frontend visual validation passed for the foundation before the connected-mode
      additions: headless Chrome at desktop 1440px and mobile 390px with no horizontal
      overflow. New backend/connected-mode frontend changes passed automated checks; no new
      browser visual review was done for them.
- [x] Local HTTP API smoke test passed with curl: field create/get, forecast, risk,
      scheduled run, alert history with simulated outbox, acknowledgement, and contact PATCH.
- [x] Frontend UI, theme, and localization upgrades (`ayushmani`):
      - Radial dark/light mode toggle (`ThemeContext`) with creamy white / forest green / frost
        blue / dark choco / gold palette, `Gabriela` English font, hidden scrollbars, enlarged
        top-left `BrandMark`, and rightmost header status badge.
      - Portal-based landscape **Add field** modal, custom `SelectMenu` & `Checkbox` controls,
        upgraded `ForecastChart` threshold zones/tooltips, and **Delete field** flow on
        `FieldsPage` and `FieldDetailPage`.
      - High-performance diagonal `SnowfallOverlay` canvas (behind cards/charts, reduced mobile
        density, Settings → Appearance toggle defaulting ON on startup) and top-edge `SnowCap`
        accents on cards/boxes (excluding charts).
      - Expanded to 11 languages (`en`, `hi`, `te`, `ta`, `kn`, `ml`, `bn`, `mr`, `gu`, `or`,
        `pa`) with header `LanguageSelector` and localized landing preview & alert messages.
      - Added `FieldLocationLabel` (place name + green-highlighted coordinates) and a
        **Choose location / Enter coordinates** toggle with Indian place search & geolocation.

## Validation results

Latest validation on `ayushmani`:

- Backend (`field_registry` + repo lint/SAM): 17 pytest tests passed in `services/field_registry`;
  `ruff check .` passed; `ruff format --check .` passed (55 files); `cfn-lint infra/template.yaml`
  passed. (Full `pytest` suite was not re-run after `ayushmani` changes; earlier `surya` run had
  106 passed.)
- Frontend: `npm run lint` passed; `npm run typecheck` passed; 32 Vitest tests passed in 5 files;
  `npm run build` passed.
- Local HTTP API smoke test with curl passed on `surya`. Connected-mode frontend was tested with
  mocked fetch and local `vite build`/Vitest checks.

## Not verified yet

- LocalStack DynamoDB and SAM CLI local invocation: not installed on the development laptop
  (Docker, SAM, LocalStack, and Finch were not found), so documented commands in
  `infra/README.md` were not run. DynamoDB adapters are covered by mocked-table tests only.
- Real Telegram send and reply flow has not been verified.
- Live browser visual review of the new connected-mode alert/acknowledgement controls and
  contact update UI.
- Voice gateway and Hindi voice notes (not built); frontend hosting on Amplify is not set up.
- SAM deployment and EventBridge schedule run have not happened (not required for local
  hackathon). `cfn-lint infra/template.yaml` passed validation.
- Live forecast provider failure handling against Open-Meteo (error paths are tested with
  mocked network responses).
- Frontend connected mode against a deployed API (tested with mocked fetch and local handlers;
  real browser check still recommended).

## Known limitations

- The Strands agent tools (`services/frost_agent/tools.py`) still use the legacy direct-send
  path and a per-process wait timer for some checks; the scheduler/API/pipeline workflow uses
  the persistent alert store. Moving agent tools fully onto the alert record workflow is a
  remaining improvement.
- Inbound Telegram replies/webhook are not built. Acknowledgements are recorded through the API.
- Local outbox delivery and local outbox escalation are simulated. Delivery is recorded as
  `queued` with `simulated=true`; escalation in the outbox demo is also simulated. It is never
  shown as a real delivered message.
- Telegram delivery status is recorded honestly (`delivered` only when Telegram reports
  `ok=true`), but the live API is untested. Tokens come from environment variables locally;
  Secrets Manager/SSM wiring is required before any real deployment.
- Scheduled handler processes fields one at a time and needs an external trigger (EventBridge
  or manual/SAM local invocation) each run.
- Crop thresholds in `services/risk_engine/data/crop_rules.json` are placeholders and not
  scientifically verified. Do not present them as verified.
- Frontend demo mode is simulated and never sends real messages. Connected mode has no alert
  history items until the scheduler/alert API creates alerts. Last monitored time is not shown.
- Frontend profile, notification preferences, language, and demo fields are stored in browser
  `localStorage`. Contact phone and field name now persist through the backend field API.

## Next steps

- [ ] Run the LocalStack/SAM commands in `infra/README.md` on a machine with Docker and SAM
      CLI, then record the exact results.
- [ ] Verified crop thresholds from ICAR / state advisories, with sources in
      `docs/crop-rules-sources.md`.
- [ ] Telegram bot: test live send and add a receive/webhook path for replies.
- [ ] Move Strands agent tools onto the persistent alert workflow.
- [ ] Hindi voice notes (text-to-speech) and voice replies (speech-to-text).
- [ ] Frontend: manual human review on a real phone and desktop, including connected mode.
- [ ] Optional: deploy to AWS (SAM) only if needed later; not required for local demo.
- [ ] Update the roadmap in `README.md` to match this file if further work changes status.

## Changelog

- 2026-12-17: Initial `PROGRESS.md`. Created on branch `surya`.
- 2026-12-17: Added Google Gemini provider, tests, and docs.
- 2026-12-17: Fixed duplicate agent CLI output; updated escalation prompt; recorded manual
  Gemini test with `gemini-3.5-flash-lite`.
- 2026-12-17: Earlier backend milestone merged into `main` (merge commit `1aa84aa`).
- 2026-12-17: Built the frontend foundation in `frontend/` (React + Vite + Tailwind),
  added demo/API adapters, English/Hindi strings, tests and docs. Fixed mobile header badge
  and landing hero motion after headless Chrome checks at 1440px and 390px. Committed on
  `surya` as `bdc9906`, pushed, and merged into `main`.
- 2026-12-17: Completed backend alert workflow: field validation/update API, forecast failure
  handling, risk level output, persistent alert/ack/escalation/risk-evaluation storage with
  local JSON and mock-tested DynamoDB adapters, safety checks and duplicate prevention,
  scheduled monitoring handler, local HTTP API, connected-mode frontend alerts/ack/contact
  updates, OpenAPI, docs, tests, and local SAM/LocalStack setup. Local API HTTP smoke test
  and `cfn-lint infra/template.yaml` passed. Committed on `surya` and merged into `main`.
- 2026-12-18: On branch `ayushmani`, added radial dark/light theme, `Gabriela` English font,
  hidden scrollbars, landscape **Add field** modal, custom `SelectMenu`/`Checkbox`, upgraded
  `ForecastChart`, diagonal `SnowfallOverlay` (with Settings → Appearance toggle defaulting ON)
  and `SnowCap` card accents, 11-language support (`en`, `hi`, `te`, `ta`, `kn`, `ml`, `bn`,
  `mr`, `gu`, `or`, `pa`) with localized alert messages, location name lookup + green
  coordinates, and `DELETE /fields/{field_id}` end-to-end. Verified with 17 `field_registry`
  pytest tests, `ruff`, `cfn-lint`, and frontend `lint`/`typecheck`/32 Vitest tests/`build`.
