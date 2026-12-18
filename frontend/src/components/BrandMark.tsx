import { Check, ChevronDown, Languages, Moon, Snowflake, Sprout, Sun } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { LANGUAGE_OPTIONS, useI18n } from '../i18n'
import { useTheme } from '../state/ThemeContext'

export function BrandMark({
  to = '/',
  showTagline = true,
}: {
  to?: string
  showTagline?: boolean
}) {
  const { t } = useI18n()

  return (
    <Link
      to={to}
      className="group flex min-h-12 min-w-0 shrink items-center gap-2 rounded-2xl py-1 pr-1 transition-transform duration-200 hover:translate-x-0.5 sm:gap-3 sm:pr-2"
    >
      <span
        className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-forest-300/60 bg-gradient-to-br from-forest-700 via-forest-600 to-sky-600 text-white shadow-soft transition-all duration-300 group-hover:scale-105 group-hover:shadow-lift sm:h-11 sm:w-11"
        aria-hidden="true"
      >
        <Sprout size={21} className="transition-transform duration-300 group-hover:scale-105 sm:h-6 sm:w-6" />
        <span className="absolute -bottom-1 -right-1 flex h-4.5 w-4.5 items-center justify-center rounded-full border border-surface bg-amber-500 text-white shadow-xs sm:h-5 sm:w-5">
          <Snowflake size={10} />
        </span>
      </span>

      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-base font-extrabold tracking-tight text-forest-900 transition-colors group-hover:text-forest-700 sm:text-xl">
          {t('app.name')}
        </span>
        {showTagline ? (
          <span className="hidden max-w-[14rem] truncate text-[11px] font-medium text-muted xl:block">
            {t('app.tagline')}
          </span>
        ) : null}
      </span>
    </Link>
  )
}

export function ThemeToggleButton({ className = '' }: { className?: string }) {
  const { t } = useI18n()
  const { isDark, toggleTheme } = useTheme()

  return (
    <button
      type="button"
      onClick={(event) => toggleTheme(event)}
      aria-label={isDark ? t('theme.toLight') : t('theme.toDark')}
      title={isDark ? t('theme.toLight') : t('theme.toDark')}
      aria-pressed={isDark}
      className={`group relative flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-cream-300 bg-surface text-charcoal shadow-xs transition-all duration-250 hover:border-sky-500/60 hover:bg-sky-50 hover:text-sky-700 active:scale-92 ${className}`}
    >
      <span
        className={`absolute inset-0 flex items-center justify-center transition-all duration-300 ${
          isDark
            ? 'rotate-0 scale-100 opacity-100 text-amber-500'
            : '-rotate-90 scale-50 opacity-0'
        }`}
        aria-hidden="true"
      >
        <Sun size={18} />
      </span>
      <span
        className={`absolute inset-0 flex items-center justify-center transition-all duration-300 ${
          isDark
            ? 'rotate-90 scale-50 opacity-0'
            : 'rotate-0 scale-100 opacity-100 text-sky-700'
        }`}
        aria-hidden="true"
      >
        <Moon size={18} />
      </span>
    </button>
  )
}

export function LanguageSelector({ className = '' }: { className?: string }) {
  const { t, language, setLanguage } = useI18n()
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const listboxId = useId()
  const current = LANGUAGE_OPTIONS.find((item) => item.code === language) ?? LANGUAGE_OPTIONS[0]

  useEffect(() => {
    if (!open) return
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [open])

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-label={t('nav.selectLanguage')}
        title={t('nav.selectLanguage')}
        onClick={() => setOpen((prev) => !prev)}
        className={`flex h-10 max-w-28 cursor-pointer items-center gap-1.5 rounded-xl border border-cream-300 bg-surface px-2.5 text-xs font-bold text-charcoal shadow-xs transition-all duration-200 hover:border-forest-400 hover:bg-forest-50 active:scale-95 sm:max-w-36 sm:px-3 ${
          open ? 'border-forest-500 ring-3 ring-sky-500/20' : ''
        }`}
      >
        <Languages size={16} className="shrink-0 text-forest-700" aria-hidden="true" />
        <span className="hidden truncate sm:inline">{current.nativeName}</span>
        <span className="sm:hidden">{current.shortCode}</span>
        <ChevronDown
          size={14}
          aria-hidden="true"
          className={`shrink-0 text-muted transition-transform duration-200 ${
            open ? 'rotate-180 text-forest-700' : ''
          }`}
        />
      </button>

      {open ? (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={t('nav.selectLanguage')}
          className="fg-menu-pop absolute right-0 z-50 mt-2 max-h-80 w-56 overflow-y-auto rounded-2xl border border-cream-300 bg-surface p-1.5 shadow-lift"
        >
          {LANGUAGE_OPTIONS.map((option) => {
            const isSelected = option.code === language
            return (
              <li
                key={option.code}
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  setLanguage(option.code)
                  setOpen(false)
                }}
                className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm transition-colors duration-150 ${
                  isSelected
                    ? 'bg-forest-50 font-bold text-forest-800'
                    : 'font-medium text-charcoal hover:bg-cream-200/75'
                }`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{option.nativeName}</span>
                  {option.englishName !== option.nativeName ? (
                    <span className="block truncate text-[11px] font-normal text-muted">
                      {option.englishName}
                    </span>
                  ) : null}
                </span>
                {isSelected ? (
                  <Check size={15} className="shrink-0 text-forest-700" aria-hidden="true" />
                ) : null}
              </li>
            )
          })}
        </ul>
      ) : null}
    </div>
  )
}
