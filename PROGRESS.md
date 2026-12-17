# Progress

**Rule: update this file every time new progress is made.** Add or change the items, the
status, the verification notes, and the changelog in the same change as the work.

Last updated: 2026-12-17
Development branch: `surya` (current source of truth, also merged into `main`)

## Done

- [x] Forecast service: hourly forecast from Open-Meteo, plus demo scenarios (`frost`, `mild`,
      `borderline`).
- [x] Risk engine: frost score, confidence, and `alert` / `recheck` / `ignore` decisions.
      Crop thresholds are still placeholders.
- [x] Field registry: field storage and validation. Local JSON store works; DynamoDB store is
      untested.
- [x] Notifier: Hindi alert, escalation to the child, reply tracking, and local outbox.
      Telegram sender exists but is untested against the live API.
- [x] Agent loop as plain code (`pipeline.py`) and as a Strands agent (`agent.py`, `tools.py`,
      `prompts.py`).
- [x] Demo mode: `python -m frost_agent.cli demo` (no AI model, no AWS account).
- [x] Nightly scheduler with evening check, recheck, and configurable reply wait
      (`scheduler.py`), plus `borderline` demo scenario.
- [x] Alert policy: send an alert only for an `alert` decision, and confirm delivery before
      trusting it.
- [x] Escalation policy: refuse unless the decision is `alert`, an alert was delivered, the
      parent has not replied, and the reply wait has ended.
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
- [x] Frontend connected mode uses only existing API endpoints (`/fields`, `/forecast`,
      `/risk/evaluate`). Alert history and reply status show honest unavailable states.
- [x] Frontend validation passed: lint, typecheck, 14 Vitest tests, production build, and
      headless Chrome visual checks at desktop 1440px and mobile 390px with no horizontal
      overflow.

## Not verified yet

- Real Telegram send and reply flow.
- Voice gateway (not built); frontend hosting on Amplify is not set up.
- DynamoDB field store.
- SAM template validation (`cfn-lint` not installed in the local venv).
- Manual human visual review on a physical phone and desktop (headless Chrome checks passed).
- Frontend connected mode against a deployed API (tested with mocked fetch only).

## Known limitations

- Agent tool state (last risk, last decision, alert time) is kept in memory only, per process.
  It is not shared across processes or restarts.
- Reply tracking uses local files; cloud reply tracking is not built.
- Outbox delivery counts as confirmed delivery for the local demo. This is not a real delivery
  to a person.
- Nightly scheduler processes fields one at a time and needs an external trigger each evening.
- Gemini API usage is subject to Google's free-tier limits and billing policies. It is not
  guaranteed free.
- Frontend demo mode is simulated and never sends real messages. Connected mode has no alert
  history or reply status because the backend has no endpoint for them yet.
- Frontend profile, notification preferences, field name, phone number and added demo fields
  are stored in browser `localStorage` only. Alert history, contact editing and reply status
  need backend endpoints.
- Headless Chrome visual checks passed at 1440px and 390px with no horizontal overflow.
  Manual human review on real devices is still recommended.

## Next steps

- [ ] Verified crop thresholds from ICAR / state advisories, with sources in
      `docs/crop-rules-sources.md`.
- [ ] Persistent shared state (for example DynamoDB) for agent tool state and replies.
- [ ] Telegram bot: send and receive messages; test against the live API.
- [ ] Hindi voice notes (text-to-speech) and voice replies (speech-to-text).
- [ ] Deploy to AWS (SAM) and record the live demo.
- [ ] Host the frontend (for example AWS Amplify).
- [ ] Frontend: manual human review on a real phone and desktop; test connected mode on AWS.
- [ ] Backend endpoints for alert history, reply status, contact update, field name and phone.
- [ ] Update the roadmap in `README.md` to match this file.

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
