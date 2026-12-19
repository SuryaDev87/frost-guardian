import { dictionaries } from '../i18n'
import type {
  AiExplanation,
  AlertFeed,
  DataAdapter,
  Decision,
  DemoScenario,
  Evaluation,
  Field,
  FieldInput,
  Forecast,
  ForecastHour,
  Language,
  NotificationFeed,
  NotificationRecord,
  Reminder,
  ReminderRunResult,
  RiskAssessment,
} from './types'

/**
 * Clearly labelled demo adapter.
 * Reuses the same demo forecast shape, provisional crop thresholds and decision policy as
 * the local backend. It never contacts a network and never claims a real delivery or reply.
 * Demo acknowledgements and escalations are stored locally in the browser and labelled
 * simulated.
 */

const DEMO_FIELDS_KEY = 'fg.demo.fields.v1'
export const DEMO_ALERT_STATE_KEY = 'fg.demo.alertState.v1'
const DEMO_REMINDERS_KEY = 'fg.demo.reminders.v1'
const DEMO_NOTIFICATIONS_KEY = 'fg.demo.notifications.v1'
const DEMO_CUSTOM_ALERTS_KEY = 'fg.demo.customAlerts.v1'
const DEMO_DELETED_ALERTS_KEY = 'fg.demo.deletedAlerts.v1'

