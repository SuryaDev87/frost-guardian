import type { Language } from '../services/types'

function localeFor(language: Language): string {
  return language === 'hi' ? 'hi-IN' : 'en-IN'
}

export function formatTemp(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '—'
  const rounded = Math.round(value * 10) / 10
  return `${rounded.toFixed(Number.isInteger(rounded) ? 0 : 1)}°C`
}

export function formatTime(iso: string, language: Language): string {
  const date = parseLocalDate(iso)
  if (!date) return iso
  return new Intl.DateTimeFormat(localeFor(language), {
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

export function formatDateTime(iso: string, language: Language): string {
  const date = parseLocalDate(iso)
  if (!date) return iso
  return new Intl.DateTimeFormat(localeFor(language), {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

export function formatShortDate(iso: string, language: Language): string {
  const date = parseLocalDate(iso)
  if (!date) return iso
  return new Intl.DateTimeFormat(localeFor(language), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(date)
}

export function parseLocalDate(iso: string): Date | null {
  if (!iso) return null
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : date
}

export function formatCoordinate(value: number): string {
  return value.toFixed(4)
}
