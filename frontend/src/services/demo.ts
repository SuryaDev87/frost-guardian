import type {
  AlertFeed,
  DataAdapter,
  Decision,
  DemoScenario,
  Evaluation,
  Field,
  FieldInput,
  Forecast,
  ForecastHour,
  RiskAssessment,
} from './types'

/**
 * Clearly labelled demo adapter.
 * Reuses the same demo field id, forecast shape, crop thresholds and decision policy as the
 * local backend so the UI matches `python -m frost_agent.cli demo`. It never contacts a
 * network and never claims a real delivery or reply.
 */

const DEMO_FIELDS_KEY = 'fg.demo.fields.v1'

const CRITICAL_C: Record<string, Record<string, number>> = {
  mustard: { seedling: -1.0, flowering: 0.0, pod_filling: 0.0 },
  potato: { vegetative: -0.5, tuber_bulking: 0.0 },
  wheat: { tillering: -3.0, flowering: -1.0, grain_filling: -1.0 },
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
  return { lat, lon, source: `demo:${scenario}`, hours }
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
  ]
  return {
    risk: {
      score,
      confidence,
      worst_hour: worst.hour.time,
      min_temp_c: worst.hour.temperature_c as number,
      effective_min_c: Math.round(worst.effective * 10) / 10,
      critical_c: criticalC,
      crop,
      stage,
      reasons,
    },
    decision: decideRisk(score, confidence, isRecheck),
  }
}

function buildDemoAlerts(fields: Field[], scenario: DemoScenario): AlertFeed {
  const alerts = fields.flatMap((field) => {
    let evaluation: Evaluation
    try {
      evaluation = makeDemoEvaluation(
        makeDemoForecast(scenario, field.lat, field.lon),
        field.crop,
        field.stage,
      )
    } catch {
      return []
    }
    if (evaluation.decision === 'ignore') return []
    const isAlert = evaluation.decision === 'alert'
    return [
      {
        id: `demo-${field.field_id}-${scenario}`,
        field_id: field.field_id,
        field_name: field.name,
        crop: field.crop,
        decision: evaluation.decision,
        severity: isAlert ? 'critical' : 'warning',
        created_at: '2026-01-10T17:00:00',
        channel: 'Demo outbox (simulated)',
        delivery: isAlert ? 'simulated_outbox' : 'not_sent',
        acknowledgement: isAlert ? 'awaiting' : 'not_applicable',
        escalation: isAlert ? 'waiting_period' : 'not_needed',
        message: isAlert
          ? 'Simulated frost warning: low temperature is expected tonight. This is demo data, not a real message.'
          : 'Simulated borderline night: a later weather check is planned. This is demo data.',
        simulated: true,
      } satisfies import('./types').AlertRecord,
    ]
  })
  return { available: true, alerts }
}

let demoFields = seedFields()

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

  async acknowledgeAlert() {
    // Demo alerts are generated from simulated weather; there is no stored reply to change.
  },

  async getForecast(field, scenario = 'frost') {
    return makeDemoForecast(scenario, field.lat, field.lon)
  },

  async evaluateRisk(forecast, crop, stage, isRecheck = false) {
    return makeDemoEvaluation(forecast, crop, stage, isRecheck)
  },

  async listAlerts(fields, scenario = 'frost') {
    return buildDemoAlerts(fields, scenario)
  },
}

export const DEMO_REPLY_WAIT_SECONDS = DEFAULT_REPLY_WAIT_SECONDS
