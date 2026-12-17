# notifier service

**One job:** write the message and deliver it - the Hindi alert to the parent, the
"please call them" note to the child - and remember whether the parent replied.

| | |
|---|---|
| Code | `core.py` (logic), `handler.py` (AWS Lambda entry) |
| Endpoints | `POST /notify/alert`, `POST /notify/escalation` |
| Channels | `outbox` (files in `.local/outbox/`, default) or `telegram` |
| Tests | `python -m pytest services/notifier` |

Switch channel with `FG_NOTIFY_CHANNEL`. Telegram needs a bot token from @BotFather in
`TELEGRAM_BOT_TOKEN` (never commit it). The Telegram sender is written but has **not been tested
against the real Telegram API** yet.

The Hindi wording in `render_alert` should be reviewed by a native speaker.

Reply tracking is local-only for now (a file per field in `.local/replies/`).
