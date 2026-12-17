import {
  Bell,
  CloudSun,
  FlaskConical,
  LayoutDashboard,
  Settings,
  Sprout,
  Users,
} from 'lucide-react'
import { NavLink, Outlet } from 'react-router-dom'
import { useI18n } from '../i18n'
import { useAppData } from '../state/AppDataContext'
import type { DemoScenario } from '../services/types'
import { Badge } from './ui'

const navItems = [
  { to: '/dashboard', key: 'nav.dashboard', icon: LayoutDashboard },
  { to: '/fields', key: 'nav.fields', icon: Sprout },
  { to: '/forecast', key: 'nav.forecast', icon: CloudSun },
  { to: '/alerts', key: 'nav.alerts', icon: Bell },
  { to: '/family', key: 'nav.family', icon: Users },
] as const

function DemoBanner() {
  const { t } = useI18n()
  const { isDemo, demoScenario, setDemoScenario } = useAppData()
  if (!isDemo) return null
  const scenarios: DemoScenario[] = ['frost', 'mild', 'borderline']
  return (
    <div className="mb-6 rounded-2xl border border-amber-100 bg-amber-50 px-4 py-3.5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <FlaskConical
            size={20}
            className="mt-0.5 shrink-0 text-amber-700"
            aria-hidden="true"
          />
          <p className="text-sm font-medium text-amber-700">{t('demo.banner')}</p>
        </div>
        <label className="flex shrink-0 items-center gap-2 text-sm font-semibold text-amber-700">
          <span>{t('demo.scenario.label')}</span>
          <select
            value={demoScenario}
            onChange={(event) => setDemoScenario(event.target.value as DemoScenario)}
            aria-label={t('demo.scenario.label')}
            title={t('demo.scenario.help')}
            className="min-h-10 rounded-xl border border-amber-500/30 bg-white px-2.5 text-sm font-semibold text-charcoal"
          >
            {scenarios.map((scenario) => (
              <option key={scenario} value={scenario}>
                {t(`demo.scenario.${scenario}` as const)}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  )
}

export function AppShell() {
  const { t, language, setLanguage } = useI18n()
  const { isDemo } = useAppData()

  return (
    <div className="min-h-dvh bg-cream-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-xl focus:bg-forest-800 focus:px-4 focus:py-2 focus:text-white"
      >
        {t('app.skip')}
      </a>

      <header className="sticky top-0 z-40 border-b border-cream-300 bg-cream-50/95 backdrop-blur-sm">
        <div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-3 px-4">
          <NavLink to="/" className="flex min-h-11 items-center gap-2.5 rounded-xl">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-forest-700 text-white">
              <Sprout size={20} aria-hidden="true" />
            </span>
            <span className="leading-tight">
              <span className="block text-base font-extrabold tracking-tight text-forest-900">
                {t('app.name')}
              </span>
              <span className="hidden text-[11px] font-medium text-muted xs:block">
                {t('app.tagline')}
              </span>
            </span>
          </NavLink>

          <nav aria-label={t('nav.mainNav')} className="hidden items-center gap-1 md:flex">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex min-h-10 items-center gap-2 rounded-xl px-3 text-sm font-semibold transition-colors ${
                    isActive
                      ? 'bg-forest-100 text-forest-900'
                      : 'text-charcoal hover:bg-cream-200'
                  }`
                }
              >
                <item.icon size={17} aria-hidden="true" />
                {t(item.key)}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-1.5">
            <span className="hidden sm:block">
              <Badge tone={isDemo ? 'amber' : 'green'}>
                {isDemo ? t('demo.badge') : t('api.badge')}
              </Badge>
            </span>
            <button
              type="button"
              onClick={() => setLanguage(language === 'en' ? 'hi' : 'en')}
              className="flex min-h-10 items-center rounded-xl border border-cream-300 bg-white px-2.5 text-xs font-bold text-charcoal hover:bg-cream-100"
              aria-label={language === 'en' ? 'भाषा बदलें: हिन्दी' : 'Switch language to English'}
            >
              {language === 'en' ? 'हिं' : 'EN'}
            </button>
            <NavLink
              to="/settings"
              aria-label={t('nav.settings')}
              className={({ isActive }) =>
                `flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
                  isActive ? 'bg-forest-100 text-forest-900' : 'text-charcoal hover:bg-cream-200'
                }`
              }
            >
              <Settings size={19} aria-hidden="true" />
            </NavLink>
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-6xl px-4 pb-28 pt-5 md:pb-12 md:pt-7">
        <DemoBanner />
        <Outlet />
      </main>

      <nav
        aria-label={t('nav.mainNav')}
        className="fixed inset-x-0 bottom-0 z-40 border-t border-cream-300 bg-white/95 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm md:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex min-h-16 flex-col items-center justify-center gap-1 px-1 text-[11px] font-semibold ${
                  isActive ? 'text-forest-800' : 'text-muted'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`flex h-7 w-12 items-center justify-center rounded-full ${
                      isActive ? 'bg-forest-100' : ''
                    }`}
                  >
                    <item.icon size={19} aria-hidden="true" />
                  </span>
                  <span className="max-w-full truncate">{t(item.key)}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}
