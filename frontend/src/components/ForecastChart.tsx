import { useId, useMemo } from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useI18n } from '../i18n'
import { formatTemp, formatTime } from '../lib/format'
import type { Forecast } from '../services/types'
import { useTheme } from '../state/ThemeContext'

interface ChartPoint {
  time: string
  label: string
  temp: number
  isRisk: boolean
}

function CustomTooltip({
  active,
  payload,
  criticalC,
}: {
  active?: boolean
  payload?: ReadonlyArray<{ payload: ChartPoint }>
  criticalC: number
}) {
  const { t } = useI18n()
  if (!active || !payload || payload.length === 0) return null
  const point = payload[0]?.payload
  if (!point) return null

  const diff = Number((point.temp - criticalC).toFixed(1))
  const isRisk = point.isRisk

  return (
    <div className="min-w-44 rounded-2xl border border-cream-300 bg-surface/95 p-3 text-xs text-charcoal shadow-lift backdrop-blur-md">
      <div className="flex items-center justify-between gap-3">
        <span className="font-semibold text-muted">{point.label}</span>
        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
            isRisk
              ? 'border-danger-100 bg-danger-50 text-danger-700'
              : 'border-forest-200 bg-forest-50 text-forest-800'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${isRisk ? 'bg-danger-500' : 'bg-forest-500'}`}
          />
          {isRisk ? t('forecast.dangerZone') : t('forecast.safeZone')}
        </span>
      </div>
      <p
        className={`mt-1.5 text-lg font-extrabold ${
          isRisk ? 'text-danger-600' : 'text-sky-600'
        }`}
      >
        {formatTemp(point.temp)}
      </p>
      <p className="mt-0.5 text-[11px] text-muted">
        {diff === 0
          ? t('forecast.atThreshold')
          : diff > 0
            ? `+${diff}°C ${t('forecast.aboveThreshold')}`
            : `${Math.abs(diff)}°C ${t('forecast.belowThreshold')}`}
      </p>
    </div>
  )
}

export function ForecastChart({
  forecast,
  criticalC,
}: {
  forecast: Forecast | null
  criticalC: number
}) {
  const { t, language } = useI18n()
  const { isDark } = useTheme()
  const rawId = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const strokeGradId = `fgTempStroke-${rawId}`
  const fillGradId = `fgTempFill-${rawId}`

  const data = useMemo<ChartPoint[]>(() => {
    if (!forecast) return []
    return forecast.hours
      .filter((hour) => hour.temperature_c != null)
      .map((hour) => ({
        time: hour.time,
        label: formatTime(hour.time, language),
        temp: hour.temperature_c as number,
        isRisk: (hour.temperature_c as number) <= criticalC,
      }))
  }, [forecast, criticalC, language])

  if (!forecast || data.length === 0) {
    return <p className="py-8 text-center text-sm text-muted">{t('forecast.noForecast')}</p>
  }

  const temps = data.map((item) => item.temp)
  const minTemp = Math.min(...temps)
  const maxTemp = Math.max(...temps)
  const domainMin = Math.floor(Math.min(minTemp, criticalC) - 2)
  const domainMax = Math.ceil(Math.max(maxTemp, criticalC) + 2)
  const span = Math.max(domainMax - domainMin, 1)
  const splitOffset = Math.min(1, Math.max(0, (domainMax - criticalC) / span))
  const riskHours = data.filter((item) => item.isRisk)

  const safeTopColor = isDark ? '#5bc2f7' : '#1971a4'
  const safeMidColor = isDark ? '#38b275' : '#1b6940'
  const dangerColor = isDark ? '#ef4444' : '#dc2626'
  const gridStroke = isDark ? '#3c2e24' : '#dfd2bc'
  const axisTickColor = isDark ? '#baa795' : '#665242'
  const thresholdTextColor = isDark ? '#fca5a5' : '#991b1b'

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold ${
              minTemp <= criticalC
                ? 'border-danger-100 bg-danger-50 text-danger-700'
                : 'border-sky-200 bg-sky-50 text-sky-700'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                minTemp <= criticalC ? 'bg-danger-500' : 'bg-sky-500'
              }`}
              aria-hidden="true"
            />
            {t('forecast.lowest')}: {formatTemp(minTemp)}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-forest-200 bg-forest-50 px-2.5 py-1 font-semibold text-forest-800">
            <span className="h-2 w-2 rounded-full bg-forest-500" aria-hidden="true" />
            {t('forecast.peakTemp')}: {formatTemp(maxTemp)}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-danger-100 bg-danger-50 px-2.5 py-1 font-semibold text-danger-700">
            <span className="h-0.5 w-3 border-t-2 border-dashed border-danger-600" aria-hidden="true" />
            {t('forecast.threshold')}: {formatTemp(criticalC)}
          </span>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold ${
            riskHours.length > 0
              ? 'border-danger-100 bg-danger-50 text-danger-700'
              : 'border-forest-200 bg-forest-50 text-forest-800'
          }`}
        >
          {riskHours.length > 0
            ? t('forecast.frostHoursCount', { count: String(riskHours.length) })
            : t('forecast.safeZone')}
        </span>
      </div>

      <div
        role="img"
        aria-label={t('forecast.chartLabel')}
        className="h-68 w-full min-w-0 rounded-2xl border border-cream-300/80 bg-cream-50/70 p-2 sm:h-76 sm:p-3"
      >
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <AreaChart data={data} margin={{ top: 16, right: 14, left: 0, bottom: 2 }}>
            <defs>
              <linearGradient id={strokeGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={safeMidColor} />
                <stop offset={`${splitOffset * 100}%`} stopColor={safeTopColor} />
                <stop offset={`${Math.min(100, splitOffset * 100 + 0.5)}%`} stopColor={dangerColor} />
                <stop offset="100%" stopColor={dangerColor} />
              </linearGradient>
              <linearGradient id={fillGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={safeTopColor} stopOpacity={isDark ? 0.28 : 0.24} />
                <stop
                  offset={`${splitOffset * 100}%`}
                  stopColor={safeMidColor}
                  stopOpacity={isDark ? 0.1 : 0.08}
                />
                <stop
                  offset={`${Math.min(100, splitOffset * 100 + 0.5)}%`}
                  stopColor={dangerColor}
                  stopOpacity={isDark ? 0.28 : 0.22}
                />
                <stop offset="100%" stopColor={dangerColor} stopOpacity={0.04} />
              </linearGradient>
            </defs>

            <CartesianGrid stroke={gridStroke} strokeDasharray="4 4" vertical={false} />

            <ReferenceArea
              y1={domainMin}
              y2={criticalC}
              fill={dangerColor}
              fillOpacity={isDark ? 0.11 : 0.07}
              ifOverflow="extendDomain"
            />

            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: axisTickColor }}
              interval="preserveStartEnd"
              tickLine={false}
              axisLine={{ stroke: gridStroke }}
              minTickGap={22}
            />
            <YAxis
              width={42}
              domain={[domainMin, domainMax]}
              tick={{ fontSize: 11, fill: axisTickColor }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(value: number) => `${value}°`}
            />
            <Tooltip
              cursor={{ stroke: safeTopColor, strokeWidth: 1.5, strokeDasharray: '4 4' }}
              content={<CustomTooltip criticalC={criticalC} />}
            />
            <ReferenceLine
              y={criticalC}
              stroke={dangerColor}
              strokeDasharray="6 4"
              strokeWidth={1.75}
              label={{
                value: `${t('forecast.threshold')} ${formatTemp(criticalC)}`,
                position: 'insideTopLeft',
                fill: thresholdTextColor,
                fontSize: 11,
                fontWeight: 700,
              }}
            />
            <Area
              type="monotone"
              dataKey="temp"
              stroke={`url(#${strokeGradId})`}
              strokeWidth={2.75}
              fill={`url(#${fillGradId})`}
              dot={(dotProps) => {
                const { cx, cy, payload, index } = dotProps as {
                  cx?: number
                  cy?: number
                  payload?: ChartPoint
                  index?: number
                }
                if (cx == null || cy == null || !payload) return <g key={index} />
                if (payload.isRisk) {
                  return (
                    <circle
                      key={`risk-${payload.time}`}
                      cx={cx}
                      cy={cy}
                      r={4}
                      fill={dangerColor}
                      stroke={isDark ? '#1d1611' : '#fffdf7'}
                      strokeWidth={1.75}
                    />
                  )
                }
                return (
                  <circle
                    key={`ok-${payload.time}`}
                    cx={cx}
                    cy={cy}
                    r={2.5}
                    fill={safeTopColor}
                    fillOpacity={0.75}
                  />
                )
              }}
              activeDot={{
                r: 6,
                fill: safeTopColor,
                stroke: isDark ? '#1d1611' : '#ffffff',
                strokeWidth: 2,
              }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      {riskHours.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold text-danger-700">{t('forecast.riskWindow')}:</span>
          {riskHours.map((item) => (
            <span
              key={item.time}
              className="rounded-full border border-danger-100 bg-danger-50 px-2.5 py-1 text-xs font-semibold text-danger-700"
            >
              {item.label} · {formatTemp(item.temp)}
            </span>
          ))}
        </div>
      ) : (
        <p className="mt-3 flex items-center gap-2 text-sm text-forest-800">
          <span className="h-2 w-2 rounded-full bg-forest-500" aria-hidden="true" />
          {t('forecast.riskWindowText')}
        </p>
      )}
    </div>
  )
}
