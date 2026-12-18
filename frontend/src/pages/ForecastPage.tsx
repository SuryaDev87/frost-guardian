import { CloudSun, Info, Thermometer } from 'lucide-react'
import { useI18n } from '../i18n'
import { useAppData } from '../state/AppDataContext'
import { ForecastChart } from '../components/ForecastChart'
import {
  buttonStyles,
  Card,
  EmptyState,
  ErrorNotice,
  LoadingBlock,
  PageHeader,
  SelectMenu,
} from '../components/ui'
import { formatDateTime, formatTemp } from '../lib/format'
import { cropLabel, stageLabel } from '../lib/labels'
import { dataAdapter } from '../services/adapter'
import { Link } from 'react-router-dom'

export function ForecastPage() {
  const { t, language } = useI18n()
  const {
    fields,
    selectedField,
    selectedFieldId,
    selectField,
    forecast,
    evaluation,
    loadingFields,
    loadingFieldData,
    error,
    refresh,
  } = useAppData()

  if (loadingFields && fields.length === 0) return <LoadingBlock label={t('common.loading')} />

  if (!selectedField) {
    return (
      <EmptyState
        icon={<CloudSun size={24} aria-hidden="true" />}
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

  return (
    <div>
      <PageHeader
        title={t('forecast.title')}
        subtitle={t('forecast.subtitle')}
        action={
          fields.length > 1 ? (
            <div className="flex flex-col gap-1.5 text-sm font-semibold sm:min-w-64">
              <span className="text-charcoal">{t('forecast.selectField')}</span>
              <SelectMenu
                value={selectedFieldId ?? ''}
                onChange={(value) => selectField(value)}
                ariaLabel={t('forecast.selectField')}
                options={fields.map((field) => ({
                  value: field.field_id,
                  label: field.name,
                  sublabel: `${cropLabel(t, field.crop)} · ${stageLabel(t, field.stage)}`,
                }))}
              />
            </div>
          ) : undefined
        }
      />

      {error ? (
        <div className="mb-4">
          <ErrorNotice
            title={t('common.errorTitle')}
            message={error || t('common.errorBody')}
            retryLabel={t('common.retry')}
            onRetry={refresh}
          />
        </div>
      ) : null}

      {loadingFieldData && !evaluation ? (
        <LoadingBlock label={t('common.loading')} />
      ) : !forecast || !evaluation ? (
        <EmptyState icon={<CloudSun size={24} aria-hidden="true" />} title={t('forecast.noForecast')} />
      ) : (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <Card interactive snowCap="short" className="p-4">
              <p className="flex items-center gap-2 text-xs font-semibold text-sky-700">
                <Thermometer size={16} aria-hidden="true" />
                {t('forecast.lowest')}
              </p>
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
                {formatDateTime(evaluation.risk.worst_hour, language)}
              </p>
            </Card>
            <Card interactive snowCap="short-2" className="p-4">
              <p className="text-xs font-semibold text-muted">{t('forecast.threshold')}</p>
              <p className="mt-2 text-2xl font-extrabold text-amber-600">
                {formatTemp(evaluation.risk.critical_c)}
              </p>
              <p className="mt-1 text-xs text-muted">
                {cropLabel(t, selectedField.crop)} · {stageLabel(t, selectedField.stage)}
              </p>
            </Card>
            <Card interactive snowCap="top-right" className="p-4">
              <p className="text-xs font-semibold text-muted">{t('forecast.freshness')}</p>
              <p className="mt-2 text-lg font-bold text-forest-800">
                {forecast.source.startsWith('demo:') ? t('forecast.sourceDetail.demo') : forecast.source}
              </p>
              <p className="mt-1 text-xs text-muted">
                {dataAdapter.isDemo
                  ? t('forecast.sourceDetail.demo')
                  : t('forecast.sourceDetail.api')}
              </p>
              {forecast.fetched_at ? (
                <p className="mt-1 text-xs text-muted">
                  {t('forecast.fetchedAt')}: {formatDateTime(forecast.fetched_at, language)}
                </p>
              ) : null}
              {forecast.forecast_period ? (
                <p className="mt-1 text-[11px] text-muted">
                  {formatDateTime(forecast.forecast_period.start, language)} –{' '}
                  {formatDateTime(forecast.forecast_period.end, language)}
                </p>
              ) : null}
            </Card>
          </div>

          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold">{t('dashboard.timelineTitle')}</h2>
              <span className="text-xs font-semibold text-muted">{selectedField.name}</span>
            </div>
            <div className="mt-4">
              <ForecastChart forecast={forecast} criticalC={evaluation.risk.critical_c} />
            </div>
            <p className="mt-4 flex items-start gap-2 rounded-2xl bg-cream-100 p-3.5 text-sm text-muted">
              <Info size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
              {t('forecast.observedNote')}
            </p>
          </Card>

          <Card snowCap="long-2" className="p-5">
            <h2 className="text-lg font-bold">{t('forecast.reasonTitle')}</h2>
            <ul className="mt-3 space-y-2.5">
              {evaluation.risk.reasons.map((reason) => (
                <li key={reason} className="flex items-start gap-2.5 text-sm">
                  <span
                    className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-forest-500"
                    aria-hidden="true"
                  />
                  <span>{reason}</span>
                </li>
              ))}
            </ul>
            {evaluation.risk.recommendations?.length ? (
              <div className="mt-4 border-t border-cream-300/80 pt-4">
                <p className="text-xs font-bold uppercase tracking-wide text-muted">
                  {t('dashboard.cropAdvice')}
                  {evaluation.risk.provisional_threshold ? ` · ${t('common.provisional')}` : ''}
                </p>
                <ul className="mt-2 space-y-1.5">
                  {(language === 'hi' && evaluation.risk.recommendations_hi?.length
                    ? evaluation.risk.recommendations_hi
                    : evaluation.risk.recommendations
                  ).map((item) => (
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
      )}
    </div>
  )
}

