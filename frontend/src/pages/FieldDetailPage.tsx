import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Bot,
  Check,
  Clock,
  Pencil,
  Phone,
  Sprout,
  Trash2,
  Users,
} from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useI18n } from '../i18n'
import { useAppData } from '../state/AppDataContext'
import { FieldLocationLabel } from '../components/LocationPicker'
import { StatusBanner } from '../components/StatusBanner'
import { ForecastChart } from '../components/ForecastChart'
import { AiExplanationBox } from '../components/AiExplanationBox'
import {
  Badge,
  Button,
  buttonStyles,
  Card,
  EmptyState,
  ErrorNotice,
  LoadingBlock,
  Modal,
  PageHeader,
  SelectMenu,
} from '../components/ui'
import { dataAdapter } from '../services/adapter'
import {
  CROP_STAGES,
  REMINDER_INTERVAL_HOURS,
  type AiExplanation,
  type Evaluation,
  type Forecast,
  type NotificationFeed,
  type Reminder,
} from '../services/types'
import { actionKey, riskLevelFromDecision } from '../lib/risk'
import { formatDateTime, formatTemp } from '../lib/format'
import {
  cropLabel,
  deliveryKey,
  formatNotificationContent,
  localizedRecommendations,
  localizeRiskReason,
  riskLevelLabel,
  stageLabel,
} from '../lib/labels'

function intervalLabelKey(hours: number) {
  if (hours === 1) return 'reminders.interval.1h' as const
  if (hours === 6) return 'reminders.interval.6h' as const
  if (hours === 12) return 'reminders.interval.12h' as const
  if (hours === 24) return 'reminders.interval.24h' as const
  if (hours === 48) return 'reminders.interval.48h' as const
  return 'reminders.interval.week' as const
}

function notificationTypeKey(type: string) {
  if (type === 'frost_alert') return 'notifications.type.frost_alert' as const
  if (type === 'reminder') return 'notifications.type.reminder' as const
  if (type === 'escalation') return 'notifications.type.escalation' as const
  if (type === 'test') return 'notifications.type.test' as const
  return null
}

interface EditForm {
  name: string
  crop: string
  stage: string
  lat: string
  lon: string
  location_name: string
  parent_name: string
  child_name: string
  contact_phone: string
  child_phone: string
  whatsapp_consent: boolean
}

