import type {
  AckState,
  AlertFeed,
  AlertRecord,
  DataAdapter,
  DeliveryState,
  DemoScenario,
  EscalationState,
  Evaluation,
  Field,
  FieldInput,
  FieldUpdate,
  Forecast,
  NotificationFeed,
  NotificationRecord,
  Reminder,
  ReminderRunResult,
  RiskAssessment,
  AlertCreateResult,
} from './types'

/**
 * HTTP adapter for the Frost Guardian API (contracts/openapi.yaml).
 * Endpoints used: GET/POST/PATCH /fields, GET /forecast, POST /risk/evaluate,
 * POST /risk-evaluations, GET /alerts, POST /alerts/{id}/ack. No secrets belong in this file.
 */

const LABELS_KEY = 'fg.api.fieldLabels.v1'
export const AUTH_TOKEN_KEY = 'fg.auth.token.v1'
export const AUTH_USER_KEY = 'fg.auth.user.v1'

export function getStoredToken(): string | null {
  try {
    return window.localStorage.getItem(AUTH_TOKEN_KEY)
  } catch {
    return null
  }
}

export function getStoredAuthUser(): import('./types').AuthUser | null {
  try {
    const raw = window.localStorage.getItem(AUTH_USER_KEY)
    return raw ? (JSON.parse(raw) as import('./types').AuthUser) : null
  } catch {
    return null
  }
}

export function saveAuthSession(session: import('./types').AuthSession) {
  try {
    window.localStorage.setItem(AUTH_TOKEN_KEY, session.token)
    window.localStorage.setItem(AUTH_USER_KEY, JSON.stringify(session.user))
  } catch {
    // Session still lives in memory if storage is restricted.
  }
}

export function clearAuthSession() {
  try {
    window.localStorage.removeItem(AUTH_TOKEN_KEY)
    window.localStorage.removeItem(AUTH_USER_KEY)
  } catch {
    // Ignore storage failures.
  }
}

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
  const token = getStoredToken()
  const extraHeaders = (init?.headers ?? {}) as Record<string, string>
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(token && !('Authorization' in extraHeaders) ? { Authorization: `Bearer ${token}` } : {}),
    ...extraHeaders,
  }
  let response: Response
  try {
    response = await fetch(`${baseUrl()}${path}`, {
      ...init,
      headers,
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
    if (response.status === 401 && !path.startsWith('/auth/login') && !path.startsWith('/auth/signup')) {
      clearAuthSession()
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fg:auth-expired'))
      }
    }
    const message =
      body && typeof body === 'object' && 'error' in body
        ? String((body as { error: unknown }).error)
        : `The service returned an error (${response.status}).`
    throw new ApiError(message, response.status)
  }
  return body as T
}

export const authApi = {
  async signup(input: import('./types').SignUpInput): Promise<import('./types').AuthSession> {
    const session = await request<import('./types').AuthSession>('/auth/signup', {
      method: 'POST',
      body: JSON.stringify(input),
    })
    saveAuthSession(session)
    return session
  },

  async login(input: import('./types').LoginInput): Promise<import('./types').AuthSession> {
    const session = await request<import('./types').AuthSession>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
    })
    saveAuthSession(session)
    return session
  },

  async me(): Promise<import('./types').AuthUser> {
    const res = await request<{ user: import('./types').AuthUser }>('/auth/me')
    try {
      window.localStorage.setItem(AUTH_USER_KEY, JSON.stringify(res.user))
    } catch {
      // Ignore storage errors.
    }
    return res.user
  },

  async updateProfile(patch: {
    name?: string
    preferred_language?: string
    avatar_url?: string | null
  }): Promise<import('./types').AuthUser> {
    const res = await request<{ user: import('./types').AuthUser }>('/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    })
    try {
      window.localStorage.setItem(AUTH_USER_KEY, JSON.stringify(res.user))
    } catch {
      // Ignore storage errors.
    }
    return res.user
  },

  async deleteAccount(): Promise<void> {
    await request('/auth/me', { method: 'DELETE' })
    clearAuthSession()
  },
}

type LocalLabels = Record<
  string,
  { name?: string; contact_phone?: string; location_name?: string }
>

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
  name?: string
  location_name?: string
  child_name: string
  parent_name: string
  crop: string
  stage: string
  lat: number
  lon: number
  language?: string
  parent_chat_id?: string
  child_chat_id?: string
  contact_phone?: string
  child_phone?: string
  whatsapp_consent?: boolean
}

function titleCase(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value
}

