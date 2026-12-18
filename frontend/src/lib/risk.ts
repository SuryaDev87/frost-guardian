import type { Decision, Forecast, RiskLevel } from '../services/types'

export function riskLevelFromDecision(decision: Decision): RiskLevel {
  if (decision === 'alert') return 'warning'
  if (decision === 'recheck') return 'watch'
  return 'safe'
}

export function riskLevelFromScore(score: number): RiskLevel {
  if (score >= 70) return 'warning'
  if (score >= 40) return 'watch'
  return 'safe'
}

export function firstForecastTemp(forecast: Forecast | null): number | null {
  if (!forecast) return null
  for (const hour of forecast.hours) {
    if (hour.temperature_c != null) return hour.temperature_c
  }
  return null
}

export function statusTitleKey(level: RiskLevel) {
  if (level === 'warning') return 'status.warning.title' as const
  if (level === 'watch') return 'status.watch.title' as const
  if (level === 'unknown') return 'status.unknown.title' as const
  return 'status.safe.title' as const
}

export function statusSubtitleKey(level: RiskLevel) {
  if (level === 'warning') return 'status.warning.subtitle' as const
  if (level === 'watch') return 'status.watch.subtitle' as const
  if (level === 'unknown') return 'status.unknown.subtitle' as const
  return 'status.safe.subtitle' as const
}

export function actionKey(level: RiskLevel) {
  if (level === 'warning') return 'dashboard.actionWarning' as const
  if (level === 'watch') return 'dashboard.actionWatch' as const
  if (level === 'unknown') return 'dashboard.actionUnknown' as const
  return 'dashboard.actionSafe' as const
}

export function decisionKey(decision: Decision) {
  if (decision === 'alert') return 'decision.alert' as const
  if (decision === 'recheck') return 'decision.recheck' as const
  return 'decision.ignore' as const
}
