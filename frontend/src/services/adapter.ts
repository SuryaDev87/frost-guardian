import { demoAdapter } from './demo'
import { apiAdapter } from './http'
import type { DataAdapter, DemoScenario } from './types'

function resolveAdapter(): DataAdapter {
  const explicitMode = (import.meta.env.VITE_FG_DATA_MODE ?? '').trim().toLowerCase()
  const hasBaseUrl = Boolean((import.meta.env.VITE_FG_API_BASE_URL ?? '').trim())
  const useApi = explicitMode === 'api' || (!explicitMode && hasBaseUrl)
  return useApi ? apiAdapter : demoAdapter
}

export const dataAdapter: DataAdapter = {
  get mode() {
    return resolveAdapter().mode
  },
  get isDemo() {
    return resolveAdapter().isDemo
  },
  get createAlert() {
    return resolveAdapter().createAlert
  },
  listFields: () => resolveAdapter().listFields(),
  getField: (fieldId) => resolveAdapter().getField(fieldId),
  createField: (input) => resolveAdapter().createField(input),
  updateField: (fieldId, update) => resolveAdapter().updateField(fieldId, update),
  deleteField: (fieldId) => resolveAdapter().deleteField(fieldId),
  acknowledgeAlert: (alertId) => resolveAdapter().acknowledgeAlert(alertId),
  escalateAlert: (alertId) => resolveAdapter().escalateAlert(alertId),
  deleteAlert: (alertId) => resolveAdapter().deleteAlert(alertId),
  explainRisk: (fieldId, language, question) =>
    resolveAdapter().explainRisk(fieldId, language, question),
  getForecast: (field, scenario) => resolveAdapter().getForecast(field, scenario),
  evaluateRisk: (forecast, crop, stage, isRecheck, fieldId) =>
    resolveAdapter().evaluateRisk(forecast, crop, stage, isRecheck, fieldId),
  saveRiskEvaluation: (fieldId, evaluation) =>
    resolveAdapter().saveRiskEvaluation(fieldId, evaluation),
  listAlerts: (fields, scenario) => resolveAdapter().listAlerts(fields, scenario),
  listReminders: (fieldId) => resolveAdapter().listReminders(fieldId),
  createReminder: (fieldId, intervalHours, message) =>
    resolveAdapter().createReminder(fieldId, intervalHours, message),
  cancelReminder: (reminderId) => resolveAdapter().cancelReminder(reminderId),
  listNotifications: (fieldId) => resolveAdapter().listNotifications(fieldId),
  sendTestNotification: (fieldId, fieldName) =>
    resolveAdapter().sendTestNotification(fieldId, fieldName),
  sendTestAlert: (field) => resolveAdapter().sendTestAlert(field),
  acknowledgeNotification: (notificationId) =>
    resolveAdapter().acknowledgeNotification(notificationId),
  deleteNotification: (notificationId) => resolveAdapter().deleteNotification(notificationId),
  runDueReminders: () => resolveAdapter().runDueReminders(),
}

const envScenario = (import.meta.env.VITE_FG_DEMO_SCENARIO ?? '').trim().toLowerCase()
const scenarios: DemoScenario[] = ['frost', 'mild', 'borderline']

export const defaultDemoScenario: DemoScenario = scenarios.includes(envScenario as DemoScenario)
  ? (envScenario as DemoScenario)
  : 'frost'
