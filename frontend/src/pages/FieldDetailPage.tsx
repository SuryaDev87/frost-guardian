import { ArrowLeft, ArrowRight, MapPin, Phone, Sprout, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useI18n } from '../i18n'
import { useAppData } from '../state/AppDataContext'
import { StatusBanner } from '../components/StatusBanner'
import { ForecastChart } from '../components/ForecastChart'
import {
  buttonStyles,
  Card,
  EmptyState,
  ErrorNotice,
  LoadingBlock,
  PageHeader,
} from '../components/ui'
import { dataAdapter } from '../services/adapter'
import type { Evaluation, Forecast } from '../services/types'
import { actionKey, riskLevelFromDecision } from '../lib/risk'
import { formatCoordinate, formatDateTime, formatTemp } from '../lib/format'
import { cropLabel, stageLabel } from '../lib/labels'

export function FieldDetailPage() {
  const { fieldId = '' } = useParams()
  const { t, language } = useI18n()
  const { fields, loadingFields, error, refresh, demoScenario } = useAppData()
  const field = fields.find((item) => item.field_id === fieldId) ?? null
  const [forecast, setForecast] = useState<Forecast | null>(null)
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    if (!field) return
    // Data loading effect: start in the loading state before the async request.
    // eslint-disable-next-line react-hooks/set-state-in-effect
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
        )
        if (!cancelled) setEvaluation(nextEvaluation)
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : t('common.errorBody'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [field, demoScenario, t])

  if (loadingFields) return <LoadingBlock label={t('common.loading')} />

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

  const level = evaluation ? riskLevelFromDecision(evaluation.decision) : 'safe'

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
            <Link to="/forecast" className={buttonStyles('secondary', 'md')}>
              {t('fields.viewForecast')}
            </Link>
            <Link to="/alerts" className={buttonStyles('secondary', 'md')}>
              {t('fields.viewAlerts')}
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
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
      ) : evaluation && forecast ? (
        <div className="space-y-5">
          <StatusBanner level={level} />

          <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
            <Card className="p-5">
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
                  <dd className="mt-0.5 flex items-center gap-1.5 font-semibold">
                    <MapPin size={15} aria-hidden="true" />
                    {formatCoordinate(field.lat)}, {formatCoordinate(field.lon)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-muted">{t('dashboard.cropThreshold')}</dt>
                  <dd className="mt-0.5 font-semibold">{formatTemp(evaluation.risk.critical_c)}</dd>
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
                  <dt className="text-xs font-semibold text-muted">{t('forecast.freshness')}</dt>
                  <dd className="mt-0.5 font-semibold">
                    {dataAdapter.isDemo ? t('forecast.sourceDetail.demo') : forecast.source}
                  </dd>
                </div>
              </dl>
            </Card>

            <Card className="p-5">
              <h2 className="text-lg font-bold">{t('dashboard.actionTitle')}</h2>
              <p className="mt-0.5 text-sm text-muted">{t('dashboard.actionSub')}</p>
              <p className="mt-4 rounded-2xl bg-cream-100 p-4 text-sm font-medium">
                {t(actionKey(level))}
              </p>
              <h3 className="mt-5 text-sm font-bold">{t('dashboard.whyTitle')}</h3>
              <ul className="mt-2 space-y-2">
                {evaluation.risk.reasons.map((reason) => (
                  <li key={reason} className="text-sm text-muted">
                    • {reason}
                  </li>
                ))}
              </ul>
            </Card>
          </div>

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
        </div>
      ) : null}
    </div>
  )
}
