import type { TranslationKey } from '../i18n/en'
import type {
  AckState,
  DeliveryState,
  EscalationState,
  RiskLevel,
} from '../services/types'

const CROP_KEYS: Record<string, TranslationKey> = {
  mustard: 'crop.mustard',
  potato: 'crop.potato',
  wheat: 'crop.wheat',
}

const STAGE_KEYS: Record<string, TranslationKey> = {
  seedling: 'stage.seedling',
  flowering: 'stage.flowering',
  pod_filling: 'stage.pod_filling',
  vegetative: 'stage.vegetative',
  tuber_bulking: 'stage.tuber_bulking',
  tillering: 'stage.tillering',
  grain_filling: 'stage.grain_filling',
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
): 'green' | 'amber' | 'red' {
  if (level === 'warning') return 'red'
  if (level === 'watch') return 'amber'
  return 'green'
}
