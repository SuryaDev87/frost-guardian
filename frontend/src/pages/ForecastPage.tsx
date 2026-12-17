import { CloudSun, Info, Thermometer } from 'lucide-react'
import { useI18n } from '../i18n'
import { useAppData } from '../state/AppDataContext'
import { ForecastChart } from '../components/ForecastChart'
import { buttonStyles, Card, EmptyState, ErrorNotice, LoadingBlock, PageHeader } from '../components/ui'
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
            <label className="flex flex-col gap-1 text-sm font-semibold sm:min-w-56">
              <span>{t('forecast.selectField')}</span>
              <select
                value={selectedFieldId ?? ''}
                onChange={(event) => selectField(event.target.value)}
                className="fg-input"
              >
                {fields.map((field) => (
                  <option key={field.field_id} value={field.field_id}>
                    {field.name}
                  </option>
                ))}
              </select>
            </label>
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
            <Card className="p-4">
              <p className="flex items-center gap-2 text-xs font-semibold text-muted">
                <Thermometer size={16} aria-hidden="true" />
                {t('forecast.lowest')}
              </p>
              <p className="mt-2 text-2xl font-extrabold">{formatTemp(evaluation.risk.min_temp_c)}</p>
              <p className="mt-1 text-xs text-muted">
                {formatDateTime(evaluation.risk.worst_hour, language)}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-semibold text-muted">{t('forecast.threshold')}</p>
              <p className="mt-2 text-2xl font-extrabold">{formatTemp(evaluation.risk.critical_c)}</p>
              <p className="mt-1 text-xs text-muted">
                {cropLabel(t, selectedField.crop)} · {stageLabel(t, selectedField.stage)}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-semibold text-muted">{t('forecast.freshness')}</p>
              <p className="mt-2 text-lg font-bold">
                {forecast.source.startsWith('demo:') ? t('forecast.sourceDetail.demo') : forecast.source}
              </p>
              <p className="mt-1 text-xs text-muted">
                {dataAdapter.isDemo
                  ? t('forecast.sourceDetail.demo')
                  : t('forecast.sourceDetail.api')}
              </p>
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

          <Card className="p-5">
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
            <p className="mt-4 text-xs text-muted">{t('landing.disclaimer')}</p>
          </Card>
        </div>
      )}
    </div>
  )
}

