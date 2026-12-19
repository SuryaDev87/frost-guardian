export type Language =
  | 'en'
  | 'hi'
  | 'te'
  | 'ta'
  | 'kn'
  | 'ml'
  | 'bn'
  | 'mr'
  | 'gu'
  | 'or'
  | 'pa'

export type DemoScenario = 'frost' | 'mild' | 'borderline'

export type RiskLevel = 'safe' | 'watch' | 'warning' | 'unknown'

export type Decision = 'alert' | 'recheck' | 'ignore'

export interface Field {
  field_id: string
  name: string
  child_name: string
  parent_name: string
  crop: string
  stage: string
  lat: number
  lon: number
  location_name?: string
  language?: string
  parent_chat_id?: string
  child_chat_id?: string
  contact_phone?: string
  child_phone?: string
  whatsapp_consent?: boolean
}

export interface FieldInput {
  name: string
  parent_name: string
  child_name: string
  crop: string
  stage: string
  lat: number
  lon: number
  location_name?: string
  contact_phone?: string
  child_phone?: string
  whatsapp_consent?: boolean
  child_chat_id?: string
}

export interface ForecastHour {
  time: string
  temperature_c: number | null
  dew_point_c?: number | null
  wind_kmh?: number | null
  cloud_cover_pct?: number | null
  humidity_pct?: number | null
}

export interface ForecastPeriod {
  start: string
  end: string
}

export interface Forecast {
  lat: number
  lon: number
  source: string
  fetched_at?: string
  forecast_period?: ForecastPeriod | null
  simulated?: boolean
  hours: ForecastHour[]
}

export interface RiskAssessment {
  score: number
  risk_level?: 'low' | 'moderate' | 'high' | 'critical'
  confidence: 'low' | 'medium' | 'high'
  worst_hour: string
  min_temp_c: number
  effective_min_c: number
  critical_c: number
  crop: string
  stage: string
  reasons: string[]
  recommendations?: string[]
  recommendations_hi?: string[]
  provisional_threshold?: boolean
  data_quality?: {
    usable_hours: number
    total_hours: number
    missing_ratio: number
    sufficient: boolean
  }
  forecast_source?: string
  forecast_period?: ForecastPeriod | null
  evaluated_at?: string
  field_id?: string | null
  advice_note?: string
}

export interface EvaluationDetails {
  field_id?: string | null
  crop?: string
  stage?: string
  decision?: Decision
  risk_level?: string
  evaluated_at?: string
  forecast_source?: string
  forecast_period?: ForecastPeriod | null
  recommendations?: string[]
  recommendations_hi?: string[]
  data_quality?: RiskAssessment['data_quality']
  advice_note?: string
}

export interface Evaluation {
  risk: RiskAssessment
  decision: Decision
  risk_level?: string
  evaluation?: EvaluationDetails
}

export interface FieldUpdate {
  name?: string
  parent_name?: string
  child_name?: string
  crop?: string
  stage?: string
  lat?: number
  lon?: number
  location_name?: string
  contact_phone?: string
  child_phone?: string
  whatsapp_consent?: boolean
  parent_chat_id?: string
  child_chat_id?: string
}

export type DeliveryState =
  | 'simulated_outbox'
  | 'queued'
  | 'sent'
  | 'delivered'
  | 'in_app'
  | 'failed'
  | 'pending'
  | 'not_sent'
  | 'unknown'

export type AckState = 'awaiting' | 'confirmed' | 'not_applicable' | 'unknown'

export type EscalationState =
  | 'waiting_period'
  | 'needed'
  | 'not_needed'
  | 'escalated'
  | 'failed'
  | 'unknown'

export interface AlertRecord {
  id: string
  field_id: string
  field_name: string
  crop: string
  decision: Decision
  severity: 'critical' | 'warning' | 'info'
  created_at: string
  channel: string
  delivery: DeliveryState
  acknowledgement: AckState
  escalation: EscalationState
  message: string
  simulated: boolean
}

export interface AlertFeed {
  available: boolean
  alerts: AlertRecord[]
}

export interface AlertCreateResult {
  id: string
  duplicate: boolean
}

export interface AiExplanation {
  field_id: string
  language: string
  ai_generated: boolean
  model_provider: string
  explanation: string
  source: string
}

export const REMINDER_INTERVAL_HOURS = [1, 6, 12, 24, 48, 168] as const
export type ReminderIntervalHours = (typeof REMINDER_INTERVAL_HOURS)[number]

