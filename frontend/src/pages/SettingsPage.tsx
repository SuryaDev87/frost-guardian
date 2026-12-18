import {
  Bell,
  Check,
  Languages,
  Moon,
  Play,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Snowflake,
  Sun,
} from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { LANGUAGE_OPTIONS, useI18n } from '../i18n'
import { useAppData } from '../state/AppDataContext'
import { useTheme } from '../state/ThemeContext'
import {
  Badge,
  Button,
  Card,
  PageHeader,
  SelectMenu,
  Toggle,
} from '../components/ui'
import {
  readPrefs,
  readProfile,
  writePrefs,
  writeProfile,
  type NotificationPrefs,
} from '../lib/prefs'
import {
  REMINDER_INTERVAL_HOURS,
  type DemoScenario,
  type NotificationFeed,
} from '../services/types'
import { dataAdapter } from '../services/adapter'
import { formatDateTime } from '../lib/format'
import { deliveryKey } from '../lib/labels'

function settingsIntervalKey(hours: number) {
  if (hours === 1) return 'reminders.interval.1h' as const
  if (hours === 6) return 'reminders.interval.6h' as const
  if (hours === 12) return 'reminders.interval.12h' as const
  if (hours === 24) return 'reminders.interval.24h' as const
  if (hours === 48) return 'reminders.interval.48h' as const
  return 'reminders.interval.week' as const
}

function settingsTypeKey(type: string) {
  if (type === 'frost_alert') return 'notifications.type.frost_alert' as const
  if (type === 'reminder') return 'notifications.type.reminder' as const
  if (type === 'test') return 'notifications.type.test' as const
  return null
}