function withLabel(field: BackendField, labels: LocalLabels): Field {
  const local = labels[field.field_id] ?? {}
  return {
    ...field,
    name: field.name ?? local.name ?? `${titleCase(field.crop)} field`,
    contact_phone: field.contact_phone ?? local.contact_phone,
    location_name: field.location_name ?? local.location_name,
  }
}

interface BackendAlert {
  id: string
  field_id: string
  field_name?: string
  crop?: string
  decision: 'alert' | 'recheck' | 'ignore'
  severity?: 'critical' | 'warning' | 'info'
  created_at: string
  channel?: string | null
  delivery_status?: string
  acknowledgement_status?: string
  escalation_status?: string
  message?: string
  simulated?: boolean
  duplicate?: boolean
}

function mapDelivery(raw: BackendAlert): DeliveryState {
  if (raw.delivery_status === 'in_app') return 'in_app'
  if (raw.delivery_status === 'queued') return 'queued'
  if (raw.delivery_status === 'sent') return 'sent'
  if (raw.simulated || raw.channel === 'outbox') return 'simulated_outbox'
  if (raw.delivery_status === 'delivered') return 'delivered'
  if (raw.delivery_status === 'failed') return 'failed'
  if (raw.delivery_status === 'pending') return 'pending'
  if (raw.delivery_status === 'not_sent') return 'not_sent'
  return 'unknown'
}

interface BackendNotification {
  id: string
  field_id?: string | null
  field_name?: string | null
  crop?: string | null
  custom_note?: string | null
  type: string
  title?: string
  parent_name?: string | null
  child_name?: string | null
  worst_hour?: string | null
  min_temp_c?: number | null
  score?: number | null
  check_status?: string | null
  message?: string
  risk_level?: string | null
  decision?: string | null
  recommendation?: string | null
  alert_id?: string | null
  created_at: string
  acknowledgement_status?: string | null
  acknowledged_at?: string | null
  channel?: string | null
  delivery_status?: string | null
  simulated?: boolean
  source?: string
  in_app?: boolean
}

function mapNotification(raw: BackendNotification): NotificationRecord {
  const delivery = mapDelivery({
    id: raw.id,
    field_id: raw.field_id ?? '',
    created_at: raw.created_at,
    decision: 'alert',
    channel: raw.channel,
    delivery_status: raw.delivery_status ?? undefined,
    simulated: raw.simulated,
  })
  return {
    id: raw.id,
    field_id: raw.field_id,
    field_name: raw.field_name,
    crop: raw.crop,
    custom_note: raw.custom_note,
    parent_name: raw.parent_name,
    child_name: raw.child_name,
    type: raw.type,
    title: raw.title ?? raw.type,
    message: raw.message ?? '',
    risk_level: raw.risk_level,
    decision: raw.decision,
    recommendation: raw.recommendation,
    worst_hour: raw.worst_hour,
    min_temp_c: raw.min_temp_c,
    score: raw.score,
    check_status: raw.check_status,
    alert_id: raw.alert_id,
    created_at: raw.created_at,
    acknowledgement_status: raw.acknowledgement_status,
    acknowledged_at: raw.acknowledged_at,
    channel: raw.channel,
    delivery_status: raw.delivery_status,
    simulated: raw.simulated,
    source: raw.source,
    in_app: raw.in_app,
    delivery,
    acknowledgement:
      raw.acknowledgement_status === 'acknowledged'
        ? 'confirmed'
        : raw.acknowledgement_status === 'pending'
          ? 'awaiting'
          : 'unknown',
  }
}

function mapAck(raw: BackendAlert): AckState {
  if (raw.acknowledgement_status === 'acknowledged') return 'confirmed'
  if (raw.acknowledgement_status === 'pending') return 'awaiting'
  if (raw.acknowledgement_status === 'not_applicable') return 'not_applicable'
  return 'unknown'
}

function mapEscalation(raw: BackendAlert): EscalationState {
  if (raw.escalation_status === 'sent') return 'escalated'
  if (raw.escalation_status === 'failed') return 'failed'
  if (raw.escalation_status === 'cancelled' || raw.escalation_status === 'blocked') {
    return 'not_needed'
  }
  if (raw.escalation_status === 'pending') return 'waiting_period'
  return 'unknown'
}