export function FieldDetailPage() {
  const { fieldId = '' } = useParams()
  const navigate = useNavigate()
  const { t, language } = useI18n()
  const {
    fields,
    loadingFields,
    error,
    refresh,
    markAlertsRead,
    updateField,
    deleteField,
    demoScenario,
  } = useAppData()
  const field = fields.find((item) => item.field_id === fieldId) ?? null
  const [forecast, setForecast] = useState<Forecast | null>(null)
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [editForm, setEditForm] = useState<EditForm | null>(null)
  const [editError, setEditError] = useState<string | null>(null)
  const [savingEdit, setSavingEdit] = useState(false)
  const [explanation, setExplanation] = useState<AiExplanation | null>(null)
  const [explaining, setExplaining] = useState(false)
  const [explainError, setExplainError] = useState<string | null>(null)
  const [reminder, setReminder] = useState<Reminder | null>(null)
  const [reminderInterval, setReminderInterval] = useState<number>(6)
  const [reminderMessage, setReminderMessage] = useState<string>('')
  const [reminderSaving, setReminderSaving] = useState(false)
  const [reminderError, setReminderError] = useState<string | null>(null)
  const [reminderStatus, setReminderStatus] = useState<string | null>(null)
  const [reminderRevision, setReminderRevision] = useState(0)
  const [notificationFeed, setNotificationFeed] = useState<NotificationFeed>({
    available: false,
    notifications: [],
    count: 0,
    unreadCount: 0,
  })
  const [notificationError, setNotificationError] = useState<string | null>(null)
  const [ackingNote, setAckingNote] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    // Clear previous field data so a field switch never shows stale weather or risk.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setForecast(null)
    setEvaluation(null)
    setExplanation(null)
    setExplainError(null)
    if (!field) {
      setLoading(false)
      return
    }
    setLoading(true)
    setLoadError(null)
    const scenario = dataAdapter.isDemo ? demoScenario : undefined
    dataAdapter
      .getForecast(field, scenario)
      .then(async (nextForecast) => {
        if (cancelled) return
        setForecast(nextForecast)
        const nextEvaluation = await dataAdapter.evaluateRisk(
          nextForecast,
          field.crop,
          field.stage,
          false,
          field.field_id,
        )
        if (!cancelled) setEvaluation(nextEvaluation)
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setForecast(null)
          setEvaluation(null)
          setLoadError(err instanceof Error ? err.message : t('common.errorBody'))
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [field, demoScenario, t])

  useEffect(() => {
    let cancelled = false
    if (!field) return
    dataAdapter
      .listReminders(field.field_id)
      .then((items) => {
        if (cancelled) return
        const active = items[0] ?? null
        setReminder(active)
        setReminderError(null)
        if (active) {
          setReminderInterval(active.interval_hours)
          setReminderMessage(active.message ?? '')
        } else {
          setReminderMessage('')
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setReminderError(err instanceof Error ? err.message : t('reminders.error'))
        }
      })
    dataAdapter
      .listNotifications(field.field_id)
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
  }, [field, demoScenario, reminderRevision, t])

  if (loadingFields && fields.length === 0) return <LoadingBlock label={t('common.loading')} />

  if (error && !field) {
    return (
      <ErrorNotice
        title={t('common.errorTitle')}
        message={error || t('common.errorBody')}
        retryLabel={t('common.retry')}
        onRetry={refresh}
      />
    )
  }

  if (!field) {
    return (
      <EmptyState
        icon={<Sprout size={24} aria-hidden="true" />}
        title={t('notFound.title')}
        body={t('notFound.body')}
        action={
          <Link to="/fields" className={buttonStyles('primary', 'lg')}>
            {t('fields.title')}
          </Link>
        }
      />
    )
  }

  const currentField = field
  const level = evaluation ? riskLevelFromDecision(evaluation.decision) : 'unknown'
  const recommendations = evaluation
    ? localizedRecommendations(evaluation.risk, language, t)
    : []

  function openEdit() {
    setEditError(null)
    setEditForm({
      name: currentField.name,
      crop: currentField.crop,
      stage: currentField.stage,
      lat: String(currentField.lat),
      lon: String(currentField.lon),
      location_name: currentField.location_name ?? '',
      parent_name: currentField.parent_name,
      child_name: currentField.child_name,
      contact_phone: currentField.contact_phone ?? '',
      child_phone: currentField.child_phone ?? '',
      whatsapp_consent: Boolean(currentField.whatsapp_consent),
    })
    setEditOpen(true)
  }

  async function handleEdit(event: FormEvent) {
    event.preventDefault()
    if (!editForm) return
    const lat = Number(editForm.lat)
    const lon = Number(editForm.lon)
    if (!editForm.name.trim() || !editForm.parent_name.trim() || !editForm.child_name.trim()) {
      setEditError(t('common.errorBody'))
      return
    }
    if (Number.isNaN(lat) || lat < -90 || lat > 90 || Number.isNaN(lon) || lon < -180 || lon > 180) {
      setEditError(`${t('fields.formLatError')} ${t('fields.formLonError')}`)
      return
    }
    setSavingEdit(true)
    setEditError(null)
    try {
      await updateField(currentField.field_id, {
        name: editForm.name.trim(),
        crop: editForm.crop,
        stage: editForm.stage,
        lat,
        lon,
        location_name: editForm.location_name.trim(),
        parent_name: editForm.parent_name.trim(),
        child_name: editForm.child_name.trim(),
        contact_phone: editForm.contact_phone.trim(),
        child_phone: editForm.child_phone.trim(),
        whatsapp_consent: editForm.whatsapp_consent,
      })
      setEditOpen(false)
    } catch (err) {
      setEditError(err instanceof Error ? err.message : t('common.errorBody'))
    } finally {
      setSavingEdit(false)
    }
  }

  async function explainWithAi() {
    setExplaining(true)
    setExplainError(null)
    try {
      const result = await dataAdapter.explainRisk(currentField.field_id, language)
      setExplanation(result)
    } catch (err) {
      setExplainError(err instanceof Error ? err.message : t('ai.explainError'))
    } finally {
      setExplaining(false)
    }
  }

  async function scheduleReminder() {
    if (!field) return
    setReminderSaving(true)
    setReminderError(null)
    setReminderStatus(null)
    try {
      await dataAdapter.createReminder(currentField.field_id, reminderInterval, reminderMessage)
      setReminderStatus(t('reminders.saved'))
      setReminderRevision((value) => value + 1)
    } catch (err) {
      setReminderError(err instanceof Error ? err.message : t('reminders.error'))
    } finally {
      setReminderSaving(false)
    }
  }

  async function cancelReminder() {
    if (!reminder) return
    setReminderSaving(true)
    setReminderError(null)
    setReminderStatus(null)
    try {
      await dataAdapter.cancelReminder(reminder.id)
      setReminder(null)
      setReminderStatus(t('reminders.cancelled'))
      setReminderRevision((value) => value + 1)
    } catch (err) {
      setReminderError(err instanceof Error ? err.message : t('reminders.error'))
    } finally {
      setReminderSaving(false)
    }
  }

  async function acknowledgeNotification(notificationId: string) {
    setAckingNote(notificationId)
    setNotificationError(null)
    try {
      await dataAdapter.acknowledgeNotification(notificationId)
      setNotificationFeed((prev) => {
        const nextItems = prev.notifications.map((item) =>
          item.id === notificationId
            ? {
                ...item,
                acknowledgement_status: 'acknowledged',
                acknowledgement: 'confirmed' as const,
                acknowledged_at: new Date().toISOString(),
              }
            : item,
        )
        return {
          ...prev,
          notifications: nextItems,
          unreadCount: nextItems.filter((item) => item.acknowledgement === 'awaiting').length,
        }
      })
      markAlertsRead([notificationId])
      refresh()
    } catch (err) {
      setNotificationError(err instanceof Error ? err.message : t('notifications.ackError'))
    } finally {
      setAckingNote(null)
    }
  }

  async function handleDelete() {
    if (!field) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await deleteField(field.field_id)
      setConfirmDeleteOpen(false)
      navigate('/fields')
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : t('fields.deleteError'))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div>
      <Link
        to="/fields"
        className="mb-4 inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-forest-800 hover:underline"
      >
        <ArrowLeft size={16} aria-hidden="true" />
        {t('common.back')}
      </Link>

      <PageHeader
        title={field.name}
        subtitle={`${cropLabel(t, field.crop)} · ${stageLabel(t, field.stage)}`}
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="md" onClick={openEdit}>
              <Pencil size={15} aria-hidden="true" />
              {t('fields.edit')}
            </Button>
            <Link to="/forecast" className={buttonStyles('secondary', 'md')}>
              {t('fields.viewForecast')}
            </Link>
            <Link to="/alerts" className={buttonStyles('secondary', 'md')}>
              {t('fields.viewAlerts')}
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
            <Button
              variant="danger"
              size="md"
              onClick={() => {
                setDeleteError(null)
                setConfirmDeleteOpen(true)
              }}
            >
              <Trash2 size={15} aria-hidden="true" />
              {t('fields.delete')}
            </Button>
          </div>
        }
      />

      {loadError ? (
        <div className="mb-4">
          <ErrorNotice
            title={t('common.errorTitle')}
            message={loadError}
            retryLabel={t('common.retry')}
            onRetry={refresh}
          />
        </div>
      ) : null}

      {loading && !evaluation ? (
        <LoadingBlock label={t('common.loading')} />
      ) : (
        <div className="space-y-5">
          <StatusBanner level={level} />

          {!evaluation ? (
            <Card className="p-5">
              <p className="text-sm text-muted">{t('forecast.noForecast')}</p>
            </Card>
          ) : null}

          {evaluation && forecast ? (
            <>
              <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
                <Card snowCap="long" className="p-5">
                  <h2 className="text-lg font-bold">{t('fields.detailsTitle')}</h2>
                  <p className="mt-0.5 text-sm text-muted">{t('fields.detailsSub')}</p>
                  <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-xs font-semibold text-muted">{t('fields.crop')}</dt>
                      <dd className="mt-0.5 font-semibold">{cropLabel(t, field.crop)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold text-muted">{t('fields.stage')}</dt>
                      <dd className="mt-0.5 font-semibold">{stageLabel(t, field.stage)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold text-muted">{t('fields.location')}</dt>
                      <dd className="mt-0.5 font-semibold">
                        <FieldLocationLabel
                          lat={field.lat}
                          lon={field.lon}
                          locationName={field.location_name}
                        />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold text-muted">
                        {t('dashboard.cropThreshold')}
                      </dt>
                      <dd className="mt-0.5 font-semibold text-amber-600">
                        {formatTemp(evaluation.risk.critical_c)}
                        {evaluation.risk.provisional_threshold ? (
                          <Badge tone="amber" className="ml-2">
                            {t('common.provisional')}
                          </Badge>
                        ) : null}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold text-muted">{t('family.parent')}</dt>
                      <dd className="mt-0.5 flex items-center gap-1.5 font-semibold">
                        <Users size={15} aria-hidden="true" />
                        {field.parent_name}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold text-muted">{t('family.child')}</dt>
                      <dd className="mt-0.5 flex items-center gap-1.5 font-semibold">
                        <Users size={15} aria-hidden="true" />
                        {field.child_name}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold text-muted">{t('family.phone')}</dt>
                      <dd className="mt-0.5 flex items-center gap-1.5 font-semibold">
                        <Phone size={15} aria-hidden="true" />
                        {field.contact_phone || t('family.phoneNone')}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold text-muted">
                        {t('family.whatsapp')}
                      </dt>
                      <dd className="mt-0.5 font-semibold">{t('family.whatsappOn')}</dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold text-muted">{t('forecast.freshness')}</dt>
                      <dd className="mt-0.5 font-semibold">
                        {dataAdapter.isDemo ? t('forecast.sourceDetail.demo') : forecast.source}
                      </dd>
                    </div>
                    {forecast.fetched_at ? (
                      <div>
                        <dt className="text-xs font-semibold text-muted">
                          {t('forecast.fetchedAt')}
                        </dt>
                        <dd className="mt-0.5 font-semibold">
                          {formatDateTime(forecast.fetched_at, language)}
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                </Card>

                <Card snowCap="top-right" className="p-5">
                  <h2 className="text-lg font-bold">{t('dashboard.actionTitle')}</h2>
                  <p className="mt-0.5 text-sm text-muted">{t('dashboard.actionSub')}</p>
                  <p className="mt-4 rounded-2xl bg-cream-100 p-4 text-sm font-medium">
                    {t(actionKey(level))}
                  </p>
                  {recommendations.length > 0 ? (
                    <div className="mt-4">
                      <p className="text-xs font-bold uppercase tracking-wide text-muted">
                        {t('dashboard.cropAdvice')}
                        {evaluation.risk.provisional_threshold ? ` · ${t('common.provisional')}` : ''}
                      </p>
                      <ul className="mt-2 space-y-1.5">
                        {recommendations.map((item) => (
                          <li key={item} className="flex items-start gap-2 text-sm">
                            <span
                              className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500"
                              aria-hidden="true"
                            />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  <h3 className="mt-5 text-sm font-bold">{t('dashboard.whyTitle')}</h3>
                  <ul className="mt-2 space-y-2">
                    {evaluation.risk.reasons.map((reason) => (
                      <li key={reason} className="text-sm text-muted">
                        • {localizeRiskReason(reason, evaluation.risk, t, language)}
                      </li>
                    ))}
                  </ul>
                </Card>
              </div>

              <Card snowCap="short-2" className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="flex items-center gap-2 text-lg font-bold">
                      <Clock size={19} className="text-forest-700" aria-hidden="true" />
                      {t('reminders.title')}
                    </h2>
                    <p className="mt-0.5 text-sm text-muted">{t('reminders.subtitle')}</p>
                  </div>
                  {reminder ? (
                    <Badge tone="green">
                      {t(intervalLabelKey(reminder.interval_hours))}
                    </Badge>
                  ) : null}
                </div>
                <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs font-semibold text-muted">
                      {t('reminders.nextCheck')}
                    </dt>
                    <dd className="mt-0.5 font-semibold">
                      {reminder
                        ? formatDateTime(reminder.due_at, language)
                        : t('reminders.none')}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-muted">
                      {t('reminders.lastChecked')}
                    </dt>
                    <dd className="mt-0.5 font-semibold">
                      {reminder?.last_checked_at
                        ? formatDateTime(reminder.last_checked_at, language)
                        : '—'}
                      {reminder?.last_check_status === 'unavailable'
                        ? ` · ${t('reminders.status.unavailable')}`
                        : ''}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-muted">
                      {t('reminders.lastRisk')}
                    </dt>
                    <dd className="mt-0.5 font-semibold">
                      {riskLevelLabel(t, reminder?.last_risk_level)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-muted">
                      {t('reminders.lastEvaluation')}
                    </dt>
                    <dd className="mt-0.5 font-semibold">
                      {evaluation.risk.evaluated_at
                        ? formatDateTime(evaluation.risk.evaluated_at, language)
                        : '—'}
                    </dd>
                  </div>
                </dl>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="fg-label" htmlFor="reminder-interval">
                      {t('reminders.interval')}
                    </label>
                    <SelectMenu
                      id="reminder-interval"
                      value={String(reminderInterval)}
                      ariaLabel={t('reminders.interval')}
                      onChange={(value) => setReminderInterval(Number(value))}
                      options={REMINDER_INTERVAL_HOURS.map((hours) => ({
                        value: String(hours),
                        label: t(intervalLabelKey(hours)),
                      }))}
                    />
                  </div>
                  <div>
                    <label className="fg-label" htmlFor="reminder-note">
                      {t('reminders.noteLabel')}
                    </label>
                    <input
                      id="reminder-note"
                      className="fg-input"
                      maxLength={300}
                      value={reminderMessage}
                      onChange={(event) => setReminderMessage(event.target.value)}
                      placeholder={t('reminders.notePlaceholder')}
                    />
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button disabled={reminderSaving} onClick={scheduleReminder}>
                    <Clock size={15} aria-hidden="true" />
                    {reminderSaving
                      ? t('reminders.saving')
                      : reminder
                        ? t('reminders.update')
                        : t('reminders.schedule')}
                  </Button>
                  {reminder ? (
                    <Button variant="secondary" disabled={reminderSaving} onClick={cancelReminder}>
                      {reminderSaving ? t('reminders.cancelling') : t('reminders.cancel')}
                    </Button>
                  ) : null}
                </div>
                {reminderStatus ? (
                  <p role="status" className="mt-3 text-sm font-semibold text-forest-700">
                    {reminderStatus}
                  </p>
                ) : null}
                {reminderError ? (
                  <p
                    role="alert"
                    className="mt-3 rounded-2xl border border-danger-100 bg-danger-50 p-3.5 text-sm font-semibold text-danger-700"
                  >
                    {reminderError}
                  </p>
                ) : null}
                <p className="mt-3 text-xs text-muted">{t('reminders.notGuarantee')}</p>
              </Card>

              <Card className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="flex items-center gap-2 text-lg font-bold">
                      <Bell size={19} className="text-amber-600" aria-hidden="true" />
                      {t('notifications.title')}
                    </h2>
                    <p className="mt-0.5 text-sm text-muted">{t('notifications.subtitle')}</p>
                  </div>
                  {notificationFeed.unreadCount > 0 ? (
                    <Badge tone="amber">
                      {t('notifications.unread', { count: String(notificationFeed.unreadCount) })}
                    </Badge>
                  ) : null}
                </div>
                {notificationError ? (
                  <p
                    role="alert"
                    className="mt-3 rounded-2xl border border-danger-100 bg-danger-50 p-3.5 text-sm font-semibold text-danger-700"
                  >
                    {notificationError}
                  </p>
                ) : null}
                {!notificationFeed.available || notificationFeed.notifications.length === 0 ? (
                  <p className="mt-3 text-sm text-muted">{t('notifications.empty')}</p>
                ) : (
                  <div className="mt-3 max-h-80 overflow-y-auto pr-1">
                    <ul className="space-y-3">
                      {notificationFeed.notifications.map((note) => {
                        const content = formatNotificationContent(note, t, language, field)
                        return (
                          <li key={note.id} className="rounded-2xl border border-cream-300 bg-cream-50 p-3.5">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge tone={note.acknowledgement === 'awaiting' ? 'amber' : 'green'}>
                                  {notificationTypeKey(note.type)
                                    ? t(notificationTypeKey(note.type)!)
                                    : note.type}
                                </Badge>
                                <span className="text-xs text-muted">
                                  {formatDateTime(note.created_at, language)}
                                </span>
                              </div>
                              <span className="text-xs font-semibold text-muted">
                                {note.delivery === 'in_app'
                                  ? t('notifications.delivery.in_app')
                                  : note.delivery === 'simulated_outbox'
                                    ? t('notifications.delivery.simulated_outbox')
                                    : t(deliveryKey(note.delivery))}
                              </span>
                            </div>
                            <p className="mt-2 text-sm font-semibold">{content.title}</p>
                            <p className="mt-1 whitespace-pre-line text-sm text-muted">
                              {content.message}
                            </p>
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              {note.acknowledgement === 'awaiting' ? (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  disabled={ackingNote === note.id}
                                  onClick={() => acknowledgeNotification(note.id)}
                                >
                                  <Check size={14} aria-hidden="true" />
                                  {ackingNote === note.id
                                    ? t('alerts.acknowledging')
                                    : t('notifications.ack')}
                                </Button>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-forest-700">
                                  <Check size={14} aria-hidden="true" />
                                  {t('notifications.acknowledged')}
                                </span>
                              )}
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                )}
              </Card>

              <Card snowCap="short" className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="flex items-center gap-2 text-lg font-bold">
                      <Bot size={19} className="text-sky-600" aria-hidden="true" />
                      {t('ai.explainTitle')}
                    </h2>
                    <p className="mt-0.5 text-sm text-muted">{t('ai.aiNote')}</p>
                  </div>
                  <Button
                    variant="secondary"
                    size="md"
                    disabled={explaining || loading || !evaluation}
                    onClick={explainWithAi}
                  >
                    <Bot size={15} aria-hidden="true" />
                    {explaining ? t('ai.explainLoading') : t('ai.explainButton')}
                  </Button>
                </div>
                {explainError ? (
                  <p
                    role="alert"
                    className="mt-3 rounded-2xl border border-danger-100 bg-danger-50 p-3.5 text-sm font-semibold text-danger-700"
                  >
                    {explainError}
                  </p>
                ) : null}
                {explanation ? <AiExplanationBox explanation={explanation} /> : null}
              </Card>

              <Card className="p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-lg font-bold">{t('dashboard.timelineTitle')}</h2>
                  <span className="text-xs text-muted">
                    {t('common.time')}: {formatDateTime(evaluation.risk.worst_hour, language)}
                  </span>
                </div>
                <div className="mt-4">
                  <ForecastChart forecast={forecast} criticalC={evaluation.risk.critical_c} />
                </div>
              </Card>
            </>
          ) : null}
        </div>
      )}

      <Modal
        open={editOpen && Boolean(editForm)}
        title={t('fields.editTitle')}
        size="wide"
        onClose={() => !savingEdit && setEditOpen(false)}
      >
        {editForm ? (
          <form onSubmit={handleEdit} noValidate className="space-y-4">
            <p className="text-sm text-muted">{t('fields.editSub')}</p>
            {editError ? (
              <ErrorNotice
                title={t('common.errorTitle')}
                message={editError}
                retryLabel={t('common.close')}
                onRetry={() => setEditError(null)}
              />
            ) : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="fg-label" htmlFor="edit-name">
                  {t('fields.formName')}
                </label>
                <input
                  id="edit-name"
                  className="fg-input"
                  value={editForm.name}
                  onChange={(event) => setEditForm({ ...editForm, name: event.target.value })}
                />
              </div>
              <div>
                <label className="fg-label" htmlFor="edit-location-name">
                  {t('fields.locationName')}
                </label>
                <input
                  id="edit-location-name"
                  className="fg-input"
                  value={editForm.location_name}
                  onChange={(event) =>
                    setEditForm({ ...editForm, location_name: event.target.value })
                  }
                />
              </div>
              <div>
                <label className="fg-label" htmlFor="edit-crop">
                  {t('fields.formCrop')}
                </label>
                <SelectMenu
                  id="edit-crop"
                  value={editForm.crop}
                  ariaLabel={t('fields.formCrop')}
                  onChange={(crop) =>
                    setEditForm({
                      ...editForm,
                      crop,
                      stage: CROP_STAGES[crop]?.[0] ?? editForm.stage,
                    })
                  }
                  options={Object.keys(CROP_STAGES).map((crop) => ({
                    value: crop,
                    label: cropLabel(t, crop),
                  }))}
                />
              </div>
              <div>
                <label className="fg-label" htmlFor="edit-stage">
                  {t('fields.formStage')}
                </label>
                <SelectMenu
                  id="edit-stage"
                  value={editForm.stage}
                  ariaLabel={t('fields.formStage')}
                  onChange={(stage) => setEditForm({ ...editForm, stage })}
                  options={(CROP_STAGES[editForm.crop] ?? []).map((stage) => ({
                    value: stage,
                    label: stageLabel(t, stage),
                  }))}
                />
              </div>
              <div>
                <label className="fg-label" htmlFor="edit-lat">
                  {t('fields.formLat')}
                </label>
                <input
                  id="edit-lat"
                  className="fg-input"
                  inputMode="decimal"
                  value={editForm.lat}
                  onChange={(event) => setEditForm({ ...editForm, lat: event.target.value })}
                />
              </div>
              <div>
                <label className="fg-label" htmlFor="edit-lon">
                  {t('fields.formLon')}
                </label>
                <input
                  id="edit-lon"
                  className="fg-input"
                  inputMode="decimal"
                  value={editForm.lon}
                  onChange={(event) => setEditForm({ ...editForm, lon: event.target.value })}
                />
              </div>
              <div>
                <label className="fg-label" htmlFor="edit-parent">
                  {t('fields.formParent')}
                </label>
                <input
                  id="edit-parent"
                  className="fg-input"
                  value={editForm.parent_name}
                  onChange={(event) =>
                    setEditForm({ ...editForm, parent_name: event.target.value })
                  }
                />
              </div>
              <div>
                <label className="fg-label" htmlFor="edit-child">
                  {t('fields.formChild')}
                </label>
                <input
                  id="edit-child"
                  className="fg-input"
                  value={editForm.child_name}
                  onChange={(event) => setEditForm({ ...editForm, child_name: event.target.value })}
                />
              </div>
              <div>
                <label className="fg-label" htmlFor="edit-phone">
                  {t('fields.formPhone')}
                </label>
                <input
                  id="edit-phone"
                  className="fg-input"
                  inputMode="tel"
                  value={editForm.contact_phone}
                  onChange={(event) =>
                    setEditForm({ ...editForm, contact_phone: event.target.value })
                  }
                />
              </div>
              <div>
                <label className="fg-label" htmlFor="edit-child-phone">
                  {t('fields.formChildPhone')}
                </label>
                <input
                  id="edit-child-phone"
                  className="fg-input"
                  inputMode="tel"
                  value={editForm.child_phone}
                  onChange={(event) =>
                    setEditForm({ ...editForm, child_phone: event.target.value })
                  }
                />
              </div>
            </div>
            <p className="text-xs text-muted">{t('family.whatsappNote')}</p>
            <div className="flex flex-col-reverse gap-3 border-t border-cream-300/80 pt-4 sm:flex-row sm:justify-end">
              <Button
                variant="secondary"
                disabled={savingEdit}
                onClick={() => setEditOpen(false)}
              >
                {t('common.cancel')}
              </Button>
              <Button type="submit" disabled={savingEdit}>
                {savingEdit ? t('fields.formSaving') : t('common.save')}
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>

      <Modal
        open={confirmDeleteOpen}
        title={t('fields.deleteConfirmTitle')}
        onClose={() => !deleting && setConfirmDeleteOpen(false)}
      >
        <div className="space-y-4">
          <p className="text-sm text-charcoal">
            {t('fields.deleteConfirmBody', { name: field.name })}
          </p>
          {deleteError ? (
            <ErrorNotice
              title={t('fields.deleteError')}
              message={deleteError}
              retryLabel={t('common.close')}
              onRetry={() => setDeleteError(null)}
            />
          ) : null}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button
              variant="secondary"
              disabled={deleting}
              onClick={() => setConfirmDeleteOpen(false)}
            >
              {t('common.cancel')}
            </Button>
            <Button variant="danger" disabled={deleting} onClick={handleDelete}>
              <Trash2 size={16} aria-hidden="true" />
              {deleting ? t('fields.deleting') : t('fields.delete')}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
