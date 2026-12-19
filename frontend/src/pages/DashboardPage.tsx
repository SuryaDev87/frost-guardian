import {
  ArrowRight,
  Bell,
  CalendarClock,
  HeartHandshake,
  Sprout,
  Thermometer,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { useI18n } from '../i18n'
import { useAppData } from '../state/AppDataContext'
import { useOptionalAuth } from '../state/AuthContext'
import { StatusBanner } from '../components/StatusBanner'
import { ForecastChart } from '../components/ForecastChart'
import { UserAvatar } from '../components/UserAvatar'
import {
  Badge,
  buttonStyles,
  Card,
  EmptyState,
  ErrorNotice,
  LoadingBlock,
  SelectMenu,
} from '../components/ui'
import { actionKey, firstForecastTemp, riskLevelFromDecision } from '../lib/risk'
import { formatDateTime, formatTemp } from '../lib/format'
import {
  ackKey,
  cropLabel,
  deliveryKey,
  escalationKey,
  formatAlertMessage,
  localizedRecommendations,
  localizeRiskReason,
  severityKey,
  stageLabel,
} from '../lib/labels'
import { readStoredJson } from '../lib/storage'

export function DashboardPage() {
  const { t, language } = useI18n()
  const {
    fields,
    selectedField,
    selectedFieldId,
    selectField,
    forecast,
    evaluation,
    alerts,
    loadingFields,
    loadingFieldData,
    error,
    refresh,
  } = useAppData()

  const auth = useOptionalAuth()
  const profile = readStoredJson<{ name?: string; avatarUrl?: string }>('fg.profile.v1', {})
  const greetingName = auth?.user?.name || profile.name?.trim() || selectedField?.child_name || ''
  const avatarUrl = auth?.user?.avatar_url ?? profile.avatarUrl

  if (loadingFields && fields.length === 0) {
    return <LoadingBlock label={t('common.loading')} />
  }

  if (error && !selectedField) {
    return (
      <ErrorNotice
        title={t('common.errorTitle')}
        message={error || t('common.errorBody')}
        retryLabel={t('common.retry')}
        onRetry={refresh}
      />
    )
  }

  if (!selectedField) {
    return (
      <EmptyState
        icon={<Sprout size={24} aria-hidden="true" />}
        title={t('dashboard.noFieldsTitle')}
        body={t('dashboard.noFieldsBody')}
        action={
          <Link to="/fields" className={buttonStyles('primary', 'lg')}>
            {t('fields.add')}
          </Link>
        }
      />
    )
  }

  // Never show a safe state without a valid evaluation for the selected field.
  const level = evaluation ? riskLevelFromDecision(evaluation.decision) : 'unknown'
  const currentTemp = firstForecastTemp(forecast)
  const fieldAlerts = alerts.alerts.filter((alert) => alert.field_id === selectedField.field_id)
  const latestAlert = fieldAlerts[0]
  const recommendations = evaluation
    ? localizedRecommendations(evaluation.risk, language, t)
    : []

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-3.5">
          {greetingName ? (
            <UserAvatar name={greetingName} avatarUrl={avatarUrl} size="lg" />
          ) : null}
          <div>
            {greetingName ? (
              <h2 className="text-xl font-bold sm:text-2xl">
                {t('dashboard.greeting', { name: greetingName })}
              </h2>
            ) : null}
            <p className="mt-0.5 text-muted">{t('dashboard.greetingSub')}</p>
          </div>
        </div>

        <div className="flex flex-col gap-1.5 text-sm font-semibold sm:min-w-68">
          <span className="text-charcoal">{t('dashboard.fieldSelector')}</span>
          <SelectMenu
            value={selectedFieldId ?? ''}
            onChange={(value) => selectField(value)}
            ariaLabel={t('dashboard.fieldSelector')}
            options={fields.map((field) => ({
              value: field.field_id,
              label: field.name,
              sublabel: `${cropLabel(t, field.crop)} · ${stageLabel(t, field.stage)}`,
            }))}
          />
        </div>
      </div>

      {error ? (
        <ErrorNotice
          title={t('common.errorTitle')}
          message={error || t('common.errorBody')}
          retryLabel={t('common.retry')}
          onRetry={refresh}
        />
      ) : null}

      {loadingFieldData && !evaluation ? (
        <LoadingBlock label={t('common.loading')} />
      ) : (
        <StatusBanner level={level}>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge tone="neutral">{selectedField.name}</Badge>
            <Badge tone="green">
              {cropLabel(t, selectedField.crop)} · {stageLabel(t, selectedField.stage)}
            </Badge>
            {evaluation ? (
              <Badge tone={level === 'warning' ? 'red' : level === 'watch' ? 'amber' : 'green'}>
                {t('common.score')}: {evaluation.risk.score}/100
              </Badge>
            ) : null}
          </div>
        </StatusBanner>
      )}

      {evaluation && forecast ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card interactive snowCap="short" className="p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-sky-700">
                <Thermometer size={16} aria-hidden="true" />
                {t('dashboard.currentTemp')}
              </div>
              <p className="mt-2 text-2xl font-extrabold text-sky-600">
                {formatTemp(currentTemp)}
              </p>
              <p className="mt-1 text-xs text-muted">{t('forecast.observedNote')}</p>
            </Card>
            <Card interactive snowCap="short-2" className="p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-muted">
                <CalendarClock size={16} aria-hidden="true" />
                {t('dashboard.expectedLow')}
              </div>
              <p
                className={`mt-2 text-2xl font-extrabold ${
                  evaluation.risk.min_temp_c <= evaluation.risk.critical_c
                    ? 'text-danger-600'
                    : 'text-sky-600'
                }`}
              >
                {formatTemp(evaluation.risk.min_temp_c)}
              </p>
              <p className="mt-1 text-xs text-muted">
                {t('common.time')}: {formatDateTime(evaluation.risk.worst_hour, language)}
              </p>
            </Card>
            <Card interactive snowCap="short-3" className="p-4">
              <div className="text-xs font-semibold text-muted">
                {t('dashboard.cropThreshold')}
              </div>
              <p className="mt-2 text-2xl font-extrabold text-amber-600">
                {formatTemp(evaluation.risk.critical_c)}
              </p>
              <p className="mt-1 text-xs text-muted">
                {cropLabel(t, evaluation.risk.crop)} · {stageLabel(t, evaluation.risk.stage)}
              </p>
            </Card>
            <Card interactive snowCap="top-right" className="p-4">
              <div className="text-xs font-semibold text-muted">
                {t('dashboard.confidence')}
              </div>
              <p className="mt-2 text-2xl font-extrabold text-forest-700">
                {t(`confidence.${evaluation.risk.confidence}` as const)}
              </p>
              <p className="mt-1 text-xs text-muted">
                {t('dashboard.lastUpdate')}: {forecast.source}
              </p>
              {forecast.fetched_at ? (
                <p className="mt-0.5 text-[11px] text-muted">
                  {t('forecast.fetchedAt')}: {formatDateTime(forecast.fetched_at, language)}
                </p>
              ) : null}
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card snowCap="top-left-long" className="p-5">
              <h2 className="text-lg font-bold">{t('dashboard.whyTitle')}</h2>
              <p className="mt-0.5 text-sm text-muted">{t('dashboard.whySub')}</p>
              <ul className="mt-4 space-y-2.5">
                {evaluation.risk.reasons.map((reason) => (
                  <li key={reason} className="flex items-start gap-2.5 text-sm">
                    <span
                      className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-forest-500"
                      aria-hidden="true"
                    />
                    <span>{localizeRiskReason(reason, evaluation.risk, t, language)}</span>
                  </li>
                ))}
              </ul>
            </Card>

            <Card snowCap="long-3" className="p-5">
              <h2 className="text-lg font-bold">{t('dashboard.actionTitle')}</h2>
              <p className="mt-0.5 text-sm text-muted">{t('dashboard.actionSub')}</p>
              <p className="mt-4 rounded-2xl bg-cream-100 p-4 text-sm font-medium leading-relaxed">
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
              <p className="mt-4 text-xs text-muted">{t('landing.disclaimer')}</p>
            </Card>
          </div>

          <Card className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold">{t('dashboard.timelineTitle')}</h2>
                <p className="mt-0.5 text-sm text-muted">{t('dashboard.timelineSub')}</p>
              </div>
              <Link to="/forecast" className={buttonStyles('secondary', 'sm')}>
                {t('dashboard.viewForecast')}
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
            <div className="mt-4">
              <ForecastChart forecast={forecast} criticalC={evaluation.risk.critical_c} />
            </div>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card snowCap="top-left" className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold">{t('dashboard.recentAlerts')}</h2>
                  <p className="mt-0.5 text-sm text-muted">{t('dashboard.recentAlertsSub')}</p>
                </div>
                <Link to="/alerts" className={buttonStyles('secondary', 'sm')}>
                  {t('dashboard.viewAlerts')}
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </div>

              {!alerts.available ? (
                <p className="mt-4 rounded-2xl bg-cream-100 p-4 text-sm text-muted">
                  {t('alerts.unavailableBody')}
                </p>
              ) : fieldAlerts.length === 0 ? (
                <p className="mt-4 flex items-center gap-2 text-sm text-muted">
                  <Bell size={16} aria-hidden="true" />
                  {t('dashboard.noAlerts')}
                </p>
              ) : (
                <ul className="mt-4 space-y-3">
                  {fieldAlerts.slice(0, 2).map((alert) => (
                    <li
                      key={alert.id}
                      className="rounded-2xl border border-cream-300 bg-cream-50 p-3.5"
                    >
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
                          {t(severityKey(alert.severity))}
                        </Badge>
                        {alert.simulated ? (
                          <Badge tone="neutral">{t('common.simulated')}</Badge>
                        ) : null}
                        <span className="text-xs text-muted">
                          {formatDateTime(alert.created_at, language)}
                        </span>
                      </div>
                      <p className="mt-2 whitespace-pre-line text-sm">
                        {formatAlertMessage(alert, t)}
                      </p>
                      <div className="mt-2 grid gap-1 text-xs text-muted">
                        <span>
                          {t('alerts.delivery')}: {t(deliveryKey(alert.delivery))}
                        </span>
                        <span>
                          {t('alerts.acknowledgement')}: {t(ackKey(alert.acknowledgement))}
                        </span>
                        <span>
                          {t('alerts.escalation')}: {t(escalationKey(alert.escalation))}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card snowCap="long-2" className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 text-lg font-bold">
                    <HeartHandshake size={19} className="text-forest-700" aria-hidden="true" />
                    {t('dashboard.familyTitle')}
                  </h2>
                  <p className="mt-0.5 text-sm text-muted">{t('dashboard.familySub')}</p>
                </div>
                <Link to="/family" className={buttonStyles('secondary', 'sm')}>
                  {t('nav.family')}
                </Link>
              </div>

              {(() => {
                const isAlert = evaluation.decision === 'alert'
                const confirmed = latestAlert?.acknowledgement === 'confirmed'
                const waiting = isAlert && Boolean(latestAlert) && !confirmed
                const noAlertYet = isAlert && !latestAlert
                return (
                  <div
                    className={`mt-4 rounded-2xl border p-4 ${
                      isAlert
                        ? 'border-danger-100 bg-danger-50'
                        : 'border-forest-200 bg-forest-50'
                    }`}
                  >
                    <p
                      className={`text-base font-bold ${
                        isAlert ? 'text-danger-700' : 'text-forest-800'
                      }`}
                    >
                      {noAlertYet
                        ? t('dashboard.familyNoAlert')
                        : confirmed
                          ? t('dashboard.familyConfirmed')
                          : waiting
                            ? t('dashboard.familyWaiting')
                            : t('dashboard.familyNotNeeded')}
                    </p>
                    <p className="mt-1 text-sm text-muted">
                      {noAlertYet
                        ? t('dashboard.familyNoAlertBody')
                        : confirmed
                          ? t('dashboard.familyConfirmedBody')
                          : waiting
                            ? t('dashboard.familyWaitingBody')
                            : t('dashboard.familyNotNeededBody')}
                    </p>
                    {latestAlert ? (
                      <p className="mt-2 text-xs text-muted">
                        {t('alerts.channel')}: {latestAlert.channel}
                      </p>
                    ) : null}
                  </div>
                )
              })()}
            </Card>
          </div>
        </>
      ) : null}
    </div>
  )
}