function mapAlert(raw: BackendAlert): AlertRecord {
  const channel =
    raw.channel === 'in_app'
      ? 'In-app dashboard'
      : raw.channel === 'outbox'
        ? 'Local outbox (simulated)'
        : raw.channel === 'whatsapp'
          ? 'WhatsApp'
          : raw.channel === 'telegram'
            ? 'Telegram (legacy)'
            : (raw.channel ?? 'In-app dashboard')
  return {
    id: raw.id,
    field_id: raw.field_id,
    field_name: raw.field_name ?? `${titleCase(raw.crop ?? 'Field')} field`,
    crop: raw.crop ?? '',
    decision: raw.decision,
    severity: raw.severity ?? 'info',
    created_at: raw.created_at,
    channel,
    delivery: mapDelivery(raw),
    acknowledgement: mapAck(raw),
    escalation: mapEscalation(raw),
    message: raw.message ?? '',
    simulated: Boolean(raw.simulated),
  }
}

export const apiAdapter: DataAdapter & {
  createAlert(field: Field, risk: RiskAssessment): Promise<AlertCreateResult>
} = {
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
      name: input.name.trim(),
      child_name: input.child_name,
      parent_name: input.parent_name,
      crop: input.crop,
      stage: input.stage,
      lat: input.lat,
      lon: input.lon,
      language: 'hi',
      ...(input.location_name?.trim() ? { location_name: input.location_name.trim() } : {}),
      ...(input.contact_phone?.trim() ? { contact_phone: input.contact_phone.trim() } : {}),
      ...(input.child_phone?.trim() ? { child_phone: input.child_phone.trim() } : {}),
      ...(input.whatsapp_consent !== undefined
        ? { whatsapp_consent: input.whatsapp_consent }
        : {}),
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
      location_name: input.location_name?.trim() || undefined,
    }
    writeLabels(labels)
    return withLabel(created, labels)
  },

  async updateField(fieldId: string, update: FieldUpdate) {
    const payload: Record<string, string | number | boolean> = {}
    if (update.name !== undefined) payload.name = update.name.trim()
    if (update.parent_name !== undefined) payload.parent_name = update.parent_name.trim()
    if (update.child_name !== undefined) payload.child_name = update.child_name.trim()
    if (update.crop !== undefined) payload.crop = update.crop
    if (update.stage !== undefined) payload.stage = update.stage
    if (update.lat !== undefined) payload.lat = update.lat
    if (update.lon !== undefined) payload.lon = update.lon
    if (update.location_name !== undefined) payload.location_name = update.location_name.trim()
    if (update.contact_phone !== undefined) payload.contact_phone = update.contact_phone.trim()
    if (update.child_phone !== undefined) payload.child_phone = update.child_phone.trim()
    if (update.whatsapp_consent !== undefined) payload.whatsapp_consent = update.whatsapp_consent
    if (update.parent_chat_id !== undefined) payload.parent_chat_id = update.parent_chat_id.trim()
    if (update.child_chat_id !== undefined) payload.child_chat_id = update.child_chat_id.trim()
    const updated = await request<BackendField>(`/fields/${encodeURIComponent(fieldId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    })
    const labels = readLabels()
    labels[updated.field_id] = {
      ...(labels[updated.field_id] ?? {}),
      name: updated.name ?? labels[updated.field_id]?.name,
      contact_phone: updated.contact_phone ?? labels[updated.field_id]?.contact_phone,
      location_name: update.location_name?.trim() || labels[updated.field_id]?.location_name,
    }
    writeLabels(labels)
    return withLabel(updated, labels)
  },

  async deleteField(fieldId: string) {
    await request(`/fields/${encodeURIComponent(fieldId)}`, {
      method: 'DELETE',
    })
    const labels = readLabels()
    if (fieldId in labels) {
      delete labels[fieldId]
      writeLabels(labels)
    }
  },

  async acknowledgeAlert(alertId: string) {
    await request(`/alerts/${encodeURIComponent(alertId)}/ack`, {
      method: 'POST',
      body: JSON.stringify({ source: 'api' }),
    })
  },

  async escalateAlert(alertId: string) {
    await request(`/alerts/${encodeURIComponent(alertId)}/escalate`, {
      method: 'POST',
      body: JSON.stringify({}),
    })
  },

  async explainRisk(fieldId: string, language: string, question = '') {
    const result = await request<{
      field_id: string
      language: string
      ai_generated: boolean
      model_provider: string
      explanation: string
      source: string
    }>('/explain', {
      method: 'POST',
      body: JSON.stringify({ field_id: fieldId, language, question }),
    })
    if (!result || typeof result.explanation !== 'string') {
      throw new ApiError('The AI explanation service returned an unexpected response.')
    }
    return result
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

  async evaluateRisk(forecast, crop, stage, isRecheck = false, fieldId) {
    return request<Evaluation>('/risk/evaluate', {
      method: 'POST',
      body: JSON.stringify({
        forecast,
        crop,
        stage,
        is_recheck: isRecheck,
        ...(fieldId ? { field_id: fieldId } : {}),
      }),
    })
  },

  async saveRiskEvaluation(fieldId: string, evaluation: Evaluation) {
    await request('/risk-evaluations', {
      method: 'POST',
      body: JSON.stringify({
        field_id: fieldId,
        evaluation,
        context: { source: 'dashboard' },
      }),
    })
  },

  async createAlert(field, risk) {
    const alert = await request<BackendAlert>('/alerts', {
      method: 'POST',
      body: JSON.stringify({
        field: {
          field_id: field.field_id,
          name: field.name,
          crop: field.crop,
          stage: field.stage,
          parent_name: field.parent_name,
          child_name: field.child_name,
          language: field.language ?? 'en',
        },
        risk,
        decision: 'alert',
      }),
    })
    return { id: alert.id, duplicate: Boolean(alert.duplicate) }
  },

  async listAlerts(): Promise<AlertFeed> {
    const body = await request<{ alerts?: BackendAlert[] }>('/alerts')
    if (!body || !Array.isArray(body.alerts)) {
      throw new ApiError('The alert service returned an unexpected alert list.')
    }
    return { available: true, alerts: body.alerts.map(mapAlert) }
  },

  async deleteAlert(alertId: string) {
    await request(`/alerts/${encodeURIComponent(alertId)}`, { method: 'DELETE' })
  },

  async listReminders(fieldId?: string) {
    const query = fieldId ? `?field_id=${encodeURIComponent(fieldId)}` : ''
    const body = await request<{ reminders?: Reminder[] }>(`/reminders${query}`)
    return Array.isArray(body.reminders) ? body.reminders : []
  },

  async createReminder(fieldId: string, intervalHours: number, message = '') {
    const trimmed = message.trim()
    return request<Reminder>('/reminders', {
      method: 'POST',
      body: JSON.stringify({
        field_id: fieldId,
        interval_hours: intervalHours,
        ...(trimmed ? { message: trimmed } : {}),
      }),
    })
  },

  async cancelReminder(reminderId: string) {
    await request(`/reminders/${encodeURIComponent(reminderId)}`, { method: 'DELETE' })
  },

  async listNotifications(fieldId?: string): Promise<NotificationFeed> {
    const query = fieldId ? `?field_id=${encodeURIComponent(fieldId)}` : ''
    const body = await request<{
      notifications?: BackendNotification[]
      count?: number
      unread_count?: number
    }>(`/notifications${query}`)
    if (!body || !Array.isArray(body.notifications)) {
      throw new ApiError('The notification service returned an unexpected list.')
    }
    const notifications = body.notifications.map(mapNotification)
    return {
      available: true,
      notifications,
      count: body.count ?? notifications.length,
      unreadCount:
        body.unread_count ??
        notifications.filter((item) => item.acknowledgement === 'awaiting').length,
    }
  },

  async sendTestNotification(fieldId?: string, fieldName?: string) {
    const raw = await request<BackendNotification>('/notifications/test', {
      method: 'POST',
      body: JSON.stringify({ field_id: fieldId, field_name: fieldName }),
    })
    return mapNotification(raw)
  },

  async sendTestAlert(field) {
    const raw = await request<BackendAlert>('/alerts/test', {
      method: 'POST',
      body: JSON.stringify(
        field
          ? {
              field: {
                field_id: field.field_id,
                name: field.name,
                crop: field.crop,
                stage: field.stage,
                parent_name: field.parent_name,
                child_name: field.child_name,
                language: field.language || 'en',
              },
            }
          : {},
      ),
    })
    return mapAlert(raw)
  },

  async acknowledgeNotification(notificationId: string) {
    await request(`/notifications/${encodeURIComponent(notificationId)}/ack`, {
      method: 'POST',
      body: JSON.stringify({ source: 'api' }),
    })
  },

  async deleteNotification(notificationId: string) {
    await request(`/notifications/${encodeURIComponent(notificationId)}`, {
      method: 'DELETE',
    })
  },

  async runDueReminders(): Promise<ReminderRunResult> {
    return request<ReminderRunResult>('/scheduled/reminders', {
      method: 'POST',
      body: JSON.stringify({ force: true }),
    })
  },
}
