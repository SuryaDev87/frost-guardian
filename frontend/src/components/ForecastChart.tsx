import { useMemo } from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useI18n } from '../i18n'
import { formatTemp, formatTime } from '../lib/format'
import type { Forecast } from '../services/types'

export function ForecastChart({
  forecast,
  criticalC,
}: {
  forecast: Forecast | null
  criticalC: number
}) {
  const { t, language } = useI18n()

  const data = useMemo(() => {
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

  const riskHours = data.filter((item) => item.isRisk)

  return (
    <div>
      <div
        role="img"
        aria-label={t('forecast.chartLabel')}
        className="h-64 w-full sm:h-72"
      >
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 12, right: 14, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="fgTempFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1f6a45" stopOpacity={0.28} />
                <stop offset="100%" stopColor="#1f6a45" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="#e3dbc5" strokeDasharray="4 4" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: '#5b6a60' }}
              interval="preserveStartEnd"
              tickLine={false}
              axisLine={{ stroke: '#e3dbc5' }}
              minTickGap={22}
            />
            <YAxis
              width={42}
              tick={{ fontSize: 11, fill: '#5b6a60' }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(value: number) => `${value}°`}
            />
            <Tooltip
              formatter={(value) => [formatTemp(Number(value)), t('common.temperature')]}
              labelFormatter={(label) => String(label)}
              contentStyle={{
                borderRadius: 12,
                border: '1px solid #e3dbc5',
                fontSize: 13,
                boxShadow: '0 8px 24px -12px rgba(24,34,28,0.25)',
              }}
            />
            <ReferenceLine
              y={criticalC}
              stroke="#b91c1c"
              strokeDasharray="6 4"
              strokeWidth={1.5}
              label={{
                value: `${t('forecast.threshold')} ${formatTemp(criticalC)}`,
                position: 'insideTopLeft',
                fill: '#991b1b',
                fontSize: 11,
              }}
            />
            <Area
              type="monotone"
              dataKey="temp"
              stroke="#1f6a45"
              strokeWidth={2.5}
              fill="url(#fgTempFill)"
              dot={{ r: 2.5, fill: '#1f6a45', strokeWidth: 0 }}
              activeDot={{ r: 5, fill: '#14532d' }}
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
        <p className="mt-3 text-sm text-muted">{t('forecast.riskWindowText')}</p>
      )}
    </div>
  )
}
