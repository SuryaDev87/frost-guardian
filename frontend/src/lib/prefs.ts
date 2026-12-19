import { readStoredJson, writeStoredJson } from './storage'

export interface NotificationPrefs {
  frostWarnings: boolean
  recheckReminders: boolean
  familyUpdates: boolean
  confirmWarnings: boolean
}

const PREFS_KEY = 'fg.prefs.v1'
const PROFILE_KEY = 'fg.profile.v1'
const CONTACTS_KEY = 'fg.contacts.v1'

export const defaultPrefs: NotificationPrefs = {
  frostWarnings: true,
  recheckReminders: true,
  familyUpdates: true,
  confirmWarnings: true,
}

export function readPrefs(): NotificationPrefs {
  return { ...defaultPrefs, ...readStoredJson<Partial<NotificationPrefs>>(PREFS_KEY, {}) }
}

export function writePrefs(prefs: NotificationPrefs) {
  writeStoredJson(PREFS_KEY, prefs)
}

export function readProfile(): { name: string; avatarUrl?: string } {
  const raw = readStoredJson<{ name?: string; avatarUrl?: string }>(PROFILE_KEY, { name: '' })
  return { name: raw.name ?? '', avatarUrl: raw.avatarUrl || undefined }
}

export function writeProfile(name: string, avatarUrl?: string | null) {
  const existing = readProfile()
  const nextAvatar = avatarUrl === undefined ? existing.avatarUrl : avatarUrl || undefined
  writeStoredJson(PROFILE_KEY, { name, ...(nextAvatar ? { avatarUrl: nextAvatar } : {}) })
}

export function readContacts(): Record<string, { phone?: string }> {
  return readStoredJson<Record<string, { phone?: string }>>(CONTACTS_KEY, {})
}

export function writeContacts(contacts: Record<string, { phone?: string }>) {
  writeStoredJson(CONTACTS_KEY, contacts)
}
