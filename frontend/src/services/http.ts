import type {
  AlertFeed,
  DataAdapter,
  DemoScenario,
  Evaluation,
  Field,
  FieldInput,
  Forecast,
} from './types'

/**
 * HTTP adapter for the existing Frost Guardian API (contracts/openapi.yaml).
 * Endpoints used: GET/POST /fields, GET /fields/{id}, GET /forecast, POST /risk/evaluate.
 * Missing endpoints: alert history, reply status, contact editing. The UI shows honest
 * "not available" states for those. No secrets belong in this file.
 */

const LABELS_KEY = 'fg.api.fieldLabels.v1'

export class ApiError extends Error {
  status: number

  constructor(message: string, status = 0) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

function baseUrl(): string {
  const configured = (import.meta.env.VITE_FG_API_BASE_URL ?? '').trim().replace(/\/+$/, '')
  if (!configured) {
    throw new ApiError(
      'No API address is set. Add VITE_FG_API_BASE_URL to frontend/.env, or use demo mode.',
    )
  }
  return configured
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${baseUrl()}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    })
  } catch {
    throw new ApiError('Could not reach the weather service. Check your connection and try again.')
  }
  let body: unknown
  try {
    body = await response.json()
  } catch {
    body = null
  }
  if (!response.ok) {
    const message =
      body && typeof body === 'object' && 'error' in body
        ? String((body as { error: unknown }).error)
        : `The service returned an error (${response.status}).`
    throw new ApiError(message, response.status)
  }
  return body as T
}

type LocalLabels = Record<string, { name?: string; contact_phone?: string }>

function readLabels(): LocalLabels {
  try {
    return JSON.parse(window.localStorage.getItem(LABELS_KEY) ?? '{}') as LocalLabels
  } catch {
    return {}
  }
}

function writeLabels(labels: LocalLabels) {
  try {
    window.localStorage.setItem(LABELS_KEY, JSON.stringify(labels))
  } catch {
    // Ignore storage failures; labels are a convenience only.
  }
}

interface BackendField {
  field_id: string
  child_name: string
  parent_name: string
  crop: string
  stage: string
  lat: number
  lon: number
  language?: string
  parent_chat_id?: string
  child_chat_id?: string
}

function titleCase(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value
}

function withLabel(field: BackendField, labels: LocalLabels): Field {
  const local = labels[field.field_id] ?? {}
  return {
    ...field,
    name: local.name ?? `${titleCase(field.crop)} field`,
    contact_phone: local.contact_phone,
  }
}

export const apiAdapter: DataAdapter = {
  mode: 'api',
  isDemo: false,

  async listFields() {
    const fields = await request<BackendField[]>('/fields')
    const labels = readLabels()
    return (Array.isArray(fields) ? fields : []).map((field) => withLabel(field, labels))
  },

  async getField(fieldId) {
    try {
      const field = await request<BackendField>(`/fields/${encodeURIComponent(fieldId)}`)
      return withLabel(field, readLabels())
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null
      throw error
    }
  },

  async createField(input: FieldInput) {
    const payload = {
      child_name: input.child_name,
      parent_name: input.parent_name,
      crop: input.crop,
      stage: input.stage,
      lat: input.lat,
      lon: input.lon,
      language: 'hi',
      ...(input.child_chat_id ? { child_chat_id: input.child_chat_id } : {}),
    }
    const created = await request<BackendField>('/fields', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
    const labels = readLabels()
    labels[created.field_id] = {
      name: input.name.trim() || `${titleCase(created.crop)} field`,
      contact_phone: input.contact_phone?.trim() || undefined,
    }
    writeLabels(labels)
    return withLabel(created, labels)
  },

  async getForecast(field, scenario?: DemoScenario) {
    const query = scenario
      ? `scenario=${encodeURIComponent(scenario)}`
      : `lat=${encodeURIComponent(field.lat)}&lon=${encodeURIComponent(field.lon)}`
    const forecast = await request<Forecast>(`/forecast?${query}`)
    if (!forecast || !Array.isArray(forecast.hours)) {
      throw new ApiError('The weather service returned an unexpected forecast.')
    }
    return forecast
  },

  async evaluateRisk(forecast, crop, stage, isRecheck = false) {
    return request<Evaluation>('/risk/evaluate', {
      method: 'POST',
      body: JSON.stringify({ forecast, crop, stage, is_recheck: isRecheck }),
    })
  },

  async listAlerts(): Promise<AlertFeed> {
    // The current backend has no alert history endpoint (see contracts/openapi.yaml).
    return { available: false, alerts: [] }
  },
}
