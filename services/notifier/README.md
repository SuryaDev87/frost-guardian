# notifier service

**One job:** write and deliver messages, and keep alert delivery, acknowledgement and escalation
state.

| | |
|---|---|
| Code | `core.py` (logic), `store.py` (state storage), `handler.py` (Lambda entry) |
| Channels | `outbox` (simulated files in `.local/outbox/`, default), `whatsapp` (Meta Cloud API, mocked tests only), or legacy `telegram` |
| State | local JSON `.local/workflow.json` (default) or DynamoDB when `FG_STATE_TABLE` is set |
| Tests | `python -m pytest services/notifier` |

## Endpoints

- `POST /alerts` - create an alert only for decision `alert`, then try delivery once
- `GET /alerts[?field_id=...]` - alert history with delivery, acknowledgement and escalation
- `GET /alerts/{alert_id}` - one alert
- `POST /alerts/{alert_id}/ack` - record a parent/farmer acknowledgement
- `POST /alerts/{alert_id}/escalate` - safety-checked escalation to the child
- `POST /risk-evaluations`, `GET /risk-evaluations/{field_id}` - latest risk evaluation
- `POST /reminders` - create or reschedule a field reminder (1, 6, 12, 24, 48 or 168 hours)
- `GET /reminders[?field_id=...]` - list active reminders (UTC due times)
- `DELETE /reminders/{reminder_id}` - cancel a reminder
- `POST /reminders/{reminder_id}/complete` - advance a reminder after a scheduled recheck
- `GET /notifications[?field_id=...]` - unified in-app history (frost alerts + reminder/test
  notifications), count and unread count
- `POST /notifications` - store an in-app reminder/test notification (deterministic ids prevent
  duplicates)
- `POST /notifications/test` - create a test in-app notification (dev-only, returns 403 when
  `FG_ENABLE_DEV_ENDPOINTS` is disabled or a DynamoDB state table is configured)
- `POST /notifications/{notification_id}/ack` - acknowledge an alert (`al_...`) or stored
  notification (`nt_...`)
- Legacy: `POST /notify/alert`, `POST /notify/escalation`

## Honest states and safety

- `outbox` is a local simulation. It returns `delivery_status=queued`, `simulated=true`, and
  never claims real delivery. Escalation in this local demo is also simulated.
- In-app notifications use `channel=in_app`, `delivery_status=in_app` (stored in the app inbox,
  confirmed in app). They are not external messages.
- `telegram` returns `delivered` only when the Telegram API reports `ok=true`; otherwise
  `failed`. The Telegram sender is written but has **not been tested against the real Telegram
  API**.
- Alert creation is refused for `recheck` and `ignore`.
- Repeated alerts for the same owner and field are suppressed for six hours. A still-dangerous
  field can alert again in a later window, even when its forecast cycle key has not changed.
  Escalation is atomically claimed so duplicate scheduler runs do not send twice.
- Escalation is refused unless delivery succeeded, the parent has not acknowledged, and the wait
  period (`FG_REPLY_WAIT_SECONDS`, default 2700) has ended.
- Storage errors and delivery errors are sanitized before saving/returning; tokens and private
  contact details are not logged.

## Storage testing

`LocalStateStore` is tested. `DynamoDBStateStore` (single table with `pk`/`sk`) is tested with a
mocked table. Set `FG_DYNAMODB_ENDPOINT` for LocalStack; see `infra/README.md`. LocalStack has
not been run in this environment. The Hindi wording in `render_alert` still needs review by a
native speaker.
