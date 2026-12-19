# Progress

**Rule: update this file every time new progress is made.** Add or change the items, the
status, the verification notes, and the changelog in the same change as the work.

Last updated: 2026-12-19
Development branch: `ayushmani`
Architecture: local-first (no AWS account, deployment, or billing required)

## 2026-12-19 user auth, web dashboard inbox, AI speech & history management milestone

- **User Auth & Isolation (`services/auth`):** Added DynamoDB-backed (`UsersTable`) and local JSON
  (`.local/users.json`) authentication (`POST /auth/signup`, `POST /auth/login`, `GET /auth/me`,
  `PATCH /auth/me`, `DELETE /auth/me`) plus `BearerAuthorizer` scoping fields, alerts, reminders,
  and notifications by `owner_id`. Sign-in accepts email, mobile number, or display name.
  Added optional profile photo upload (`avatar_url` resized client-side, initial-letter fallback),
  password show/hide toggle, and cascading account deletion across user, fields, and state.
- **In-App Web Dashboard Inbox & Alerts Page:** Made `in_app` the default delivery channel for
  alerts and notifications, synced the red unread badge across Frost Alerts and Inbox
  notifications, and updated `AlertsPage` to display both frost alerts and notifications (`test`,
  `reminder`, `escalation`) with field links and in-place optimistic acknowledgements (no page
  reload flash). Removed duplicated history from `SettingsPage`, keeping only the dev triggers
  (`POST /notifications/test`, `POST /alerts/test`, optional reminder note, forced reminder run).
- **Delete Older Alerts & Notifications:** Added `DELETE /alerts/{alert_id}` and
  `DELETE /notifications/{notification_id}` with `owner_id` isolation in `services/notifier`,
  `infra/template.yaml`, `scripts/local_api.py`, `contracts/openapi.yaml`, and demo mode
  (`fg.demo.deletedAlerts.v1`). `AlertsPage` provides per-item delete buttons plus
  **Clear acknowledged alerts**, **Clear acknowledged**, and **Clear all** actions.
- **AI Formatting, Gemini Default & Speech Reader:** Updated default `FG_MODEL_ID` to
  `gemini-3.5-flash-lite`. Replaced raw text in `FieldDetailPage` with `AiExplanationBox`,
  rendering markdown headings, lists, bold, and italics plus Web Speech API read-aloud
  (`Listen` / `Pause` / `Resume` / `Restart`) in all 11 locales with exact-word pause/resume and
  live `<mark>` highlighting.
- **Multilingual Coverage:** Added translated keys for auth, avatars, AI speech, reminders, and
  history deletion across all 11 dictionaries (`en`, `hi`, `te`, `ta`, `kn`, `ml`, `bn`, `mr`,
  `gu`, `or`, `pa`).

Latest verification (2026-12-19):
- Backend: `184 pytest` passed (0 failed, 0 skipped), `ruff check .` & `ruff format --check .`
  passed (`74 files`), `cfn-lint infra/template.yaml` passed, and local HTTP API smoke tests
  passed for signup with `avatar_url`, `POST /alerts/test`, `POST /reminders` with custom note,
  `DELETE /alerts/{id}`, `DELETE /notifications/{id}`, and `DELETE /auth/me`.
- Frontend (`VITE_FG_DATA_MODE=demo`): `npm run lint`, `npm run typecheck`, `52 Vitest` tests
  (5 files), and `npm run build` passed.

## 2026-12-18 verified local AWS handover milestone

This milestone was executed in the current workspace; no AWS account or paid resources were used.

### PASS

- **DynamoDB Local:** reachable on `127.0.0.1:4566`; `frost-guardian-fields-dev` and
  `frost-guardian-state-dev` existed after restart.
- **DynamoDB persistence:** stopped and restarted both DynamoDB Local and the local API, then
  verified field `e7db0f1d` remained available with its updated name and `pod_filling` stage.
- **Local API:** reachable on `127.0.0.1:3100`; create/read/update passed against DynamoDB
  Local using a unique verification field.
- **HTTP errors:** invalid field creation returned HTTP 400 and a missing field lookup returned
  HTTP 404.
- **Forecast:** demo frost forecast returned `source=demo:frost` with 18 hours.
- **Scheduled reminders:** deterministic scheduled alert passed; a duplicate run returned
  `duplicate=true`; forced reminder processing created a notification; risk evaluation was
  persisted; notification feed returned the alert/reminder history.
- **Direct DynamoDB read:** the corrected verification script read the created field directly
  with boto3 from `frost-guardian-fields-dev`.
- **SAM:** `sam validate -t infra/template.yaml` returned exit 0 and
  `sam build -t infra/template.yaml` completed successfully. No Lambda/API deployment occurred.
- **Backend:** 169 tests passed and 1 live-Gemini test skipped.
- **Frontend:** full Vitest rerun passed 42 tests; ESLint, TypeScript typecheck, and production
  build passed.
