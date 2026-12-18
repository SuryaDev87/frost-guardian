import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { Language } from '../services/types'
import { bn } from './bn'
import { en, type TranslationKey } from './en'
import { gu } from './gu'
import { hi } from './hi'
import { kn } from './kn'
import { ml } from './ml'
import { mr } from './mr'
import { or } from './or'
import { pa } from './pa'
import { ta } from './ta'
import { te } from './te'

const STORAGE_KEY = 'fg.language.v1'

export interface LanguageOption {
  code: Language
  nativeName: string
  englishName: string
  shortCode: string
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { code: 'en', nativeName: 'English', englishName: 'English', shortCode: 'EN' },
  { code: 'hi', nativeName: 'हिन्दी', englishName: 'Hindi', shortCode: 'हिं' },
  { code: 'te', nativeName: 'తెలుగు', englishName: 'Telugu', shortCode: 'తె' },
  { code: 'ta', nativeName: 'தமிழ்', englishName: 'Tamil', shortCode: 'த' },
  { code: 'kn', nativeName: 'ಕನ್ನಡ', englishName: 'Kannada', shortCode: 'ಕ' },
  { code: 'ml', nativeName: 'മലയാളം', englishName: 'Malayalam', shortCode: 'മ' },
  { code: 'bn', nativeName: 'বাংলা', englishName: 'Bengali', shortCode: 'বা' },
  { code: 'mr', nativeName: 'मराठी', englishName: 'Marathi', shortCode: 'म' },
  { code: 'gu', nativeName: 'ગુજરાતી', englishName: 'Gujarati', shortCode: 'ગુ' },
  { code: 'or', nativeName: 'ଓଡ଼ିଆ', englishName: 'Odia', shortCode: 'ଓ' },
  { code: 'pa', nativeName: 'ਪੰਜਾਬੀ', englishName: 'Punjabi', shortCode: 'ਪੰ' },
]

export const SUPPORTED_LANGUAGES = LANGUAGE_OPTIONS.map((item) => item.code)

interface I18nValue {
  language: Language
  setLanguage: (language: Language) => void
  t: (key: TranslationKey, vars?: Record<string, string>) => string
}

export const dictionaries: Record<Language, Record<TranslationKey, string>> = {
  en,
  hi,
  te,
  ta,
  kn,
  ml,
  bn,
  mr,
  gu,
  or,
  pa,
}

const I18nContext = createContext<I18nValue | null>(null)

function readLanguage(): Language {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    if (saved && saved in dictionaries) return saved as Language
  } catch {
    // Ignore storage read failures.
  }
  return 'en'
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(readLanguage)

  useEffect(() => {
    document.documentElement.lang = language
  }, [language])

  const setLanguage = useCallback((next: Language) => {
    setLanguageState(next)
    try {
      window.localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // Language still changes in memory when storage is blocked.
    }
  }, [])

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string>) => {
      let text: string = dictionaries[language]?.[key] ?? en[key]
      if (vars) {
        for (const [name, value] of Object.entries(vars)) {
          text = text.replaceAll(`{${name}}`, value)
        }
      }
      return text
    },
    [language],
  )

  const value = useMemo(() => ({ language, setLanguage, t }), [language, setLanguage, t])

  return (
    <I18nContext.Provider value={value}>
      <div lang={language}>{children}</div>
    </I18nContext.Provider>
  )
}

export function useI18n(): I18nValue {
  const context = useContext(I18nContext)
  if (!context) throw new Error('useI18n must be used inside I18nProvider')
  return context
}

export type { TranslationKey }
