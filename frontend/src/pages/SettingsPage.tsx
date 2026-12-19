import {
  AlertTriangle,
  Bell,
  Camera,
  Languages,
  LogOut,
  Moon,
  Play,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Snowflake,
  Sun,
  Trash2,
} from 'lucide-react'
import { useState, type ChangeEvent, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { LANGUAGE_OPTIONS, useI18n } from '../i18n'
import { useAppData } from '../state/AppDataContext'
import { useOptionalAuth } from '../state/AuthContext'
import { useTheme } from '../state/ThemeContext'
import { authApi } from '../services/http'
import { resizeAvatarFile, UserAvatar } from '../components/UserAvatar'
import {
  Badge,
  Button,
  Card,
  ErrorNotice,
  Modal,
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
import { REMINDER_INTERVAL_HOURS, type DemoScenario } from '../services/types'
import { dataAdapter } from '../services/adapter'

function settingsIntervalKey(hours: number) {
  if (hours === 1) return 'reminders.interval.1h' as const
  if (hours === 6) return 'reminders.interval.6h' as const
  if (hours === 12) return 'reminders.interval.12h' as const
  if (hours === 24) return 'reminders.interval.24h' as const
  if (hours === 48) return 'reminders.interval.48h' as const
  return 'reminders.interval.week' as const
}

export function SettingsPage() {
  const { t, language, setLanguage } = useI18n()
  const {
    isDemo,
    demoScenario,
    setDemoScenario,
    resetDemoFields,
    fields,
    refresh,
  } = useAppData()
  const auth = useOptionalAuth()
  const navigate = useNavigate()
  const { theme, setTheme, snowfallEnabled, setSnowfallEnabled } = useTheme()
  const [name, setName] = useState(() => auth?.user?.name ?? readProfile().name)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(
    () => auth?.user?.avatar_url ?? readProfile().avatarUrl ?? null,
  )
  const [avatarError, setAvatarError] = useState<string | null>(null)
  const [profileSaved, setProfileSaved] = useState(false)
  const [deleteModalOpen, setDeleteModalOpen] = useState(false)
  const [deletingAccount, setDeletingAccount] = useState(false)
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(null)
  const [prefs, setPrefs] = useState<NotificationPrefs>(readPrefs)
  const [prefsSaved, setPrefsSaved] = useState(false)
  const [resetDone, setResetDone] = useState(false)
  const [testFieldId, setTestFieldId] = useState(() => fields[0]?.field_id ?? '')
  const selectedTestFieldId = fields.some((field) => field.field_id === testFieldId)
    ? testFieldId
    : (fields[0]?.field_id ?? '')
  const [testInterval, setTestInterval] = useState('24')
  const [testReminderNote, setTestReminderNote] = useState('')
  const [notificationError, setNotificationError] = useState<string | null>(null)
  const [notificationStatus, setNotificationStatus] = useState<string | null>(null)
  const [notificationAction, setNotificationAction] = useState<string | null>(null)

  async function sendTestNotification() {
    setNotificationAction('test')
    setNotificationError(null)
    setNotificationStatus(null)
    try {
      const field = fields.find((item) => item.field_id === selectedTestFieldId)
      await dataAdapter.sendTestNotification(field?.field_id, field?.name)
      setNotificationStatus(t('notifications.testSent'))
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
      await dataAdapter.createReminder(selectedTestFieldId, Number(testInterval), testReminderNote)
      setNotificationStatus(t('reminders.saved'))
    } catch (err) {
      setNotificationError(err instanceof Error ? err.message : t('reminders.error'))
    } finally {
      setNotificationAction(null)
    }
  }

  async function triggerDevFrostAlert() {
    setNotificationAction('alert')
    setNotificationError(null)
    setNotificationStatus(null)
    try {
      const field = fields.find((item) => item.field_id === selectedTestFieldId)
      await dataAdapter.sendTestAlert(field)
      setNotificationStatus(t('notifications.testAlertSent'))
      refresh()
    } catch (err) {
      setNotificationError(err instanceof Error ? err.message : t('notifications.error'))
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

  async function handleAvatarChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setAvatarError(null)
    try {
      const resized = await resizeAvatarFile(file)
      setAvatarUrl(resized)
      writeProfile(name.trim(), resized)
      if (auth?.user) {
        const updated = await authApi.updateProfile({ avatar_url: resized })
        auth.setAuthUser(updated)
      }
      setProfileSaved(true)
      window.setTimeout(() => setProfileSaved(false), 2500)
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : t('settings.avatarError'))
    }
  }

  async function handleAvatarRemove() {
    setAvatarError(null)
    setAvatarUrl(null)
    writeProfile(name.trim(), null)
    if (auth?.user) {
      try {
        const updated = await authApi.updateProfile({ avatar_url: null })
        auth.setAuthUser(updated)
      } catch (err) {
        setAvatarError(err instanceof Error ? err.message : t('settings.avatarError'))
      }
    }
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault()
    const clean = name.trim()
    writeProfile(clean, avatarUrl)
    if (auth?.user && clean.length >= 2) {
      try {
        const updated = await authApi.updateProfile({
          name: clean,
          preferred_language: language,
          avatar_url: avatarUrl,
        })
        auth.setAuthUser(updated)
      } catch {
        // Keep local profile updated even if offline.
      }
    }
    setProfileSaved(true)
    window.setTimeout(() => setProfileSaved(false), 2500)
  }

  async function handleDeleteAccount() {
    if (!auth) return
    setDeletingAccount(true)
    setDeleteAccountError(null)
    try {
      await auth.deleteAccount()
      setDeleteModalOpen(false)
      navigate('/login')
    } catch (err) {
      setDeleteAccountError(
        err instanceof Error ? err.message : t('settings.deleteAccountError'),
      )
    } finally {
      setDeletingAccount(false)
    }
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
          <div className="mt-3 flex flex-wrap items-center gap-4">
            <UserAvatar
              name={name || auth?.user?.name || 'Farmer'}
              avatarUrl={avatarUrl}
              size="xl"
            />
            <div className="min-w-0 flex-1 space-y-2">
              {auth?.user ? (
                <div className="text-xs text-muted">
                  <p className="font-semibold text-charcoal">
                    {t('auth.signedInAs', { name: auth.user.name })}
                  </p>
                  <p className="mt-0.5">{auth.user.email} · {auth.user.mobile}</p>
                </div>
              ) : null}
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-cream-300 bg-surface px-3 py-1.5 text-xs font-semibold text-charcoal shadow-xs transition-colors hover:border-forest-400 hover:bg-forest-50">
                  <Camera size={14} aria-hidden="true" />
                  <span>{t('settings.avatarUpload')}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={handleAvatarChange}
                  />
                </label>
                {avatarUrl ? (
                  <button
                    type="button"
                    onClick={handleAvatarRemove}
                    className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-xl border border-cream-300 bg-surface px-2.5 py-1.5 text-xs font-semibold text-danger-700 transition-colors hover:border-danger-300 hover:bg-danger-50"
                  >
                    <Trash2 size={13} aria-hidden="true" />
                    {t('settings.avatarRemove')}
                  </button>
                ) : null}
              </div>
              <p className="text-[11px] text-muted">{t('settings.avatarHint')}</p>
            </div>
          </div>
          {avatarError ? (
            <p role="alert" className="mt-2 text-xs font-semibold text-danger-700">
              {avatarError}
            </p>
          ) : null}
          <form onSubmit={saveProfile} className="mt-4">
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
              {auth?.user ? (
                <Button type="button" variant="ghost" onClick={auth.signOut}>
                  <LogOut size={16} aria-hidden="true" />
                  {t('auth.logout')}
                </Button>
              ) : null}
              {profileSaved ? (
                <span role="status" className="text-sm font-semibold text-forest-700">
                  {t('common.saved')}
                </span>
              ) : null}
            </div>
          </form>
          {auth?.user ? (
            <div className="mt-5 border-t border-cream-300/80 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-danger-700">
                    {t('settings.deleteAccountTitle')}
                  </p>
                  <p className="text-xs text-muted">{t('settings.deleteAccountSub')}</p>
                </div>
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    setDeleteAccountError(null)
                    setDeleteModalOpen(true)
                  }}
                >
                  <Trash2 size={14} aria-hidden="true" />
                  {t('settings.deleteAccountButton')}
                </Button>
              </div>
            </div>
          ) : null}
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
          </div>

          {fields.length === 0 ? (
            <p className="mt-3 text-sm text-muted">{t('notifications.noFields')}</p>
          ) : (
            <div className="mt-4 grid gap-3 md:grid-cols-3">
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
              <div>
                <label className="fg-label" htmlFor="notification-reminder-note">
                  {t('reminders.noteLabel')}
                </label>
                <input
                  id="notification-reminder-note"
                  className="fg-input"
                  maxLength={300}
                  value={testReminderNote}
                  onChange={(event) => setTestReminderNote(event.target.value)}
                  placeholder={t('reminders.notePlaceholder')}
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
              disabled={notificationAction !== null}
              onClick={triggerDevFrostAlert}
            >
              <AlertTriangle size={15} aria-hidden="true" />
              {notificationAction === 'alert'
                ? t('notifications.sendingTestAlert')
                : t('notifications.sendTestAlert')}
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

      <Modal
        open={deleteModalOpen}
        title={t('settings.deleteAccountConfirmTitle')}
        onClose={() => !deletingAccount && setDeleteModalOpen(false)}
      >
        <div className="space-y-4">
          <p className="text-sm text-charcoal">{t('settings.deleteAccountConfirmBody')}</p>
          {deleteAccountError ? (
            <ErrorNotice
              title={t('settings.deleteAccountError')}
              message={deleteAccountError}
              retryLabel={t('common.close')}
              onRetry={() => setDeleteAccountError(null)}
            />
          ) : null}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button
              variant="secondary"
              disabled={deletingAccount}
              onClick={() => setDeleteModalOpen(false)}
            >
              {t('common.cancel')}
            </Button>
            <Button variant="danger" disabled={deletingAccount} onClick={handleDeleteAccount}>
              <Trash2 size={16} aria-hidden="true" />
              {deletingAccount
                ? t('settings.deletingAccount')
                : t('settings.deleteAccountButton')}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
