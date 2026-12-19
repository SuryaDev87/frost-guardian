import { formatTemp, formatTime } from './format'
import type { TranslationKey } from '../i18n/en'
import type {
  AckState,
  AlertRecord,
  DeliveryState,
  EscalationState,
  Field,
  Language,
  NotificationRecord,
  RiskAssessment,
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

const RISK_LEVEL_KEYS: Record<string, TranslationKey> = {
  low: 'risk.level.low',
  moderate: 'risk.level.moderate',
  high: 'risk.level.high',
  critical: 'risk.level.critical',
  unknown: 'risk.level.unknown',
}

type Translator = (key: TranslationKey, vars?: Record<string, string>) => string

export function cropLabel(t: (key: TranslationKey) => string, crop: string): string {
  const key = CROP_KEYS[crop.toLowerCase()]
  return key ? t(key) : crop
}

export function stageLabel(t: (key: TranslationKey) => string, stage: string): string {
  const key = STAGE_KEYS[stage.toLowerCase()]
  return key ? t(key) : stage.replaceAll('_', ' ')
}

export function riskLevelLabel(
  t: (key: TranslationKey) => string,
  level: string | null | undefined,
): string {
  if (!level) return '—'
  const key = RISK_LEVEL_KEYS[level.toLowerCase()]
  return key ? t(key) : level
}

export function channelLabel(t: (key: TranslationKey) => string, channel: string): string {
  const normalized = channel.toLowerCase()
  if (normalized.includes('in-app') || normalized === 'in_app') return t('alerts.channel.inApp')
  if (normalized.includes('demo outbox') || normalized.includes('demo_inapp')) {
    return t('alerts.channel.demoOutbox')
  }
  if (normalized.includes('outbox')) return t('alerts.channel.localOutbox')
  if (normalized.includes('whatsapp')) return t('alerts.channel.whatsapp')
  if (normalized.includes('telegram')) return t('alerts.channel.telegram')
  return channel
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
  if (state === 'in_app') return 'notifications.delivery.in_app'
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

export function riskTone(level: RiskLevel): 'green' | 'amber' | 'red' | 'neutral' {
  if (level === 'warning') return 'red'
  if (level === 'watch') return 'amber'
  if (level === 'unknown') return 'neutral'
  return 'green'
}

const HI_ALERT_PATTERN =
  /^⚠️\s*पाले की चेतावनी:\s*आज रात लगभग\s+([^\s]+)\s+बजे तापमान\s+(-?\d+(?:\.\d+)?°C)\s+तक गिर सकता है।[\s\S]*?कुछ पूछना हो तो जवाब दें।(?:\n([\s\S]+))?$/

const EN_ALERT_PATTERN =
  /^⚠️\s*Frost warning:\s*Tonight around\s+([^\s]+)\s+the temperature may drop to\s+(-?\d+(?:\.\d+)?°C)\.[\s\S]*?Reply if you have questions\.(?:\n([\s\S]+))?$/

export function formatAlertMessage(
  alert: Pick<AlertRecord, 'message' | 'crop' | 'decision' | 'simulated'>,
  t: Translator,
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

  const hiMatch = raw.match(HI_ALERT_PATTERN)
  if (hiMatch) {
    const [, time, temp, note] = hiMatch
    const localized = t('alerts.frostAlertTemplate', {
      time,
      temp,
      crop: cropLabel(t, alert.crop || 'mustard'),
    })
    return note ? `${localized}\n${note.trim()}` : localized
  }

  const enMatch = raw.match(EN_ALERT_PATTERN)
  if (enMatch) {
    const [, time, temp, note] = enMatch
    const localized = t('alerts.frostAlertTemplate', {
      time,
      temp,
      crop: cropLabel(t, alert.crop || 'mustard'),
    })
    return note ? `${localized}\n${note.trim()}` : localized
  }

  return alert.message
}

const REMINDER_PATTERN =
  /^Scheduled field check:\s*(\w+)\s+frost risk\s+\(score\s+([^)]+)\)\.\s*Forecast low\s+([^\s]+)\s+around\s+([^.]+)\./i

const ESCALATION_PATTERN =
  /^(.+?)\s+has not replied to tonight's frost alert for the\s+([A-Za-z_]+)\s+field\s+\(forecast low\s+([^\s]+)\s+around\s+([^)]+)\)/i

export function formatNotificationContent(
  note: NotificationRecord,
  t: Translator,
  language: Language,
  linkedField?: Field,
): { title: string; message: string } {
  const cropCode = note.crop ?? linkedField?.crop ?? 'mustard'
  const crop = cropLabel(t, cropCode)

  if (note.type === 'frost_alert') {
    return {
      title: t('notifications.type.frost_alert'),
      message: formatAlertMessage(
        {
          message: note.message,
          crop: cropCode,
          decision: 'alert',
          simulated: Boolean(note.simulated),
        },
        t,
      ),
    }
  }

  if (note.type === 'escalation') {
    const escMatch = note.message.match(ESCALATION_PATTERN)
    const parent = note.parent_name || escMatch?.[1] || linkedField?.parent_name || '—'
    const child = note.child_name || linkedField?.child_name || '—'
    const temp =
      note.min_temp_c != null ? formatTemp(note.min_temp_c) : (escMatch?.[3] ?? '—')
    const rawTime = note.worst_hour || escMatch?.[4] || ''
    const time = rawTime.includes('T') ? formatTime(rawTime, language) : rawTime || '—'
    return {
      title: t('notifications.escalationTitle'),
      message: t('notifications.escalationMessage', { parent, child, crop, temp, time }),
    }
  }

  if (note.type === 'reminder') {
    if (
      note.check_status === 'unavailable' ||
      note.risk_level === 'unknown' ||
      note.title === 'Weather update unavailable'
    ) {
      return {
        title: t('notifications.unavailableTitle'),
        message: t('notifications.unavailableMessage'),
      }
    }
    const remMatch = note.message.match(REMINDER_PATTERN)
    const riskRaw = note.risk_level ?? remMatch?.[1] ?? 'low'
    const risk = riskLevelLabel(t, riskRaw)
    const score =
      note.score != null ? String(Math.round(note.score)) : (remMatch?.[2] ?? '—')
    const temp =
      note.min_temp_c != null ? formatTemp(note.min_temp_c) : (remMatch?.[3] ?? '—')
    const rawTime = note.worst_hour ?? remMatch?.[4] ?? ''
    const time = rawTime.includes('T') ? formatTime(rawTime, language) : rawTime || '—'
    const advice =
      note.decision === 'alert'
        ? t('risk.rec.waterAndSmoke')
        : note.decision === 'recheck'
          ? t('risk.rec.morningInspect')
          : t('risk.rec.generalDisclaimer')
    const baseMsg = t('notifications.reminderMessage', { risk, score, temp, time, advice })
    const custom = note.custom_note?.trim()
    return {
      title: t('notifications.reminderTitle', { risk }),
      message: custom ? `${t('reminders.noteLabel')}: ${custom}\n${baseMsg}` : baseMsg,
    }
  }

  if (note.type === 'test') {
    return {
      title: t('notifications.testItemTitle'),
      message: t('notifications.testItemMessage'),
    }
  }

  return { title: note.title, message: note.message }
}

export function localizeRiskReason(
  reason: string,
  risk: Pick<RiskAssessment, 'crop' | 'stage' | 'critical_c'>,
  t: Translator,
  language: Language,
): string {
  const lowMatch = reason.match(/^Forecast low\s+(-?\d+(?:\.\d+)?)°C\s+at\s+(.+)$/)
  if (lowMatch) {
    return t('risk.reason.forecastLow', {
      temp: `${Number(lowMatch[1])}°C`,
      time: formatTime(lowMatch[2], language),
    })
  }
  const skyMatch = reason.match(
    /^Clear, calm sky: crop surface may be ~(\d+(?:\.\d+)?)°C colder than the air$/,
  )
  if (skyMatch) {
    return t('risk.reason.clearCalm', { adj: `${skyMatch[1]}°C` })
  }
  const threshMatch = reason.match(/^([a-z_]+)\s+\(([a-z_]+)\)\s+damage threshold:\s+(-?\d+(?:\.\d+)?)°C$/i)
  if (threshMatch) {
    return t('risk.reason.threshold', {
      crop: cropLabel(t, threshMatch[1]),
      stage: stageLabel(t, threshMatch[2]),
      temp: `${Number(threshMatch[3])}°C`,
    })
  }
  const missingMatch = reason.match(/^(\d+)% of forecast hours had no temperature data$/)
  if (missingMatch) {
    return t('risk.reason.missingHours', { pct: missingMatch[1] })
  }
  if (reason.startsWith('Crop threshold is provisional')) {
    return t('risk.reason.provisional')
  }
  void risk
  return reason
}

export function localizedRecommendations(
  risk: Pick<RiskAssessment, 'recommendations' | 'recommendations_hi' | 'crop' | 'score'>,
  language: Language,
  t: Translator,
): string[] {
  if (language === 'hi' && risk.recommendations_hi?.length) {
    return risk.recommendations_hi
  }
  if (language === 'en' && risk.recommendations?.length) {
    return risk.recommendations
  }
  // For the 9 regional Indian languages, return localized structured crop guidance.
  const sensitiveCrops = new Set(['tomato', 'peas', 'potato'])
  const items = [
    sensitiveCrops.has(risk.crop) ? t('risk.rec.coverSensitive') : t('risk.rec.waterAndSmoke'),
    t('risk.rec.morningInspect'),
    t('risk.rec.generalDisclaimer'),
  ]
  return items
}