- **Strands risk tool:** the actual `get_frost_risk` tool returned a critical frost result and
  `decision=alert` for the persisted field using the `demo:frost` scenario.
- **Missing AI provider:** `/explain` returned HTTP 503 with a clear Ollama-package/configuration
  message and kept deterministic risk results available.

### BLOCKED

- Docker and a working Docker daemon are unavailable, so SAM local invoke/start-api and real
  Lambda-container execution were not run.
- Live Gemini inference was not run because `GEMINI_API_KEY` is absent.
- Live WhatsApp delivery was not run because provider credentials and a real provider response
  are absent.
- AWS cloud deployment was not attempted.
- Live Telegram delivery and reply handling remain unverified.

The crop thresholds remain provisional and are not scientifically validated.

## 2026-12-18 reliability, AI fix and reminder milestone

- **AI `/explain` root cause:** the default `FG_MODEL_PROVIDER=ollama` made Strands import
  `ollama`, which was not installed in the venv (only `strands-agents` and `google-genai` were).
  The repo-root `.env` was also not loaded by `scripts/local_api.py` or the CLI. Added a
  standard-library `.env` loader, clear missing-extra errors for Ollama/Bedrock, readable and
  secret-safe `/explain` errors (missing key, missing package, quota, rejected credentials), and
  full traceback logging server-side. Verified Strands + Gemini model initialize in the venv;
  a live `/explain` request without `GEMINI_API_KEY` returned HTTP 503 with a clear message and
  logged the traceback. The real Gemini test is skipped unless `GEMINI_API_KEY` is set.
- **Field reminders:** added persistent reminders with intervals 1, 6, 12, 24, 48 and 168 hours.
  Reminders are field-specific, stored in UTC and independent per field. Endpoints:
  `POST/GET /reminders`, `DELETE /reminders/{id}`, `POST /reminders/{id}/complete`. Due reminders
  run inside the existing scheduled handler (and manually) and: fetch a fresh forecast, run the
  deterministic risk engine, save the evaluation, use the existing alert/family-escalation
  workflow for `alert` decisions, store an in-app notification with updated risk and recommended
  action, and advance `due_at`. Missing weather is reported honestly as unavailable, never safe.
  Unchanged risk does not repeat notifications; level changes or a score worsening of 10+ notify.
  Deterministic notification ids and duplicate-safe alert creation prevent duplicates.
- **Notification testing:** added `GET /notifications` (unified in-app history + unread count),
  `POST /notifications/test` (dev-only, guarded), `POST /notifications/{id}/ack`, and
  `GET /notifications?field_id=`. Delivery states stay honest: `in_app` is stored/confirmed in the
  app; outbox is simulated/queued; WhatsApp `sent` is provider acceptance only. WhatsApp code was
  not replaced or changed to email/SMTP.
- **Frontend:** field page now shows reminder interval, next scheduled check (local time), last
  checked risk, last risk evaluation, schedule/change/cancel controls, and field notification
  history with acknowledgements. Settings has a Notification testing section: test notification,
  create reminder, run due reminders now (dev), history with type/field/timestamp/status, unread
  count and acknowledge. Added reminder/notification keys to all 11 languages (English/Hindi
  translated; other languages use English fallback for new keys).
- **Docs/contracts:** updated `contracts/openapi.yaml` (reminders, notifications, dev trigger),
  README (Windows PowerShell steps and honest local-vs-cloud table), this PROGRESS file,
  `docs/hackathon-demo.md`, `.env.example`, and service READMEs.
- **Tests:** added backend tests for AI errors/real-provider skip, all 6 reminder intervals, UTC
  due times, independent fields, persistence, cancellation/rescheduling, due processing, missing
  weather, escalation, material worsening/dedupe, notifications, acknowledgements, unread count,
  delivery accuracy, duplicate prevention and dev endpoint guards. Added frontend adapter tests
  for reminders/notifications; test setup now forces demo mode so a local connected-mode `.env`
  cannot make component tests flaky.

Validation: backend 169 passed, 1 skipped (real Gemini needs key); `ruff check .` and
`ruff format --check .` passed. Frontend: 42 Vitest tests passed, lint, typecheck and production
build passed. Local API smoke with a temporary data folder verified: create field, create/list
reminder, test notification, notification history/unread count, acknowledgement, `/explain`
honest 503 with traced log, dev forced reminder run (alert + reminder notification created), and
persistence of reminders/notifications after stopping and restarting the local API. Automatic
EventBridge execution, AWS deployment and live WhatsApp/Gemini delivery remain unverified.

## 2026-12-18 completion pass

- Expanded crops to 9 (mustard, potato, wheat, tomato, peas, chickpea, barley, lentil, onion)
  with stages, provisional flags, reasons and English/Hindi recommendations.
