import { HeartHandshake, Phone, Save, Users } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../i18n'
import { useAppData } from '../state/AppDataContext'
import {
  Button,
  buttonStyles,
  Card,
  Checkbox,
  EmptyState,
  LoadingBlock,
  PageHeader,
} from '../components/ui'
import { ackKey, escalationKey } from '../lib/labels'
import { readContacts, readPrefs, writeContacts, writePrefs, type NotificationPrefs } from '../lib/prefs'
import { dataAdapter } from '../services/adapter'

export function FamilyPage() {
  const { t } = useI18n()
  const { selectedField, fields, loadingFields, isDemo, alerts, refresh } = useAppData()
  const [phone, setPhone] = useState(() => {
    if (!selectedField) return ''
    return readContacts()[selectedField.field_id]?.phone ?? selectedField.contact_phone ?? ''
  })
  const [saved, setSaved] = useState(false)
  const [phoneError, setPhoneError] = useState<string | null>(null)
  const [savingPhone, setSavingPhone] = useState(false)
  const [prefs, setPrefs] = useState<NotificationPrefs>(readPrefs)
  const [prefsSaved, setPrefsSaved] = useState(false)

  if (loadingFields) return <LoadingBlock label={t('common.loading')} />

  if (fields.length === 0 || !selectedField) {
    return (
      <EmptyState
        icon={<Users size={24} aria-hidden="true" />}
        title={t('family.emptyTitle')}
        body={t('family.emptyBody')}
        action={
          <Link to="/fields" className={buttonStyles('primary', 'lg')}>
            {t('fields.add')}
          </Link>
        }
      />
    )
  }

  async function savePhone(event: FormEvent) {
    event.preventDefault()
    if (!selectedField) return
    setSavingPhone(true)
    setPhoneError(null)
    try {
      await dataAdapter.updateField(selectedField.field_id, {
        contact_phone: phone.trim(),
      })
      const contacts = readContacts()
      contacts[selectedField.field_id] = { phone: phone.trim() }
      writeContacts(contacts)
      refresh()
      setSaved(true)
      window.setTimeout(() => setSaved(false), 2500)
    } catch (err) {
      setPhoneError(err instanceof Error ? err.message : t('common.errorBody'))
    } finally {
      setSavingPhone(false)
    }
  }

  function savePrefs() {
    writePrefs(prefs)
    setPrefsSaved(true)
    window.setTimeout(() => setPrefsSaved(false), 2500)
  }

  const latestAlert = alerts.alerts.find(
    (alert) => alert.field_id === selectedField.field_id,
  )

  return (
    <div>
      <PageHeader title={t('family.title')} subtitle={t('family.subtitle')} />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card snowCap="top-left-long" className="p-5">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <Users size={19} className="text-forest-700" aria-hidden="true" />
            {t('family.primaryTitle')}
          </h2>
          <dl className="mt-4 space-y-4 rounded-2xl bg-cream-100 p-4 text-sm">
            <div>
              <dt className="text-xs font-semibold text-muted">{t('family.parent')}</dt>
              <dd className="mt-0.5 text-base font-bold">{selectedField.parent_name}</dd>
              <dd className="text-xs text-muted">
                {t('family.telegram')}: {selectedField.parent_chat_id || t('family.telegramNone')}
              </dd>
            </div>
            <div className="border-t border-cream-300 pt-4">
              <dt className="text-xs font-semibold text-muted">{t('family.child')}</dt>
              <dd className="mt-0.5 text-base font-bold">{selectedField.child_name}</dd>
              <dd className="text-xs text-muted">
                {t('family.telegram')}: {selectedField.child_chat_id || t('family.telegramNone')}
              </dd>
            </div>
            <div className="border-t border-cream-300 pt-4">
              <dt className="text-xs font-semibold text-muted">{t('family.phone')}</dt>
              <dd className="mt-0.5 flex items-center gap-1.5 font-semibold">
                <Phone size={15} aria-hidden="true" />
                {phone || t('family.phoneNone')}
              </dd>
            </div>
          </dl>

          <form onSubmit={savePhone} className="mt-4">
            <label className="fg-label" htmlFor="family-phone">
              {t('family.phoneEdit')}
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="family-phone"
                className="fg-input"
                inputMode="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
              />
              <Button
                type="submit"
                variant="secondary"
                className="shrink-0"
                disabled={savingPhone}
              >
                <Save size={16} aria-hidden="true" />
                {t('common.save')}
              </Button>
            </div>
            {saved ? (
              <p role="status" className="mt-2 text-sm font-semibold text-forest-700">
                {t('common.saved')}
              </p>
            ) : null}
            {phoneError ? (
              <p role="alert" className="mt-2 text-sm font-semibold text-danger-700">
                {phoneError}
              </p>
            ) : null}
          </form>
        </Card>

        <div className="space-y-5">
          <Card snowCap="top-right" className="p-5">
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <HeartHandshake size={19} className="text-forest-700" aria-hidden="true" />
              {t('family.ackTitle')}
            </h2>
            <div className="mt-3 rounded-2xl bg-cream-100 p-4">
              <p className="text-xs font-semibold text-muted">{t('family.ackStatus')}</p>
              <p className="mt-1 text-base font-bold">
                {latestAlert
                  ? t(ackKey(latestAlert.acknowledgement))
                  : isDemo
                    ? t('alerts.ack.awaiting')
                    : t('family.ackNoAlert')}
              </p>
              {latestAlert ? (
                <p className="mt-1 text-sm font-semibold">
                  {t('alerts.escalation')}: {t(escalationKey(latestAlert.escalation))}
                </p>
              ) : null}
              <p className="mt-1 text-sm text-muted">
                {isDemo ? t('family.ackSimulated') : t('family.ackLive')}
              </p>
            </div>
          </Card>

          <Card snowCap="short-2" className="p-5">
            <h2 className="text-lg font-bold">{t('family.howTitle')}</h2>
            <ol className="mt-3 space-y-2.5 text-sm">
              {(['family.howStep1', 'family.howStep2', 'family.howStep3'] as const).map(
                (key, index) => (
                  <li key={key} className="flex items-start gap-2.5">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-forest-100 text-xs font-bold text-forest-800">
                      {index + 1}
                    </span>
                    <span>{t(key)}</span>
                  </li>
                ),
              )}
            </ol>
            <p className="mt-3 rounded-2xl bg-cream-100 p-3.5 text-xs text-muted">
              {t('family.howNote')}
            </p>
          </Card>
        </div>

        <Card snowCap="long" className="p-5 lg:col-span-2">
          <h2 className="text-lg font-bold">{t('family.prefsTitle')}</h2>
          <p className="mt-0.5 text-sm text-muted">{t('family.prefsSub')}</p>
          <div className="mt-3 divide-y divide-cream-200">
            <Checkbox
              label={t('family.prefsAlerts')}
              checked={prefs.frostWarnings}
              onChange={(value) => setPrefs({ ...prefs, frostWarnings: value })}
            />
            <Checkbox
              label={t('family.prefsReminders')}
              checked={prefs.recheckReminders}
              onChange={(value) => setPrefs({ ...prefs, recheckReminders: value })}
            />
            <Checkbox
              label={t('family.prefsAck')}
              checked={prefs.confirmWarnings}
              onChange={(value) => setPrefs({ ...prefs, confirmWarnings: value })}
            />
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button onClick={savePrefs}>
              <Save size={16} aria-hidden="true" />
              {t('family.save')}
            </Button>
            {prefsSaved ? (
              <span role="status" className="text-sm font-semibold text-forest-700">
                {t('common.saved')}
              </span>
            ) : null}
          </div>
        </Card>
      </div>
    </div>
  )
}
