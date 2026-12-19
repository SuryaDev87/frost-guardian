import { Bell, Check, CircleAlert, Clock, Info, Trash2, Users } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../i18n'
import { useAppData } from '../state/AppDataContext'
import { Badge, Button, Card, EmptyState, LoadingBlock, PageHeader } from '../components/ui'
import { SnowCap, type SnowCapVariant } from '../components/SnowCap'

const alertCaps: SnowCapVariant[] = ['top-left-long', 'long-2', 'top-right', 'short-3']
import { dataAdapter } from '../services/adapter'
import type { NotificationFeed } from '../services/types'
import { formatDateTime } from '../lib/format'
import {
  ackKey,
  channelLabel,
  cropLabel,
  deliveryKey,
  escalationKey,
  formatAlertMessage,
  formatNotificationContent,
  severityKey,
} from '../lib/labels'

const stepKeys = [
  'alerts.step1',
  'alerts.step2',
  'alerts.step3',
  'alerts.step4',
  'alerts.step5',
] as const

function notificationTypeKey(type: string) {
  if (type === 'frost_alert') return 'notifications.type.frost_alert' as const
  if (type === 'reminder') return 'notifications.type.reminder' as const
  if (type === 'escalation') return 'notifications.type.escalation' as const
  if (type === 'test') return 'notifications.type.test' as const
  return null
}

