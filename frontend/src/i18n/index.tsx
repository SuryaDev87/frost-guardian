import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import type { Language } from '../services/types'
import { en, type TranslationKey } from './en'
import { hi } from './hi'

const STORAGE_KEY = 'fg.language.v1'

interface I18nValue {
  language: Language
  setLanguage: (language: Language) => void
  t: (key: TranslationKey, vars?: Record<string, string>) => string
}

const dictionaries: Record<Language, Record<TranslationKey, string>> = { en, hi }

const I18nContext = createContext<I18nValue | null>(null)

function readLanguage(): Language {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    return saved === 'hi' ? 'hi' : 'en'
  } catch {
    return 'en'
  }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(readLanguage)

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
      let text: string = dictionaries[language][key] ?? en[key]
      if (vars) {
        for (const [name, value] of Object.entries(vars)) {
          text = text.replace(`{${name}}`, value)
        }
      }
      return text
    },
    [language],
  )

  const value = useMemo(() => ({ language, setLanguage, t }), [language, setLanguage, t])

  return (
    <I18nContext.Provider value={value}>
      <div lang={language === 'hi' ? 'hi' : 'en'}>{children}</div>
    </I18nContext.Provider>
  )
}

export function useI18n(): I18nValue {
  const context = useContext(I18nContext)
  if (!context) throw new Error('useI18n must be used inside I18nProvider')
  return context
}

export type { TranslationKey }