function readDeletedAlertIds(): string[] {
  try {
    const raw = window.localStorage.getItem(DEMO_DELETED_ALERTS_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(parsed) ? (parsed as string[]) : []
  } catch {
    return []
  }
}

function writeDeletedAlertIds(ids: string[]) {
  try {
    window.localStorage.setItem(DEMO_DELETED_ALERTS_KEY, JSON.stringify(ids))
  } catch {
    // Ignore storage failures.
  }
}

// PROVISIONAL thresholds, mirroring services/risk_engine/data/crop_rules.json.
const CRITICAL_C: Record<string, Record<string, number>> = {
  mustard: { seedling: -1.0, flowering: 0.0, pod_filling: 0.0 },
  potato: { vegetative: -0.5, tuber_bulking: 0.0 },
  wheat: { tillering: -3.0, flowering: -1.0, grain_filling: -1.0 },
  tomato: { seedling: 2.0, flowering: 1.0, fruiting: 1.0 },
  peas: { seedling: -2.0, flowering: 0.0, pod_filling: 0.0 },
  chickpea: { seedling: -2.0, flowering: 0.0, pod_filling: 0.0 },
  barley: { tillering: -4.0, flowering: -1.0, grain_filling: -1.0 },
  lentil: { seedling: -2.0, flowering: 0.0, pod_filling: 0.0 },
  onion: { seedling: 0.0, vegetative: -1.0, bulb_development: 0.0 },
}

const DEMO_RECOMMENDATIONS: Record<string, string[]> = {
  mustard: [
    'Flowering mustard is very frost-sensitive. Light watering before midnight can help if the field is dry.',
    'Prepare smoke at the field edge where permitted. This is general guidance, not expert advice.',
  ],
  wheat: [
    'Flowering wheat is sensitive to frost. Consider light watering before midnight if the field is dry.',
    'Prepare smoke at the field edge where permitted. This is general guidance, not expert advice.',
  ],
  tomato: [
    'Tomato plants are frost-sensitive. Cover plants where possible and keep the soil lightly moist.',
    'This is general guidance, not expert advice.',
  ],
}

const DEMO_RECOMMENDATIONS_HI: Record<string, string[]> = {
  mustard: [
    'फूल अवस्था में सरसों पाले के प्रति बहुत संवेदनशील है। खेत सूखा हो तो आधी रात से पहले हल्की सिंचाई करें।',
    'जहाँ अनुमति हो खेत के किनारे धुआँ की तैयारी रखें। यह सामान्य सलाह है, विशेषज्ञ सलाह नहीं।',
  ],
  wheat: [
    'फूलते समय गेहूँ पाले के प्रति संवेदनशील है। खेत सूखा हो तो आधी रात से पहले हल्की सिंचाई करें।',
    'जहाँ अनुमति हो खेत के किनारे धुआँ की तैयारी रखें। यह सामान्य सलाह है, विशेषज्ञ सलाह नहीं।',
  ],
  tomato: [
    'टमाटर पाले के प्रति संवेदनशील है। जहाँ संभव हो पौधों को ढकें और मिट्टी हल्की नम रखें।',
    'यह सामान्य सलाह है, विशेषज्ञ सलाह नहीं।',
  ],
}

const WATCH_BAND_C = 3.0
const DEFAULT_REPLY_WAIT_SECONDS = 2700

const DEMO_TEMPS: Record<DemoScenario, number[]> = {
  frost: [9, 7, 5, 3, 2, 1, 1, 0.5, 0, -0.5, -1, -1, -0.5, 0, 2, 5, 8, 10],
  mild: [14, 13, 12, 11, 10, 10, 9, 9, 9, 8, 8, 8, 9, 10, 12, 14, 16, 17],
  borderline: [8, 6, 4, 3, 2, 1.5, 1, 0.5, 0, 0, -0.5, -0.5, 0, 0.5, 2, 4, 6, 8],
}

const DEMO_SKY: Record<DemoScenario, { cloud: number; wind: number }> = {
  frost: { cloud: 5, wind: 3 },
  mild: { cloud: 80, wind: 14 },
  borderline: { cloud: 90, wind: 15 },
}

interface DemoAlertState {
  acknowledged?: boolean
  escalated?: boolean
}

function readAlertState(): Record<string, DemoAlertState> {
  try {
    const raw = window.localStorage.getItem(DEMO_ALERT_STATE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, DemoAlertState>) : {}
  } catch {
    return {}
  }
}

function writeAlertState(state: Record<string, DemoAlertState>) {
  try {
    window.localStorage.setItem(DEMO_ALERT_STATE_KEY, JSON.stringify(state))
  } catch {
    // Demo state still works in memory for the current render.
  }
}

export function resetDemoAlertState() {
  try {
    window.localStorage.removeItem(DEMO_ALERT_STATE_KEY)
  } catch {
    // Ignore storage errors.
  }
}

function seedFields(): Field[] {
  return [
    {
      field_id: '8ef1a744',
      name: "Papa's mustard field",
      child_name: 'Aarav',
      parent_name: 'Papa',
      crop: 'mustard',
      stage: 'flowering',
      lat: 26.2183,
      lon: 78.1828,
      location_name: 'Gwalior, Madhya Pradesh',
      language: 'hi',
    },
  ]
}

function readStoredFields(): Field[] {
  try {
    const raw = window.localStorage.getItem(DEMO_FIELDS_KEY)
    if (!raw) return seedFields()
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return seedFields()
    return parsed as Field[]
  } catch {
    return seedFields()
  }
}

function writeStoredFields(fields: Field[]) {
  try {
    window.localStorage.setItem(DEMO_FIELDS_KEY, JSON.stringify(fields))
  } catch {
    // Storage may be unavailable (private mode). The demo still works in memory.
  }
}

export function makeDemoForecast(scenario: DemoScenario, lat: number, lon: number): Forecast {
  const temps = DEMO_TEMPS[scenario]
  const { cloud, wind } = DEMO_SKY[scenario]
  const start = new Date('2026-01-10T18:00:00')
  const hours: ForecastHour[] = temps.map((temperature_c, index) => {
    const stamp = new Date(start.getTime() + index * 3600_000)
    const iso = `${stamp.getFullYear()}-${String(stamp.getMonth() + 1).padStart(2, '0')}-${String(
      stamp.getDate(),
    ).padStart(2, '0')}T${String(stamp.getHours()).padStart(2, '0')}:00`
    return {
      time: iso,
      temperature_c,
      dew_point_c: temperature_c - 3,
      wind_kmh: wind,
      cloud_cover_pct: cloud,
      humidity_pct: 60,
    }
  })
  return {
    lat,
    lon,
    source: `demo:${scenario}`,
    simulated: true,
    fetched_at: '2026-01-10T17:00:00+00:00',
    forecast_period: {
      start: hours[0]?.time ?? '',
      end: hours[hours.length - 1]?.time ?? '',
    },
    hours,
  }
}

function radiativeAdjustmentC(cloudPct: number | null | undefined, windKmh: number | null | undefined) {
  if (cloudPct == null || windKmh == null) return 0
  if (cloudPct < 30 && windKmh < 7) return 2
  if (cloudPct < 50 && windKmh < 12) return 1
  return 0
}

function scoreFor(effectiveMinC: number, criticalC: number): number {
  const watchC = criticalC + WATCH_BAND_C
  if (effectiveMinC >= watchC) return 0
  if (effectiveMinC >= criticalC) {
    return Math.round((69 * (watchC - effectiveMinC)) / WATCH_BAND_C)
  }
  const depth = Math.min(criticalC - effectiveMinC, WATCH_BAND_C)
  return Math.round(70 + (30 * depth) / WATCH_BAND_C)
}

function riskLevelForScore(score: number): RiskAssessment['risk_level'] {
  if (score >= 90) return 'critical'
  if (score >= 70) return 'high'
  if (score >= 40) return 'moderate'
  return 'low'
}

function confidenceFor(effectiveMinC: number, criticalC: number): RiskAssessment['confidence'] {
  const margin = Math.abs(effectiveMinC - criticalC)
  if (margin >= 2) return 'high'
  if (margin >= 1) return 'medium'
  return 'low'
}

export function decideRisk(score: number, confidence: string, isRecheck = false): Decision {
  if (score >= 70 && confidence !== 'low') return 'alert'
  if (score >= 40) {
    if (!isRecheck) return 'recheck'
    return score >= 55 ? 'alert' : 'ignore'
  }
  return 'ignore'
}

export function makeDemoEvaluation(
  forecast: Forecast,
  crop: string,
  stage: string,
  isRecheck = false,
  fieldId?: string,
): Evaluation {
  const criticalC = CRITICAL_C[crop]?.[stage]
  if (criticalC === undefined) {
    throw new Error(`Demo data does not have a threshold for ${crop} / ${stage}.`)
  }
  const usable = (forecast.hours ?? [])
    .filter((hour) => hour.temperature_c != null)
    .map((hour) => {
      const adjustment = radiativeAdjustmentC(hour.cloud_cover_pct, hour.wind_kmh)
      return { effective: (hour.temperature_c as number) - adjustment, hour, adjustment }
    })
  if (usable.length === 0) throw new Error('The forecast has no usable temperature data.')

  const worst = usable.reduce((best, item) => (item.effective < best.effective ? item : best))
  const score = scoreFor(worst.effective, criticalC)
  const confidence = confidenceFor(worst.effective, criticalC)
  const reasons = [
    `Forecast low ${worst.hour.temperature_c?.toFixed(1)}°C at ${worst.hour.time}`,
    ...(worst.adjustment
      ? [`Clear, calm sky: crop surface may be ~${worst.adjustment.toFixed(0)}°C colder than the air`]
      : []),
    `${crop} (${stage}) damage threshold: ${criticalC.toFixed(1)}°C`,
    'Crop threshold is provisional and not yet verified by an agriculture expert',
  ]
  const decision = decideRisk(score, confidence, isRecheck)
  const recommendations = DEMO_RECOMMENDATIONS[crop] ?? [
    'This crop threshold is provisional. Check plants in the morning and ask a local agriculture advisor.',
  ]
  const recommendationsHi = DEMO_RECOMMENDATIONS_HI[crop] ?? [
    'यह फसल सीमा अस्थायी है। सुबह पौधे देखें और स्थानीय कृषि सलाहकार से पूछें।',
  ]
  return {
    risk: {
      score,
      risk_level: riskLevelForScore(score),
      confidence,
      worst_hour: worst.hour.time,
      min_temp_c: worst.hour.temperature_c as number,
      effective_min_c: Math.round(worst.effective * 10) / 10,
      critical_c: criticalC,
      crop,
      stage,
      reasons,
      recommendations,
      recommendations_hi: recommendationsHi,
      provisional_threshold: true,
      data_quality: {
        usable_hours: usable.length,
        total_hours: (forecast.hours ?? []).length,
        missing_ratio: 0,
        sufficient: true,
      },
      forecast_source: forecast.source,
      forecast_period: forecast.forecast_period ?? null,
      evaluated_at: '2026-01-10T17:00:00+00:00',
      field_id: fieldId ?? null,
      advice_note:
        'General guidance only, not expert agricultural advice. Following it does not guarantee protection from frost damage.',
    },
    decision,
    risk_level: decision === 'alert' ? 'warning' : decision === 'recheck' ? 'watch' : 'safe',
    evaluation: {
      field_id: fieldId ?? null,
      crop,
      stage,
      decision,
      risk_level: riskLevelForScore(score),
      evaluated_at: '2026-01-10T17:00:00+00:00',
      forecast_source: forecast.source,
      forecast_period: forecast.forecast_period ?? null,
      recommendations,
      recommendations_hi: recommendationsHi,
      advice_note:
        'General guidance only, not expert agricultural advice. Following it does not guarantee protection from frost damage.',
    },
  }
}

function readCustomAlerts(): import('./types').AlertRecord[] {
  try {
    const raw = window.localStorage.getItem(DEMO_CUSTOM_ALERTS_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(parsed) ? (parsed as import('./types').AlertRecord[]) : []
  } catch {
    return []
  }
}

function writeCustomAlerts(items: import('./types').AlertRecord[]) {
  try {
    window.localStorage.setItem(DEMO_CUSTOM_ALERTS_KEY, JSON.stringify(items))
  } catch {
    // Demo alerts still work in memory.
  }
}

function buildDemoAlerts(fields: Field[], scenario: DemoScenario): AlertFeed {
  const state = readAlertState()
  const custom = readCustomAlerts().map((item) => {
    const stored = state[item.id] ?? {}
    const acknowledged = Boolean(stored.acknowledged)
    const escalated = !acknowledged && Boolean(stored.escalated)
    return {
      ...item,
      acknowledgement: (acknowledged ? 'confirmed' : 'awaiting') as import('./types').AckState,
      escalation: (acknowledged
        ? 'not_needed'
        : escalated
          ? 'escalated'
          : 'waiting_period') as import('./types').EscalationState,
    }
  })
  const deletedIds = new Set(readDeletedAlertIds())
  const alerts = fields.flatMap((field) => {
    let evaluation: Evaluation
    try {
      evaluation = makeDemoEvaluation(
        makeDemoForecast(scenario, field.lat, field.lon),
        field.crop,
        field.stage,
        false,
        field.field_id,
      )
    } catch {
      return []
    }
    if (evaluation.decision === 'ignore') return []
    const isAlert = evaluation.decision === 'alert'
    const id = `demo-${field.field_id}-${scenario}`
    if (deletedIds.has(id)) return []
    const stored = state[id] ?? {}
    const acknowledged = isAlert && Boolean(stored.acknowledged)
    const escalated = isAlert && !acknowledged && Boolean(stored.escalated)
    return [
      {
        id,
        field_id: field.field_id,
        field_name: field.name,
        crop: field.crop,
        decision: evaluation.decision,
        severity: isAlert ? 'critical' : 'warning',
        created_at: '2026-01-10T17:00:00',
        channel: 'Demo outbox (simulated)',
        delivery: isAlert ? 'simulated_outbox' : 'not_sent',
        acknowledgement: isAlert ? (acknowledged ? 'confirmed' : 'awaiting') : 'not_applicable',
        escalation: isAlert
          ? acknowledged
            ? 'not_needed'
            : escalated
              ? 'escalated'
              : 'waiting_period'
          : 'not_needed',
        message: isAlert
          ? 'Simulated frost warning: low temperature is expected tonight. This is demo data, not a real message.'
          : 'Simulated borderline night: a later weather check is planned. This is demo data.',
        simulated: true,
      } satisfies import('./types').AlertRecord,
    ]
  })
  return { available: true, alerts: [...custom, ...alerts] }
}

let demoFields = seedFields()

function readStoredReminders(): Reminder[] {
  try {
    const raw = window.localStorage.getItem(DEMO_REMINDERS_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(parsed) ? (parsed as Reminder[]) : []
  } catch {
    return []
  }
}

function writeStoredReminders(reminders: Reminder[]) {
  try {
    window.localStorage.setItem(DEMO_REMINDERS_KEY, JSON.stringify(reminders))
  } catch {
    // Demo reminders still work in memory for this render.
  }
}

function readStoredNotifications(): NotificationRecord[] {
  try {
    const raw = window.localStorage.getItem(DEMO_NOTIFICATIONS_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(parsed) ? (parsed as NotificationRecord[]) : []
  } catch {
    return []
  }
}

function writeStoredNotifications(notifications: NotificationRecord[]) {
  try {
    window.localStorage.setItem(DEMO_NOTIFICATIONS_KEY, JSON.stringify(notifications))
  } catch {
    // Demo notifications still work in memory for this render.
  }
}

function buildDemoNotificationFeed(fieldId?: string): NotificationFeed {
  const fields = readStoredFields()
  const alerts = buildDemoAlerts(fields, 'frost').alerts.map(
    (alert): NotificationRecord => ({
      id: alert.id,
      field_id: alert.field_id,
      field_name: alert.field_name,
      crop: alert.crop,
      type: 'frost_alert',
      title: 'Frost warning',
      message: alert.message,
      risk_level: alert.severity,
      decision: alert.decision,
      alert_id: alert.id,
      created_at: alert.created_at,
      acknowledgement_status:
        alert.acknowledgement === 'confirmed' ? 'acknowledged' : 'pending',
      channel: alert.channel,
      delivery_status: 'simulated_outbox',
      simulated: true,
      source: 'alert',
      in_app: true,
      delivery: 'simulated_outbox',
      acknowledgement: alert.acknowledgement,
    }),
  )
  const stored = readStoredNotifications().filter((item) => {
    if (!fieldId) return true
    return item.field_id === fieldId
  })
  const merged = [...alerts, ...stored]
    .filter((item) => !fieldId || item.field_id === fieldId)
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
  return {
    available: true,
    notifications: merged,
    count: merged.length,
    unreadCount: merged.filter((item) => item.acknowledgement === 'awaiting').length,
  }
}

export const demoAdapter: DataAdapter = {
  mode: 'demo',
  isDemo: true,

  async listFields() {
    demoFields = readStoredFields()
    return demoFields
  },

  async getField(fieldId) {
    demoFields = readStoredFields()
    return demoFields.find((field) => field.field_id === fieldId) ?? null
  },

  async createField(input: FieldInput) {
    demoFields = readStoredFields()
    const field: Field = {
      field_id: `demo${Math.random().toString(16).slice(2, 10)}`,
      name: input.name.trim(),
      child_name: input.child_name.trim(),
      parent_name: input.parent_name.trim(),
      crop: input.crop.toLowerCase(),
      stage: input.stage.toLowerCase(),
      lat: input.lat,
      lon: input.lon,
      location_name: input.location_name?.trim() || undefined,
      contact_phone: input.contact_phone?.trim() || undefined,
      child_phone: input.child_phone?.trim() || undefined,
      whatsapp_consent: input.whatsapp_consent,
      child_chat_id: input.child_chat_id?.trim() || undefined,
      language: 'hi',
    }
    demoFields = [...demoFields, field]
    writeStoredFields(demoFields)
    return field
  },

  async updateField(fieldId, update) {
    demoFields = readStoredFields()
    const index = demoFields.findIndex((field) => field.field_id === fieldId)
    if (index < 0) throw new Error('Field not found.')
    const current = demoFields[index]
    const updated: Field = {
      ...current,
      ...(update.name !== undefined ? { name: update.name.trim() } : {}),
      ...(update.parent_name !== undefined ? { parent_name: update.parent_name.trim() } : {}),
      ...(update.child_name !== undefined ? { child_name: update.child_name.trim() } : {}),
      ...(update.crop !== undefined ? { crop: update.crop } : {}),
      ...(update.stage !== undefined ? { stage: update.stage } : {}),
      ...(update.lat !== undefined ? { lat: update.lat } : {}),
      ...(update.lon !== undefined ? { lon: update.lon } : {}),
      ...(update.location_name !== undefined
        ? { location_name: update.location_name.trim() || undefined }
        : {}),
      ...(update.contact_phone !== undefined
        ? { contact_phone: update.contact_phone.trim() || undefined }
        : {}),
      ...(update.child_phone !== undefined
        ? { child_phone: update.child_phone.trim() || undefined }
        : {}),
      ...(update.whatsapp_consent !== undefined
        ? { whatsapp_consent: update.whatsapp_consent }
        : {}),
      ...(update.parent_chat_id !== undefined
        ? { parent_chat_id: update.parent_chat_id.trim() || undefined }
        : {}),
      ...(update.child_chat_id !== undefined
        ? { child_chat_id: update.child_chat_id.trim() || undefined }
        : {}),
    }
    demoFields = [...demoFields.slice(0, index), updated, ...demoFields.slice(index + 1)]
    writeStoredFields(demoFields)
    return updated
  },

  async deleteField(fieldId) {
    demoFields = readStoredFields()
    const next = demoFields.filter((field) => field.field_id !== fieldId)
    if (next.length === demoFields.length) throw new Error('Field not found.')
    demoFields = next
    writeStoredFields(demoFields)
  },

  async acknowledgeAlert(alertId) {
    const state = readAlertState()
    state[alertId] = { ...(state[alertId] ?? {}), acknowledged: true }
    writeAlertState(state)
  },

  async deleteAlert(alertId) {
    const custom = readCustomAlerts()
    const filtered = custom.filter((item) => item.id !== alertId)
    if (filtered.length !== custom.length) {
      writeCustomAlerts(filtered)
    } else {
      const deleted = new Set(readDeletedAlertIds())
      deleted.add(alertId)
      writeDeletedAlertIds(Array.from(deleted))
    }
    const state = readAlertState()
    if (alertId in state) {
      delete state[alertId]
      writeAlertState(state)
    }
  },

  async escalateAlert(alertId) {
    const state = readAlertState()
    state[alertId] = {
      ...(state[alertId] ?? {}),
      acknowledged: false,
      escalated: true,
    }
    writeAlertState(state)
  },

  async explainRisk(fieldId, language, question = '') {
    const fields = readStoredFields()
    const field = fields.find((item) => item.field_id === fieldId)
    if (!field) throw new Error('Field not found.')
    const dict =
      dictionaries[(language as Language) in dictionaries ? (language as Language) : 'en']
    const qSuffix = question.trim() ? ` ("${question.trim()}")` : ''
    const explanation: AiExplanation = {
      field_id: fieldId,
      language,
      ai_generated: false,
      model_provider: 'demo-template',
      explanation: dict['ai.demoExplanation'].replace('{question}', qSuffix),
      source: dict['ai.demoSourceLabel'],
    }
    return explanation
  },

  async getForecast(field, scenario = 'frost') {
    return makeDemoForecast(scenario, field.lat, field.lon)
  },

  async evaluateRisk(forecast, crop, stage, isRecheck = false, fieldId) {
    return makeDemoEvaluation(forecast, crop, stage, isRecheck, fieldId)
  },

  async saveRiskEvaluation() {},

  async listAlerts(fields, scenario = 'frost') {
    return buildDemoAlerts(fields, scenario)
  },

  async listReminders(fieldId?: string) {
    const reminders = readStoredReminders()
    return fieldId ? reminders.filter((item) => item.field_id === fieldId) : reminders
  },

  async createReminder(fieldId: string, intervalHours: number, message = '') {
    const reminders = readStoredReminders()
    const now = new Date()
    const existing = reminders.find((item) => item.field_id === fieldId)
    const cleanMsg = message.trim()
    const record: Reminder = {
      id: existing?.id ?? `rm_demo_${fieldId}`,
      field_id: fieldId,
      interval_hours: intervalHours,
      message: cleanMsg || null,
      due_at: new Date(now.getTime() + intervalHours * 3600_000).toISOString(),
      created_at: existing?.created_at ?? now.toISOString(),
      updated_at: now.toISOString(),
      last_checked_at: null,
      last_check_status: null,
      last_risk_level: null,
      last_decision: null,
      last_score: null,
      rescheduled: Boolean(existing),
    }
    writeStoredReminders([...reminders.filter((item) => item.field_id !== fieldId), record])
    return record
  },

  async cancelReminder(reminderId: string) {
    writeStoredReminders(readStoredReminders().filter((item) => item.id !== reminderId))
  },

  async listNotifications(fieldId?: string) {
    return buildDemoNotificationFeed(fieldId)
  },

  async sendTestNotification(fieldId?: string, fieldName?: string) {
    const now = new Date().toISOString()
    const record: NotificationRecord = {
      id: `nt_demo_${Math.random().toString(16).slice(2, 10)}`,
      field_id: fieldId,
      field_name: fieldName,
      type: 'test',
      title: 'Test notification',
      message:
        'Simulated test in-app notification. Demo mode does not send external messages.',
      created_at: now,
      acknowledgement_status: 'pending',
      channel: 'demo_inapp',
      delivery_status: 'simulated_outbox',
      simulated: true,
      source: 'notification',
      in_app: true,
      delivery: 'simulated_outbox',
      acknowledgement: 'awaiting',
    }
    writeStoredNotifications([record, ...readStoredNotifications()])
    return record
  },

  async sendTestAlert(field) {
    const targetField = field ?? readStoredFields()[0]
    const now = new Date().toISOString()
    const record: import('./types').AlertRecord = {
      id: `demo-manual-${Math.random().toString(16).slice(2, 10)}`,
      field_id: targetField?.field_id ?? '8ef1a744',
      field_name: targetField?.name ?? "Papa's mustard field",
      crop: targetField?.crop ?? 'mustard',
      decision: 'alert',
      severity: 'critical',
      created_at: now,
      channel: 'Demo outbox (simulated)',
      delivery: 'simulated_outbox',
      acknowledgement: 'awaiting',
      escalation: 'waiting_period',
      message:
        'Simulated frost warning: low temperature is expected tonight. This is demo data, not a real message.',
      simulated: true,
    }
    writeCustomAlerts([record, ...readCustomAlerts()])
    return record
  },

  async acknowledgeNotification(notificationId: string) {
    if (notificationId.startsWith('demo-')) {
      const state = readAlertState()
      state[notificationId] = { ...(state[notificationId] ?? {}), acknowledged: true }
      writeAlertState(state)
      return
    }
    const now = new Date().toISOString()
    writeStoredNotifications(
      readStoredNotifications().map((item) =>
        item.id === notificationId
          ? {
              ...item,
              acknowledgement_status: 'acknowledged',
              acknowledged_at: now,
              acknowledgement: 'confirmed',
            }
          : item,
      ),
    )
  },

  async deleteNotification(notificationId: string) {
    if (notificationId.startsWith('demo-')) {
      await demoAdapter.deleteAlert(notificationId)
      return
    }
    writeStoredNotifications(
      readStoredNotifications().filter((item) => item.id !== notificationId),
    )
  },

  async runDueReminders(): Promise<ReminderRunResult> {
    const now = new Date()
    const fields = readStoredFields()
    const reminders = readStoredReminders()
    const events: ReminderRunResult['events'] = []
    const notifications: NotificationRecord[] = []
    const nextReminders: Reminder[] = []
    for (const reminder of reminders) {
      if (new Date(reminder.due_at).getTime() > now.getTime()) {
        nextReminders.push(reminder)
        continue
      }
      const field = fields.find((item) => item.field_id === reminder.field_id)
      if (!field) {
        events.push({
          phase: 'reminder',
          field_id: reminder.field_id,
          decision: 'field_missing',
        })
        continue
      }
      const evaluation = makeDemoEvaluation(
        makeDemoForecast('frost', field.lat, field.lon),
        field.crop,
        field.stage,
        false,
        field.field_id,
      )
      const customNote = (reminder.message ?? '').trim()
      const notification: NotificationRecord = {
        id: `nt_demo_${Math.random().toString(16).slice(2, 10)}`,
        field_id: field.field_id,
        field_name: field.name,
        crop: field.crop,
        custom_note: customNote || null,
        type: 'reminder',
        title: `Simulated risk update: ${evaluation.risk.risk_level}`,
        message: `${customNote ? `Reminder note: ${customNote}. ` : ''}Simulated scheduled check: ${evaluation.risk.risk_level} frost risk, forecast low ${evaluation.risk.min_temp_c}°C. ${evaluation.risk.recommendations?.[0] ?? ''}`,
        risk_level: evaluation.risk.risk_level,
        decision: evaluation.decision,
        recommendation: evaluation.risk.recommendations?.[0] ?? null,
        worst_hour: evaluation.risk.worst_hour,
        min_temp_c: evaluation.risk.min_temp_c,
        score: evaluation.risk.score,
        check_status: 'ok',
        created_at: now.toISOString(),
        acknowledgement_status: 'pending',
        channel: 'demo_inapp',
        delivery_status: 'simulated_outbox',
        simulated: true,
        source: 'notification',
        in_app: true,
        delivery: 'simulated_outbox',
        acknowledgement: 'awaiting',
      }
      notifications.push(notification)
      nextReminders.push({
        ...reminder,
        due_at: new Date(now.getTime() + reminder.interval_hours * 3600_000).toISOString(),
        updated_at: now.toISOString(),
        last_checked_at: now.toISOString(),
        last_check_status: 'ok',
        last_risk_level: evaluation.risk.risk_level ?? null,
        last_decision: evaluation.decision,
        last_score: evaluation.risk.score,
      })
      events.push({
        phase: 'reminder',
        field_id: field.field_id,
        decision: evaluation.decision,
        risk_level: evaluation.risk.risk_level,
        notification_id: notification.id,
        simulated: true,
      })
    }
    writeStoredReminders(nextReminders)
    if (notifications.length > 0) {
      writeStoredNotifications([...notifications, ...readStoredNotifications()])
    }
    return { events, count: events.length }
  },
}

export const DEMO_REPLY_WAIT_SECONDS = DEFAULT_REPLY_WAIT_SECONDS