export function AlertsPage() {
  const { t, language } = useI18n()
  const { alerts, fields, loadingFields, isDemo, refresh, markAlertsRead } = useAppData()
  const [acking, setAcking] = useState<string | null>(null)
  const [escalating, setEscalating] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [clearing, setClearing] = useState<'alerts' | 'notifications' | 'all_notifications' | null>(
    null,
  )
  const [ackError, setAckError] = useState<string | null>(null)
  const [notificationFeed, setNotificationFeed] = useState<NotificationFeed>({
    available: true,
    notifications: [],
    count: 0,
    unreadCount: 0,
  })
  const [loadingNotifications, setLoadingNotifications] = useState(true)

  useEffect(() => {
    let cancelled = false
    dataAdapter
      .listNotifications()
      .then((feed) => {
        if (!cancelled) {
          setNotificationFeed(feed)
          setLoadingNotifications(false)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoadingNotifications(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [alerts])

  const extraNotifications = useMemo(() => {
    const alertIds = new Set(alerts.alerts.map((alert) => alert.id))
    return notificationFeed.notifications.filter(
      (note) => note.source !== 'alert' || !alertIds.has(note.id),
    )
  }, [alerts.alerts, notificationFeed.notifications])

  // Opening the alert screen marks both loaded alerts and inbox notifications as read for the nav badge.
  useEffect(() => {
    const ids = [
      ...alerts.alerts.map((alert) => alert.id),
      ...notificationFeed.notifications.map((note) => note.id),
    ]
    if (ids.length > 0) {
      markAlertsRead(ids)
    }
  }, [alerts, notificationFeed.notifications, markAlertsRead])

  async function acknowledge(alertId: string) {
    setAcking(alertId)
    setAckError(null)
    try {
      await dataAdapter.acknowledgeAlert(alertId)
      refresh()
    } catch (err) {
      setAckError(err instanceof Error ? err.message : t('common.errorBody'))
    } finally {
      setAcking(null)
    }
  }

  async function acknowledgeNote(notificationId: string) {
    setAcking(notificationId)
    setAckError(null)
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
      setAckError(err instanceof Error ? err.message : t('notifications.ackError'))
    } finally {
      setAcking(null)
    }
  }

  async function escalate(alertId: string) {
    setEscalating(alertId)
    setAckError(null)
    try {
      await dataAdapter.escalateAlert(alertId)
      refresh()
    } catch (err) {
      setAckError(err instanceof Error ? err.message : t('common.errorBody'))
    } finally {
      setEscalating(null)
    }
  }

  async function removeAlert(alertId: string) {
    setDeleting(alertId)
    setAckError(null)
    try {
      await dataAdapter.deleteAlert(alertId)
      markAlertsRead([alertId])
      refresh()
    } catch (err) {
      setAckError(err instanceof Error ? err.message : t('alerts.deleteError'))
    } finally {
      setDeleting(null)
    }
  }

  async function clearAcknowledgedAlerts() {
    const targets = alerts.alerts.filter((alert) => alert.acknowledgement === 'confirmed')
    if (targets.length === 0) return
    setClearing('alerts')
    setAckError(null)
    try {
      await Promise.all(targets.map((alert) => dataAdapter.deleteAlert(alert.id)))
      markAlertsRead(targets.map((alert) => alert.id))
      refresh()
    } catch (err) {
      setAckError(err instanceof Error ? err.message : t('alerts.deleteError'))
    } finally {
      setClearing(null)
    }
  }

  async function removeNotification(notificationId: string) {
    setDeleting(notificationId)
    setAckError(null)
    try {
      await dataAdapter.deleteNotification(notificationId)
      setNotificationFeed((prev) => {
        const nextItems = prev.notifications.filter((item) => item.id !== notificationId)
        return {
          ...prev,
          notifications: nextItems,
          count: nextItems.length,
          unreadCount: nextItems.filter((item) => item.acknowledgement === 'awaiting').length,
        }
      })
      markAlertsRead([notificationId])
      refresh()
    } catch (err) {
      setAckError(err instanceof Error ? err.message : t('alerts.deleteError'))
    } finally {
      setDeleting(null)
    }
  }

  async function clearNotifications(onlyAcknowledged: boolean) {
    const targets = onlyAcknowledged
      ? extraNotifications.filter((note) => note.acknowledgement !== 'awaiting')
      : extraNotifications
    if (targets.length === 0) return
    const targetIds = new Set(targets.map((item) => item.id))
    setClearing(onlyAcknowledged ? 'notifications' : 'all_notifications')
    setAckError(null)
    try {
      await Promise.all(targets.map((note) => dataAdapter.deleteNotification(note.id)))
      setNotificationFeed((prev) => {
        const nextItems = prev.notifications.filter((item) => !targetIds.has(item.id))
        return {
          ...prev,
          notifications: nextItems,
          count: nextItems.length,
          unreadCount: nextItems.filter((item) => item.acknowledgement === 'awaiting').length,
        }
      })
      markAlertsRead(Array.from(targetIds))
      refresh()
    } catch (err) {
      setAckError(err instanceof Error ? err.message : t('alerts.deleteError'))
    } finally {
      setClearing(null)
    }
  }

  if (
    (loadingFields || loadingNotifications) &&
    alerts.alerts.length === 0 &&
    extraNotifications.length === 0
  ) {
    return <LoadingBlock label={t('common.loading')} />
  }

  const hasAnyItem = alerts.alerts.length > 0 || extraNotifications.length > 0

  return (
    <div>
      <PageHeader title={t('alerts.title')} subtitle={t('alerts.subtitle')} />

      {!alerts.available && !hasAnyItem ? (
        <EmptyState
          icon={<CircleAlert size={24} aria-hidden="true" />}
          title={t('alerts.unavailableTitle')}
          body={t('alerts.unavailableBody')}
        />
      ) : !hasAnyItem ? (
        <EmptyState
          icon={<Bell size={24} aria-hidden="true" />}
          title={t('alerts.emptyTitle')}
          body={t('alerts.emptyBody')}
        />
      ) : (
        <div className="space-y-5">
          {alerts.alerts.length > 0 ? (
            <div className="fg-card relative px-4 py-3.5">
              <SnowCap variant="long-3" />
              <h2 className="text-sm font-bold text-charcoal">{t('alerts.stepsTitle')}</h2>
              <ol className="mt-2 flex flex-wrap items-center gap-1.5 text-xs font-semibold">
                {stepKeys.map((key, index) => (
                  <li key={key} className="flex items-center gap-1.5">
                    <span className="rounded-full border border-cream-300 bg-cream-100 px-2.5 py-1 text-charcoal transition-colors hover:border-forest-300 hover:bg-forest-50">
                      {index + 1}. {t(key)}
                    </span>
                    {index < stepKeys.length - 1 ? (
                      <span className="text-muted" aria-hidden="true">
                        →
                      </span>
                    ) : null}
                  </li>
                ))}
              </ol>
              <p className="mt-2.5 text-xs text-muted">
                {isDemo ? t('alerts.demoNote') : t('alerts.liveNote')}
              </p>
            </div>
          ) : null}

          {ackError ? (
            <p
              role="alert"
              className="rounded-2xl border border-danger-100 bg-danger-50 p-3.5 text-sm font-semibold text-danger-700"
            >
              {ackError}
            </p>
          ) : null}

          {alerts.alerts.length > 0 ? (
            <div className="space-y-3">
              {alerts.alerts.some((alert) => alert.acknowledgement === 'confirmed') ? (
                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={clearing !== null || deleting !== null}
                    onClick={clearAcknowledgedAlerts}
                  >
                    <Trash2 size={14} className="text-[#dc2626] dark:text-red-400" aria-hidden="true" />
                    {t('alerts.clearAcknowledged')}
                  </Button>
                </div>
              ) : null}
              <ul className="space-y-4">
              {alerts.alerts.map((alert, index) => (
                <li key={alert.id}>
                  <Card
                    as="article"
                    interactive
                    snowCap={alertCaps[index % alertCaps.length]}
                    className={`border-l-4 p-5 ${
                      alert.severity === 'critical'
                        ? 'border-l-danger-500'
                        : alert.severity === 'warning'
                          ? 'border-l-amber-500'
                          : 'border-l-sky-500'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            tone={
                              alert.severity === 'critical'
                                ? 'red'
                                : alert.severity === 'warning'
                                  ? 'amber'
                                  : 'blue'
                            }
                          >
                            {alert.severity === 'critical' ? (
                              <CircleAlert size={13} aria-hidden="true" />
                            ) : alert.severity === 'warning' ? (
                              <Clock size={13} aria-hidden="true" />
                            ) : (
                              <Info size={13} aria-hidden="true" />
                            )}
                            {t(severityKey(alert.severity))}
                          </Badge>
                          {alert.simulated ? (
                            <Badge tone="neutral">{t('common.simulated')}</Badge>
                          ) : null}
                        </div>
                        <h2 className="mt-2 text-lg font-bold">{alert.field_name}</h2>
                        <p className="text-sm text-muted">
                          {cropLabel(t, alert.crop)} · {t(`decision.${alert.decision}` as const)}
                        </p>
                      </div>
                      <div className="flex items-start gap-2.5">
                        <div className="text-right text-xs text-muted">
                          <p className="font-semibold">{t('alerts.createdAt')}</p>
                          <p>{formatDateTime(alert.created_at, language)}</p>
                        </div>
                        <button
                          type="button"
                          disabled={deleting === alert.id || clearing !== null}
                          onClick={() => removeAlert(alert.id)}
                          aria-label={`${t('alerts.delete')}: ${alert.field_name}`}
                          title={t('alerts.delete')}
                          className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-cream-300 bg-surface text-[#dc2626] transition-colors hover:border-danger-300 hover:bg-danger-50 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <p className="mt-3 whitespace-pre-line rounded-2xl bg-cream-100 p-3.5 text-sm">
                      {formatAlertMessage(alert, t)}
                    </p>

                    <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                      <div>
                        <dt className="text-xs font-semibold text-muted">{t('alerts.channel')}</dt>
                        <dd className="mt-0.5 font-semibold">{channelLabel(t, alert.channel)}</dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold text-muted">{t('alerts.delivery')}</dt>
                        <dd className="mt-0.5 font-semibold">{t(deliveryKey(alert.delivery))}</dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold text-muted">
                          {t('alerts.acknowledgement')}
                        </dt>
                        <dd className="mt-0.5 flex items-center gap-1.5 font-semibold">
                          {alert.acknowledgement === 'confirmed' ? (
                            <Check size={15} className="text-forest-700" aria-hidden="true" />
                          ) : null}
                          {t(ackKey(alert.acknowledgement))}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold text-muted">
                          {t('alerts.escalation')}
                        </dt>
                        <dd className="mt-0.5 font-semibold">
                          {t(escalationKey(alert.escalation))}
                        </dd>
                      </div>
                    </dl>
                    {alert.acknowledgement === 'awaiting' ? (
                      <div className="mt-4 flex flex-wrap gap-2">
                        <Button
                          variant="secondary"
                          disabled={acking === alert.id}
                          onClick={() => acknowledge(alert.id)}
                        >
                          <Check size={16} aria-hidden="true" />
                          {acking === alert.id ? t('alerts.acknowledging') : t('alerts.ackButton')}
                        </Button>
                        {alert.escalation === 'waiting_period' || alert.escalation === 'needed' ? (
                          <Button
                            variant="primary"
                            disabled={escalating === alert.id}
                            onClick={() => escalate(alert.id)}
                          >
                            <Users size={16} aria-hidden="true" />
                            {escalating === alert.id
                              ? t('alerts.escalating')
                              : t('alerts.escalateButton')}
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </Card>
                </li>
              ))}
              </ul>
            </div>
          ) : null}

          {extraNotifications.length > 0 ? (
            <Card snowCap="short-2" className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-lg font-bold">
                    <Bell size={18} className="text-amber-600" aria-hidden="true" />
                    {t('notifications.title')}
                  </h2>
                  <p className="mt-0.5 text-sm text-muted">{t('notifications.subtitle')}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {extraNotifications.some((n) => n.acknowledgement === 'awaiting') ? (
                    <Badge tone="amber">
                      {t('notifications.unread', {
                        count: String(
                          extraNotifications.filter((n) => n.acknowledgement === 'awaiting').length,
                        ),
                      })}
                    </Badge>
                  ) : null}
                  {extraNotifications.some((n) => n.acknowledgement !== 'awaiting') ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={clearing !== null || deleting !== null}
                      onClick={() => clearNotifications(true)}
                    >
                      <Trash2
                        size={14}
                        className="text-[#dc2626] dark:text-red-400"
                        aria-hidden="true"
                      />
                      {t('notifications.clearAcknowledged')}
                    </Button>
                  ) : null}
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={clearing !== null || deleting !== null}
                    onClick={() => clearNotifications(false)}
                  >
                    <Trash2
                      size={14}
                      className="text-[#dc2626] dark:text-red-400"
                      aria-hidden="true"
                    />
                    {t('notifications.clearAll')}
                  </Button>
                </div>
              </div>

              <div className="mt-3 max-h-96 overflow-y-auto pr-1">
                <ul className="space-y-2.5">
                  {extraNotifications.map((note) => {
                    const linkedField = fields.find((f) => f.field_id === note.field_id)
                    const fieldName = note.field_name ?? linkedField?.name ?? note.field_id ?? '—'
                    const content = formatNotificationContent(note, t, language, linkedField)
                    const typeKey = notificationTypeKey(note.type)
                    return (
                      <li
                        key={note.id}
                        className="rounded-2xl border border-cream-300 bg-cream-50 p-3.5 text-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge tone={note.acknowledgement === 'awaiting' ? 'amber' : 'green'}>
                              {typeKey ? t(typeKey) : note.type}
                            </Badge>
                            {note.field_id ? (
                              <Link
                                to={`/fields/${note.field_id}`}
                                className="font-semibold text-forest-800 hover:underline"
                              >
                                {fieldName}
                              </Link>
                            ) : (
                              <span className="font-semibold">{fieldName}</span>
                            )}
                            <span className="text-xs text-muted">
                              {formatDateTime(note.created_at, language)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge tone={note.acknowledgement === 'awaiting' ? 'amber' : 'green'}>
                              {note.acknowledgement === 'awaiting'
                                ? t('notifications.pending')
                                : t('notifications.acknowledged')}
                            </Badge>
                            <button
                              type="button"
                              disabled={deleting === note.id || clearing !== null}
                              onClick={() => removeNotification(note.id)}
                              aria-label={`${t('notifications.delete')}: ${content.title}`}
                              title={t('notifications.delete')}
                              className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-cream-300 bg-surface text-[#dc2626] transition-colors hover:border-danger-300 hover:bg-danger-50 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
                            >
                              <Trash2 size={14} aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                        <p className="mt-1.5 font-semibold">{content.title}</p>
                        <p className="mt-0.5 whitespace-pre-line text-muted">{content.message}</p>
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
                              disabled={acking === note.id}
                              onClick={() => acknowledgeNote(note.id)}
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
              </div>
            </Card>
          ) : null}
        </div>
      )}
    </div>
  )
}
