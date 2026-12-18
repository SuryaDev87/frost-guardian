import { Bell, Check, CircleAlert, Clock, Info, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useI18n } from '../i18n'
import { useAppData } from '../state/AppDataContext'
import { Badge, Button, Card, EmptyState, LoadingBlock, PageHeader } from '../components/ui'
import { SnowCap, type SnowCapVariant } from '../components/SnowCap'

const alertCaps: SnowCapVariant[] = ['top-left-long', 'long-2', 'top-right', 'short-3']
import { dataAdapter } from '../services/adapter'
import { formatDateTime } from '../lib/format'
import {
  ackKey,
  cropLabel,
  deliveryKey,
  escalationKey,
  formatAlertMessage,
  severityKey,
} from '../lib/labels'

const stepKeys = [
  'alerts.step1',
  'alerts.step2',
  'alerts.step3',
  'alerts.step4',
  'alerts.step5',
] as const

export function AlertsPage() {
  const { t, language } = useI18n()
  const { alerts, loadingFields, isDemo, refresh, markAlertsRead } = useAppData()
  const [acking, setAcking] = useState<string | null>(null)
  const [escalating, setEscalating] = useState<string | null>(null)
  const [ackError, setAckError] = useState<string | null>(null)

  // Opening the alert screen marks the loaded alerts as read for the nav badge.
  useEffect(() => {
    markAlertsRead(alerts.alerts.map((alert) => alert.id))
  }, [alerts, markAlertsRead])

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

  if (loadingFields) return <LoadingBlock label={t('common.loading')} />

  return (
    <div>
      <PageHeader title={t('alerts.title')} subtitle={t('alerts.subtitle')} />

      {!alerts.available ? (
        <EmptyState
          icon={<CircleAlert size={24} aria-hidden="true" />}
          title={t('alerts.unavailableTitle')}
          body={t('alerts.unavailableBody')}
        />
      ) : alerts.alerts.length === 0 ? (
        <EmptyState
          icon={<Bell size={24} aria-hidden="true" />}
          title={t('alerts.emptyTitle')}
          body={t('alerts.emptyBody')}
        />
      ) : (
        <div className="space-y-5">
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

          {ackError ? (
            <p
              role="alert"
              className="rounded-2xl border border-danger-100 bg-danger-50 p-3.5 text-sm font-semibold text-danger-700"
            >
              {ackError}
            </p>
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
                    <div className="text-right text-xs text-muted">
                      <p className="font-semibold">{t('alerts.createdAt')}</p>
                      <p>{formatDateTime(alert.created_at, language)}</p>
                    </div>
                  </div>

                  <p className="mt-3 whitespace-pre-line rounded-2xl bg-cream-100 p-3.5 text-sm">
                    {formatAlertMessage(alert, t)}
                  </p>

                  <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-xs font-semibold text-muted">{t('alerts.channel')}</dt>
                      <dd className="mt-0.5 font-semibold">{alert.channel}</dd>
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
                      <dt className="text-xs font-semibold text-muted">{t('alerts.escalation')}</dt>
                      <dd className="mt-0.5 font-semibold">{t(escalationKey(alert.escalation))}</dd>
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
      )}
    </div>
  )
}