export function SettingsPage() {
  const { t, language, setLanguage } = useI18n()
  const { isDemo, demoScenario, setDemoScenario, resetDemoFields, fields, refresh } =
    useAppData()
  const { theme, setTheme, snowfallEnabled, setSnowfallEnabled } = useTheme()
  const [name, setName] = useState(() => readProfile().name)
  const [profileSaved, setProfileSaved] = useState(false)
  const [prefs, setPrefs] = useState<NotificationPrefs>(readPrefs)
  const [prefsSaved, setPrefsSaved] = useState(false)
  const [resetDone, setResetDone] = useState(false)
  const [testFieldId, setTestFieldId] = useState(() => fields[0]?.field_id ?? '')
  const selectedTestFieldId = fields.some((field) => field.field_id === testFieldId)
    ? testFieldId
    : (fields[0]?.field_id ?? '')
  const [testInterval, setTestInterval] = useState('24')
  const [notificationFeed, setNotificationFeed] = useState<NotificationFeed>({
    available: false,
    notifications: [],
    count: 0,
    unreadCount: 0,
  })
  const [notificationError, setNotificationError] = useState<string | null>(null)
  const [notificationStatus, setNotificationStatus] = useState<string | null>(null)
  const [notificationAction, setNotificationAction] = useState<string | null>(null)
  const [feedRevision, setFeedRevision] = useState(0)

  useEffect(() => {
    let cancelled = false
    dataAdapter
      .listNotifications()
      .then((feed) => {
        if (!cancelled) {
          setNotificationFeed(feed)
          setNotificationError(null)
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setNotificationFeed({ available: false, notifications: [], count: 0, unreadCount: 0 })
          setNotificationError(err instanceof Error ? err.message : t('common.errorBody'))
        }
      })
    return () => {
      cancelled = true
    }
  }, [feedRevision, t])

  async function sendTestNotification() {
    setNotificationAction('test')
    setNotificationError(null)
    setNotificationStatus(null)
    try {
      const field = fields.find((item) => item.field_id === selectedTestFieldId)
      await dataAdapter.sendTestNotification(field?.field_id, field?.name)
      setNotificationStatus(t('notifications.testSent'))
      setFeedRevision((value) => value + 1)
      refresh()
    } catch (err) {
      setNotificationError(err instanceof Error ? err.message : t('notifications.error'))
    } finally {
      setNotificationAction(null)
    }
  }

  async function createReminderForField() {
    if (!selectedTestFieldId) return
    setNotificationAction('reminder')
    setNotificationError(null)
    setNotificationStatus(null)
    try {
      await dataAdapter.createReminder(selectedTestFieldId, Number(testInterval))
      setNotificationStatus(t('reminders.saved'))
    } catch (err) {
      setNotificationError(err instanceof Error ? err.message : t('reminders.error'))
    } finally {
      setNotificationAction(null)
    }
  }

  async function runDueRemindersNow() {
    setNotificationAction('run')
    setNotificationError(null)
    setNotificationStatus(null)
    try {
      const result = await dataAdapter.runDueReminders()
      setNotificationStatus(
        t('notifications.runDueResult', { count: String(result.count ?? result.events.length) }),
      )
      setFeedRevision((value) => value + 1)
      refresh()
    } catch (err) {
      const message = err instanceof Error ? err.message : t('notifications.error')
      setNotificationError(
        /disabled/i.test(message) ? t('notifications.runDueDisabled') : message,
      )
    } finally {
      setNotificationAction(null)
    }
  }

  async function acknowledgeNotification(notificationId: string) {
    setNotificationAction(notificationId)
    setNotificationError(null)
    try {
      await dataAdapter.acknowledgeNotification(notificationId)
      setFeedRevision((value) => value + 1)
      refresh()
    } catch (err) {
      setNotificationError(err instanceof Error ? err.message : t('notifications.ackError'))
    } finally {
      setNotificationAction(null)
    }
  }

  function saveProfile(event: FormEvent) {
    event.preventDefault()
    writeProfile(name.trim())
    setProfileSaved(true)
    window.setTimeout(() => setProfileSaved(false), 2500)
  }

  function savePrefs() {
    writePrefs(prefs)
    setPrefsSaved(true)
    window.setTimeout(() => setPrefsSaved(false), 2500)
  }

  function handleReset() {
    resetDemoFields()
    setResetDone(true)
    window.setTimeout(() => setResetDone(false), 2500)
  }

  const scenarios: DemoScenario[] = ['frost', 'mild', 'borderline']

  return (
    <div>
      <PageHeader title={t('settings.title')} subtitle={t('settings.subtitle')} />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card snowCap="top-left" className="p-5">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <Languages size={19} className="text-forest-700" aria-hidden="true" />
            {t('settings.languageTitle')}
          </h2>
          <p className="mt-0.5 text-sm text-muted">{t('settings.languageSub')}</p>
          <div className="mt-4">
            <SelectMenu
              id="settings-language"
              value={language}
              ariaLabel={t('settings.languageTitle')}
              onChange={(next) => setLanguage(next)}
              options={LANGUAGE_OPTIONS.map((item) => ({
                value: item.code,
                label: item.nativeName,
                sublabel: item.englishName !== item.nativeName ? item.englishName : undefined,
              }))}
            />
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {LANGUAGE_OPTIONS.map((item) => (
              <button
                key={item.code}
                type="button"
                onClick={() => setLanguage(item.code)}
                aria-pressed={language === item.code}
                className={`cursor-pointer rounded-xl border px-2.5 py-1.5 text-xs font-bold transition-all duration-150 active:scale-95 ${
                  language === item.code
                    ? 'border-[#145333] bg-[#145333] text-white shadow-xs'
                    : 'border-cream-300 bg-surface text-charcoal hover:border-forest-400 hover:bg-forest-50'
                }`}
              >
                {item.nativeName}
              </button>
            ))}
          </div>
          <div className="mt-4 rounded-2xl bg-cream-100 p-3.5 text-xs text-muted">
            {t('settings.dataMode')}:{' '}
            <Badge tone={isDemo ? 'amber' : 'green'}>
              {isDemo ? t('settings.dataModeDemo') : t('settings.dataModeApi')}
            </Badge>
          </div>
        </Card>

        <Card snowCap="top-right" className="p-5">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            {theme === 'dark' ? (
              <Moon size={19} className="text-sky-600" aria-hidden="true" />
            ) : (
              <Sun size={19} className="text-amber-500" aria-hidden="true" />
            )}
            {t('theme.title')}
          </h2>
          <p className="mt-0.5 text-sm text-muted">{t('theme.sub')}</p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={(event) => setTheme('light', event)}
              aria-pressed={theme === 'light'}
              className={`flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 text-sm font-bold transition-all duration-200 active:scale-[0.98] ${
                theme === 'light'
                  ? 'border-[#145333] bg-[#145333] text-white shadow-soft'
                  : 'border-cream-300 bg-surface text-charcoal hover:border-amber-500/60 hover:bg-amber-50'
              }`}
            >
              <Sun size={16} aria-hidden="true" />
              {t('theme.light')}
            </button>
            <button
              type="button"
              onClick={(event) => setTheme('dark', event)}
              aria-pressed={theme === 'dark'}
              className={`flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 text-sm font-bold transition-all duration-200 active:scale-[0.98] ${
                theme === 'dark'
                  ? 'border-sky-500 bg-[#1971a4] text-white shadow-soft'
                  : 'border-cream-300 bg-surface text-charcoal hover:border-sky-500/60 hover:bg-sky-50'
              }`}
            >
              <Moon size={16} aria-hidden="true" />
              {t('theme.dark')}
            </button>
          </div>

          <div className="mt-4 border-t border-cream-300/80 pt-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-muted">
              <Snowflake size={14} className="text-sky-600" aria-hidden="true" />
              <span>{t('theme.snowfallSub')}</span>
            </div>
            <div className="mt-1.5">
              <Toggle
                label={t('theme.snowfall')}
                checked={snowfallEnabled}
                onChange={setSnowfallEnabled}
              />
            </div>
          </div>
        </Card>

        <Card snowCap="short" className="p-5">
          <h2 className="text-lg font-bold">{t('settings.profileTitle')}</h2>
          <form onSubmit={saveProfile} className="mt-3">
            <label className="fg-label" htmlFor="profile-name">
              {t('settings.profileName')}
            </label>
            <input
              id="profile-name"
              className="fg-input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              aria-describedby="profile-name-help"
            />
            <p id="profile-name-help" className="fg-help">
              {t('settings.profileNameHelp')}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button type="submit" variant="secondary">
                <Save size={16} aria-hidden="true" />
                {t('common.save')}
              </Button>
              {profileSaved ? (
                <span role="status" className="text-sm font-semibold text-forest-700">
                  {t('common.saved')}
                </span>
              ) : null}
            </div>
          </form>
        </Card>

        <Card snowCap="short-2" className="p-5">
          <h2 className="text-lg font-bold">{t('settings.prefsTitle')}</h2>
          <p className="mt-0.5 text-sm text-muted">{t('settings.prefsSub')}</p>
          <div className="mt-3 divide-y divide-cream-200">
            <Toggle
              label={t('settings.prefsFrost')}
              checked={prefs.frostWarnings}
              onChange={(value) => setPrefs({ ...prefs, frostWarnings: value })}
            />
            <Toggle
              label={t('settings.prefsRecheck')}
              checked={prefs.recheckReminders}
              onChange={(value) => setPrefs({ ...prefs, recheckReminders: value })}
            />
            <Toggle
              label={t('settings.prefsFamily')}
              checked={prefs.familyUpdates}
              onChange={(value) => setPrefs({ ...prefs, familyUpdates: value })}
            />
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button onClick={savePrefs}>
              <Save size={16} aria-hidden="true" />
              {t('common.save')}
            </Button>
            {prefsSaved ? (
              <span role="status" className="text-sm font-semibold text-forest-700">
                {t('common.saved')}
              </span>
            ) : null}
          </div>
        </Card>

        <Card snowCap="short-2" className="p-5 lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-bold">
                <Bell size={19} className="text-amber-600" aria-hidden="true" />
                {t('notifications.testTitle')}
              </h2>
              <p className="mt-0.5 text-sm text-muted">{t('notifications.testSub')}</p>
            </div>
            {notificationFeed.unreadCount > 0 ? (
              <Badge tone="amber">
                {t('notifications.unread', { count: String(notificationFeed.unreadCount) })}
              </Badge>
            ) : null}
          </div>

          {fields.length === 0 ? (
            <p className="mt-3 text-sm text-muted">{t('notifications.noFields')}</p>
          ) : (
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <div>
                <label className="fg-label" htmlFor="notification-field">
                  {t('notifications.createReminder')}
                </label>
                <SelectMenu
                  id="notification-field"
                  value={selectedTestFieldId}
                  ariaLabel={t('notifications.field')}
                  onChange={setTestFieldId}
                  options={fields.map((field) => ({
                    value: field.field_id,
                    label: field.name,
                  }))}
                />
              </div>
              <div>
                <label className="fg-label" htmlFor="notification-interval">
                  {t('reminders.interval')}
                </label>
                <SelectMenu
                  id="notification-interval"
                  value={testInterval}
                  ariaLabel={t('reminders.interval')}
                  onChange={setTestInterval}
                  options={REMINDER_INTERVAL_HOURS.map((hours) => ({
                    value: String(hours),
                    label: t(settingsIntervalKey(hours)),
                  }))}
                />
              </div>
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              variant="secondary"
              disabled={notificationAction !== null}
              onClick={sendTestNotification}
            >
              <Send size={15} aria-hidden="true" />
              {notificationAction === 'test'
                ? t('notifications.sendingTest')
                : t('notifications.sendTest')}
            </Button>
            <Button
              variant="secondary"
              disabled={notificationAction !== null || !selectedTestFieldId}
              onClick={createReminderForField}
            >
              <Bell size={15} aria-hidden="true" />
              {notificationAction === 'reminder'
                ? t('reminders.saving')
                : t('notifications.createReminder')}
            </Button>
            <Button
              disabled={notificationAction !== null}
              onClick={runDueRemindersNow}
            >
              <Play size={15} aria-hidden="true" />
              {notificationAction === 'run'
                ? t('notifications.runningDue')
                : t('notifications.runDue')}
            </Button>
          </div>

          {notificationStatus ? (
            <p role="status" className="mt-3 text-sm font-semibold text-forest-700">
              {notificationStatus}
            </p>
          ) : null}
          {notificationError ? (
            <p
              role="alert"
              className="mt-3 rounded-2xl border border-danger-100 bg-danger-50 p-3.5 text-sm font-semibold text-danger-700"
            >
              {notificationError}
            </p>
          ) : null}

          <h3 className="mt-5 text-sm font-bold">{t('notifications.title')}</h3>
          {notificationFeed.notifications.length === 0 ? (
            <p className="mt-2 text-sm text-muted">{t('notifications.empty')}</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {notificationFeed.notifications.map((note) => {
                const fieldName =
                  note.field_name ??
                  fields.find((field) => field.field_id === note.field_id)?.name ??
                  note.field_id ??
                  '—'
                return (
                  <li
                    key={note.id}
                    className="rounded-2xl border border-cream-300 bg-cream-50 p-3.5 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={note.acknowledgement === 'awaiting' ? 'amber' : 'green'}>
                          {settingsTypeKey(note.type) ? t(settingsTypeKey(note.type)!) : note.type}
                        </Badge>
                        <span className="font-semibold">{fieldName}</span>
                        <span className="text-xs text-muted">
                          {formatDateTime(note.created_at, language)}
                        </span>
                      </div>
                      <Badge tone={note.acknowledgement === 'awaiting' ? 'amber' : 'green'}>
                        {note.acknowledgement === 'awaiting'
                          ? t('notifications.pending')
                          : t('notifications.acknowledged')}
                      </Badge>
                    </div>
                    <p className="mt-1.5 font-semibold">{note.title}</p>
                    <p className="mt-0.5 whitespace-pre-line text-muted">{note.message}</p>
                    <p className="mt-1 text-xs text-muted">
                      {note.delivery === 'in_app'
                        ? t('notifications.delivery.in_app')
                        : note.delivery === 'simulated_outbox'
                          ? t('notifications.delivery.simulated_outbox')
                          : t(deliveryKey(note.delivery))}
                    </p>
                    {note.acknowledgement === 'awaiting' ? (
                      <div className="mt-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={notificationAction === note.id}
                          onClick={() => acknowledgeNotification(note.id)}
                        >
                          <Check size={14} aria-hidden="true" />
                          {t('notifications.ack')}
                        </Button>
                      </div>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          )}
        </Card>

        {isDemo ? (
          <Card snowCap="long-3" className="p-5">
            <h2 className="text-lg font-bold">{t('settings.demoTitle')}</h2>
            <p className="mt-0.5 text-sm text-muted">{t('settings.demoSub')}</p>
            <label className="fg-label mt-4" htmlFor="settings-scenario">
              {t('settings.demoScenario')}
            </label>
            <SelectMenu
              id="settings-scenario"
              value={demoScenario}
              ariaLabel={t('settings.demoScenario')}
              onChange={(value) => setDemoScenario(value as DemoScenario)}
              options={scenarios.map((scenario) => ({
                value: scenario,
                label: t(`demo.scenario.${scenario}` as const),
              }))}
            />
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button variant="secondary" onClick={handleReset}>
                <RotateCcw size={16} aria-hidden="true" />
                {t('settings.demoReset')}
              </Button>
              {resetDone ? (
                <span role="status" className="text-sm font-semibold text-forest-700">
                  {t('settings.demoResetDone')}
                </span>
              ) : null}
            </div>
          </Card>
        ) : null}

        <Card snowCap="long" className="p-5" id="privacy">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <ShieldCheck size={19} className="text-forest-700" aria-hidden="true" />
            {t('settings.privacyTitle')}
          </h2>
          <p className="mt-2 text-sm text-muted">{t('settings.privacyBody')}</p>
        </Card>

        <Card snowCap="short-3" className="p-5">
          <h2 className="text-lg font-bold">{t('settings.helpTitle')}</h2>
          <p className="mt-2 text-sm text-muted">{t('settings.helpBody')}</p>
        </Card>

        <Card snowCap="long-2" className="p-5">
          <h2 className="text-lg font-bold">{t('settings.aboutTitle')}</h2>
          <p className="mt-2 text-sm text-muted">{t('settings.aboutBody')}</p>
        </Card>
      </div>
    </div>
  )
}
