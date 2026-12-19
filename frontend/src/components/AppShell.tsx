import {
  Bell,
  CloudSun,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  Settings,
  Sprout,
  Users,
} from 'lucide-react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useI18n } from '../i18n'
import { useAppData } from '../state/AppDataContext'
import { useOptionalAuth } from '../state/AuthContext'
import type { DemoScenario } from '../services/types'
import { BrandMark, LanguageSelector, ThemeToggleButton } from './BrandMark'
import { SnowCap } from './SnowCap'
import { UserAvatar } from './UserAvatar'
import { Badge, SelectMenu } from './ui'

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
    <div className="relative mb-6 rounded-2xl border border-amber-100 bg-amber-50 px-4 py-3.5 shadow-xs transition-colors">
      <SnowCap variant="short-2" />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <FlaskConical
            size={20}
            className="mt-0.5 shrink-0 text-amber-700"
            aria-hidden="true"
          />
          <p className="text-sm font-medium text-amber-700">{t('demo.banner')}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2.5 text-sm font-semibold text-amber-700">
          <span>{t('demo.scenario.label')}</span>
          <SelectMenu
            compact
            value={demoScenario}
            onChange={(value) => setDemoScenario(value as DemoScenario)}
            ariaLabel={t('demo.scenario.label')}
            title={t('demo.scenario.help')}
            className="min-w-42"
            options={scenarios.map((scenario) => ({
              value: scenario,
              label: t(`demo.scenario.${scenario}` as const),
            }))}
          />
        </div>
      </div>
    </div>
  )
}

export function AppShell() {
  const { t } = useI18n()
  const { isDemo, unreadCount } = useAppData()
  const auth = useOptionalAuth()
  const location = useLocation()

  return (
    <div className="min-h-dvh bg-transparent text-charcoal transition-colors duration-300">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-xl focus:bg-forest-800 focus:px-4 focus:py-2 focus:text-white"
      >
        {t('app.skip')}
      </a>

      <header className="sticky top-0 z-40 border-b border-cream-300 bg-surface/90 backdrop-blur-md transition-colors duration-300">
        <div className="mx-auto flex min-h-18 w-full items-center justify-between gap-2 px-3 py-1.5 sm:gap-3 sm:px-5">
          <BrandMark />

          <nav aria-label={t('nav.mainNav')} className="hidden min-w-0 items-center gap-0.5 lg:flex xl:gap-1">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `group flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2 text-xs font-semibold transition-all duration-200 active:scale-[0.97] xl:gap-2 xl:px-3 xl:text-sm ${
                    isActive
                      ? 'bg-forest-100 text-forest-900 shadow-xs'
                      : 'text-charcoal hover:bg-cream-200/80 hover:text-forest-800'
                  }`
                }
              >
                <item.icon
                  size={16}
                  aria-hidden="true"
                  className="shrink-0 transition-transform duration-200 group-hover:scale-110"
                />
                <span>{t(item.key)}</span>
                {item.to === '/alerts' && unreadCount > 0 ? (
                  <span
                    aria-label={t('notifications.unread', { count: String(unreadCount) })}
                    className="ml-0.5 inline-flex min-w-5 items-center justify-center rounded-full bg-[#dc2626] px-1.5 py-0.5 text-[10px] font-bold leading-none text-white"
                  >
                    {unreadCount}
                  </span>
                ) : null}
              </NavLink>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <ThemeToggleButton />

            <LanguageSelector />

            <NavLink
              to="/settings"
              aria-label={t('nav.settings')}
              className={({ isActive }) =>
                `flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-all duration-200 active:scale-95 ${
                  isActive
                    ? 'border-forest-300 bg-forest-100 text-forest-900 shadow-xs'
                    : 'border-transparent text-charcoal hover:border-cream-300 hover:bg-cream-200/80'
                }`
              }
            >
              <Settings size={19} aria-hidden="true" />
            </NavLink>

            {auth?.user ? (
              <button
                type="button"
                onClick={auth.signOut}
                aria-label={t('auth.logout')}
                title={t('auth.signedInAs', { name: auth.user.name })}
                className="flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-cream-300 bg-surface px-2 text-xs font-semibold text-charcoal shadow-xs transition-all duration-200 hover:border-danger-300 hover:bg-danger-50 hover:text-danger-700 active:scale-95"
              >
                <UserAvatar
                  name={auth.user.name}
                  avatarUrl={auth.user.avatar_url}
                  size={auth.user.avatar_url ? 'md' : 'sm'}
                />
                <span className="hidden whitespace-nowrap sm:inline">{t('auth.logout')}</span>
                <LogOut
                  size={15}
                  className="shrink-0 text-[#dc2626] dark:text-red-400"
                  aria-hidden="true"
                />
              </button>
            ) : null}

            <span className="hidden sm:inline-flex lg:hidden xl:inline-flex">
              <Badge tone={isDemo ? 'amber' : 'green'} className="whitespace-nowrap">
                {isDemo ? t('demo.badge') : t('api.badge')}
              </Badge>
            </span>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        className="relative z-10 mx-auto max-w-6xl px-4 pb-28 pt-5 lg:pb-12 lg:pt-7"
      >
        <DemoBanner />
        <div key={location.pathname} className="fg-page-enter">
          <Outlet />
        </div>
      </main>

      <nav
        aria-label={t('nav.mainNav')}
        className="fixed inset-x-0 bottom-0 z-40 border-t border-cream-300 bg-surface/95 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex min-h-16 flex-col items-center justify-center gap-1 px-1 text-[11px] font-semibold transition-colors ${
                  isActive ? 'text-forest-800' : 'text-muted hover:text-charcoal'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`relative flex h-7 w-12 items-center justify-center rounded-full transition-all duration-200 ${
                      isActive ? 'bg-forest-100 scale-105' : ''
                    }`}
                  >
                    <item.icon size={19} aria-hidden="true" />
                    {item.to === '/alerts' && unreadCount > 0 ? (
                      <span
                        aria-label={`${unreadCount} unread alerts`}
                        className="absolute -right-0.5 -top-0.5 inline-flex min-w-4 items-center justify-center rounded-full bg-[#dc2626] px-1 text-[10px] font-bold leading-4 text-white"
                      >
                        {unreadCount}
                      </span>
                    ) : null}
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