- Risk engine now returns four-level `risk_level` (low/moderate/high/critical), evaluation
  context (field id, timestamp, forecast source/period, data quality) and raises
  `InsufficientData` -> HTTP 422 instead of a safe result.
- Field registry accepts `location_name`, `child_phone` and boolean `whatsapp_consent`.
- Forecast adds `fetched_at`, `forecast_period`, `simulated` flag and a 10-minute per-coordinate
  cache. Live Open-Meteo checks succeeded for Gwalior, Jaipur and Ludhiana coordinates.
- Notifier adds the official Meta WhatsApp Business Cloud API channel (`whatsapp`), consent
  enforcement, template support, safe error handling and `sent` status with provider message id.
  Telegram stays only as a legacy adapter. Delivery state now distinguishes `sent` from
  `delivered`; live WhatsApp delivery is not verified (no credentials).
- Added `POST /explain` (local API) backed by the Strands agent. AI explains only; the
  deterministic engine decides risk. Unavailable model returns 503 and the UI keeps working.
- Frontend: no false-safe state while loading/error; field switch clears old weather/risk;
  field edit modal; demo ack/escalation persisted and labelled; WhatsApp consent and child
  phone fields; Family page syncs contact values on field switch; unread alert badge; AI
  explanation panel clearly labelled; route refresh config (`_redirects`, `vercel.json`).
- Docs: README, architecture, setup, `docs/hackathon-demo.md` verification table + 3-minute
  demo script, crop-rules-sources provisional table.

Validation on 2026-12-18: 129 pytest passed; `ruff check .` and `ruff format --check .` passed;
`cfn-lint infra/template.yaml` passed; frontend `npm run lint`, `typecheck`, `build` passed and
39 Vitest tests passed. Local multi-field smoke flow (3 fields, independent risk, scheduled
alerts, ack, escalation, persistence) passed. SAM/LocalStack/WhatsApp live delivery/Gemini live
were not re-run in this pass.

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

Latest validation on `ayushmani` (2026-12-19):

- Backend: `184 pytest` passed (0 failed, 0 skipped); `ruff check .` passed; `ruff format --check .`
  passed (74 files); `cfn-lint infra/template.yaml` passed.
- Frontend: `npm run lint` passed; `npm run typecheck` passed; `52 Vitest` tests passed in 5
  files (`http.test.ts` 17, `demo.test.ts` 8, `i18n.test.tsx` 4, `ui.test.tsx` 20, `App.test.tsx` 3);
  `npm run build` passed.
- Local HTTP API smoke tests passed for user signup/login/avatar/delete-account cascade,
  `POST /alerts/test`, `POST /reminders` with optional note, `DELETE /alerts/{id}`, and
  `DELETE /notifications/{id}`.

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

- 2026-12-19: Added `services/auth` (DynamoDB/local JSON user accounts, login by email/mobile/name,
  `BearerAuthorizer`, optional `avatar_url` on signup & profile, cascading `DELETE /auth/me`),
  switched default notification delivery to `in_app` dashboard inbox, added `POST /alerts/test`,
  `DELETE /alerts/{alert_id}`, and `DELETE /notifications/{notification_id}`, moved notification
  history out of Settings onto `AlertsPage` + `FieldDetailPage` without reload flashes, upgraded
  `AiExplanationBox` with markdown formatting + pause/resume/restart speech + word highlighting,
  updated default Gemini model to `gemini-3.5-flash-lite`, and updated all 11 language files.
  Verified with 184 pytest tests, `ruff`, `cfn-lint`, local HTTP smoke tests, and 52 Vitest tests.
- 2026-12-18: Verified merged `surya` + `ayushmani` updates on current workspace and fixed
  four integration issues: (1) added `/reminders*` and `/notifications*` HTTP API events to
  `NotifierFunction` in `infra/template.yaml`; (2) made `strands` imports lazy/optional in
  `frost_agent/agent.py`, `tools.py`, and `explain.py` plus `importorskip("strands")` on the live
  Gemini test so `pytest` passes under `.[dev]`; (3) expanded `/explain` and `contracts/openapi.yaml`
  to accept all 11 frontend languages; and (4) included `crop` on `frost_alert` feed items and
  localized notification feed alerts in `FieldDetailPage` and `SettingsPage`.
- 2026-12-18: Reliability milestone on `surya`: fixed `.env` loading and AI provider dependency
  errors, added persistent field reminders (6 intervals) processed by the existing scheduled
  handler with an honest missing-weather path and alert escalation reuse, added guarded test
  notification endpoints and unified in-app history/ack/unread count, added frontend reminder
  and notification testing UI, updated OpenAPI and docs. Verified with 169 backend tests (1
  skipped real-Gemini), 42 frontend tests, lint/typecheck/build, and local API smoke including
  restart persistence.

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
