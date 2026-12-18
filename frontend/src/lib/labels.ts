import type { TranslationKey } from '../i18n/en'
import type {
  AckState,
  AlertRecord,
  DeliveryState,
  EscalationState,
  RiskLevel,
} from '../services/types'

const CROP_KEYS: Record<string, TranslationKey> = {
  mustard: 'crop.mustard',
  potato: 'crop.potato',
  wheat: 'crop.wheat',
  tomato: 'crop.tomato',
  peas: 'crop.peas',
  chickpea: 'crop.chickpea',
  barley: 'crop.barley',
  lentil: 'crop.lentil',
  onion: 'crop.onion',
}

const STAGE_KEYS: Record<string, TranslationKey> = {
  seedling: 'stage.seedling',
  flowering: 'stage.flowering',
  pod_filling: 'stage.pod_filling',
  vegetative: 'stage.vegetative',
  tuber_bulking: 'stage.tuber_bulking',
  tillering: 'stage.tillering',
  grain_filling: 'stage.grain_filling',
  fruiting: 'stage.fruiting',
  bulb_development: 'stage.bulb_development',
}

export function cropLabel(
  t: (key: TranslationKey) => string,
  crop: string,
): string {
  const key = CROP_KEYS[crop.toLowerCase()]
  return key ? t(key) : crop
}

export function stageLabel(
  t: (key: TranslationKey) => string,
  stage: string,
): string {
  const key = STAGE_KEYS[stage.toLowerCase()]
  return key ? t(key) : stage.replaceAll('_', ' ')
}

export function severityKey(severity: 'critical' | 'warning' | 'info'): TranslationKey {
  if (severity === 'critical') return 'alerts.severity.critical'
  if (severity === 'warning') return 'alerts.severity.warning'
  return 'alerts.severity.info'
}

export function deliveryKey(state: DeliveryState): TranslationKey {
  if (state === 'simulated_outbox') return 'alerts.delivery.simulated_outbox'
  if (state === 'queued') return 'alerts.delivery.queued'
  if (state === 'sent') return 'alerts.delivery.sent'
  if (state === 'delivered') return 'alerts.delivery.delivered'
  if (state === 'failed') return 'alerts.delivery.failed'
  if (state === 'pending') return 'alerts.delivery.pending'
  if (state === 'not_sent') return 'alerts.delivery.not_sent'
  return 'alerts.delivery.unknown'
}

export function ackKey(state: AckState): TranslationKey {
  if (state === 'awaiting') return 'alerts.ack.awaiting'
  if (state === 'confirmed') return 'alerts.ack.confirmed'
  if (state === 'not_applicable') return 'alerts.ack.not_applicable'
  return 'alerts.ack.unknown'
}

export function escalationKey(state: EscalationState): TranslationKey {
  if (state === 'waiting_period') return 'alerts.esc.waiting_period'
  if (state === 'needed') return 'alerts.esc.needed'
  if (state === 'not_needed') return 'alerts.esc.not_needed'
  if (state === 'escalated') return 'alerts.esc.escalated'
  if (state === 'failed') return 'alerts.esc.failed'
  return 'alerts.esc.unknown'
}

export function riskTone(
  level: RiskLevel,
): 'green' | 'amber' | 'red' | 'neutral' {
  if (level === 'warning') return 'red'
  if (level === 'watch') return 'amber'
  if (level === 'unknown') return 'neutral'
  return 'green'
}

const HI_ALERT_PATTERN =
  /^⚠️\s*पाले की चेतावनी:\s*आज रात लगभग\s+([^\s]+)\s+बजे तापमान\s+(-?\d+(?:\.\d+)?°C)\s+तक गिर सकता है।[\s\S]*?कुछ पूछना हो तो जवाब दें।(?:\n([\s\S]+))?$/

export function formatAlertMessage(
  alert: Pick<AlertRecord, 'message' | 'crop' | 'decision' | 'simulated'>,
  t: (key: TranslationKey, vars?: Record<string, string>) => string,
): string {
  const raw = alert.message.trim()
  if (!raw) return ''

  if (alert.simulated) {
    if (raw.startsWith('Simulated frost warning:')) {
      return t('alerts.demoFrostMessage')
    }
    if (raw.startsWith('Simulated borderline night:')) {
      return t('alerts.demoBorderlineMessage')
    }
  }

  const match = raw.match(HI_ALERT_PATTERN)
  if (match) {
    const [, time, temp, note] = match
    const localized = t('alerts.frostAlertTemplate', {
      time,
      temp,
      crop: cropLabel(t, alert.crop || 'mustard'),
    })
    return note ? `${localized}\n${note.trim()}` : localized
  }

  return alert.message
}
