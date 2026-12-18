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

export type RiskLevel = 'safe' | 'watch' | 'warning'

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

export interface Forecast {
  lat: number
  lon: number
  source: string
  hours: ForecastHour[]
}

export interface RiskAssessment {
  score: number
  confidence: 'low' | 'medium' | 'high'
  worst_hour: string
  min_temp_c: number
  effective_min_c: number
  critical_c: number
  crop: string
  stage: string
  reasons: string[]
}

export interface Evaluation {
  risk: RiskAssessment
  decision: Decision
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
  parent_chat_id?: string
  child_chat_id?: string
}

export type DeliveryState =
  | 'simulated_outbox'
  | 'queued'
  | 'delivered'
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

export interface DataAdapter {
  mode: 'demo' | 'api'
  isDemo: boolean
  listFields(): Promise<Field[]>
  getField(fieldId: string): Promise<Field | null>
  createField(input: FieldInput): Promise<Field>
  updateField(fieldId: string, update: FieldUpdate): Promise<Field>
  deleteField(fieldId: string): Promise<void>
  acknowledgeAlert(alertId: string): Promise<void>
  getForecast(field: Field, scenario?: DemoScenario): Promise<Forecast>
  evaluateRisk(
    forecast: Forecast,
    crop: string,
    stage: string,
    isRecheck?: boolean,
  ): Promise<Evaluation>
  listAlerts(fields: Field[], scenario?: DemoScenario): Promise<AlertFeed>
}

export const CROP_STAGES: Record<string, string[]> = {
  mustard: ['seedling', 'flowering', 'pod_filling'],
  potato: ['vegetative', 'tuber_bulking'],
  wheat: ['tillering', 'flowering', 'grain_filling'],
}