export interface Reminder {
  id: string
  field_id: string
  interval_hours: number
  message?: string | null
  due_at: string
  created_at: string
  updated_at: string
  last_checked_at?: string | null
  last_check_status?: string | null
  last_risk_level?: string | null
  last_decision?: string | null
  last_score?: number | null
  rescheduled?: boolean
}

export interface NotificationRecord {
  id: string
  field_id?: string | null
  field_name?: string | null
  crop?: string | null
  custom_note?: string | null
  parent_name?: string | null
  child_name?: string | null
  type: string
  title: string
  message: string
  risk_level?: string | null
  decision?: string | null
  recommendation?: string | null
  worst_hour?: string | null
  min_temp_c?: number | null
  score?: number | null
  check_status?: string | null
  alert_id?: string | null
  created_at: string
  acknowledgement_status?: string | null
  acknowledged_at?: string | null
  channel?: string | null
  delivery_status?: string | null
  simulated?: boolean
  source?: string
  in_app?: boolean
  delivery: DeliveryState
  acknowledgement: AckState
}

export interface NotificationFeed {
  available: boolean
  notifications: NotificationRecord[]
  count: number
  unreadCount: number
}

export interface ReminderRunEvent {
  phase?: string
  field_id?: string
  reminder_id?: string
  decision?: string
  risk_level?: string
  notification_id?: string
  alert_id?: string
  error?: string
  [key: string]: unknown
}

export interface ReminderRunResult {
  events: ReminderRunEvent[]
  count: number
}

export interface AuthUser {
  user_id: string
  name: string
  email: string
  mobile: string
  preferred_language?: string
  avatar_url?: string | null
  created_at?: string
}

export interface AuthSession {
  token: string
  user: AuthUser
}

export interface SignUpInput {
  name: string
  email: string
  mobile: string
  password: string
  preferred_language?: string
  avatar_url?: string | null
}

export interface LoginInput {
  identifier: string
  password: string
}

export interface DataAdapter {
  mode: 'demo' | 'api'
  isDemo: boolean
  listFields(): Promise<Field[]>
  getField(fieldId: string): Promise<Field | null>
  createField(input: FieldInput): Promise<Field>
  updateField(fieldId: string, update: FieldUpdate): Promise<Field>
  deleteField(fieldId: string): Promise<void>
  acknowledgeAlert(alertId: string): Promise<void>
  escalateAlert(alertId: string): Promise<void>
  deleteAlert(alertId: string): Promise<void>
  explainRisk(fieldId: string, language: string, question?: string): Promise<AiExplanation>
  getForecast(field: Field, scenario?: DemoScenario): Promise<Forecast>
  evaluateRisk(
    forecast: Forecast,
    crop: string,
    stage: string,
    isRecheck?: boolean,
    fieldId?: string,
  ): Promise<Evaluation>
  saveRiskEvaluation(fieldId: string, evaluation: Evaluation): Promise<void>
  createAlert?(field: Field, risk: RiskAssessment): Promise<AlertCreateResult>
  listAlerts(fields: Field[], scenario?: DemoScenario): Promise<AlertFeed>
  listReminders(fieldId?: string): Promise<Reminder[]>
  createReminder(fieldId: string, intervalHours: number, message?: string): Promise<Reminder>
  cancelReminder(reminderId: string): Promise<void>
  listNotifications(fieldId?: string): Promise<NotificationFeed>
  sendTestNotification(fieldId?: string, fieldName?: string): Promise<NotificationRecord>
  sendTestAlert(field?: Field): Promise<AlertRecord>
  acknowledgeNotification(notificationId: string): Promise<void>
  deleteNotification(notificationId: string): Promise<void>
  runDueReminders(): Promise<ReminderRunResult>
}

// Keep in sync with services/field_registry/core.py and risk_engine/data/crop_rules.json.
export const CROP_STAGES: Record<string, string[]> = {
  mustard: ['seedling', 'flowering', 'pod_filling'],
  potato: ['vegetative', 'tuber_bulking'],
  wheat: ['tillering', 'flowering', 'grain_filling'],
  tomato: ['seedling', 'flowering', 'fruiting'],
  peas: ['seedling', 'flowering', 'pod_filling'],
  chickpea: ['seedling', 'flowering', 'pod_filling'],
  barley: ['tillering', 'flowering', 'grain_filling'],
  lentil: ['seedling', 'flowering', 'pod_filling'],
  onion: ['seedling', 'vegetative', 'bulb_development'],
}
