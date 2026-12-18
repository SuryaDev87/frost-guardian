import {
  ArrowRight,
  BellRing,
  CheckCircle2,
  HeartHandshake,
  ShieldCheck,
  Snowflake,
  Sprout,
  Users,
} from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import gsap from 'gsap'
import { useI18n } from '../i18n'
import { cropLabel, stageLabel } from '../lib/labels'
import { BrandMark, LanguageSelector, ThemeToggleButton } from '../components/BrandMark'
import { SnowCap, type SnowCapVariant } from '../components/SnowCap'
import { buttonStyles, Card } from '../components/ui'

const benefitCaps: SnowCapVariant[] = ['top-left', 'short', 'short-2', 'top-right']
const stepCaps: SnowCapVariant[] = ['top-left-long', 'short-3', 'long-3', 'top-right']

const benefits = [
  {
    icon: ShieldCheck,
    title: 'landing.benefit1.title',
    body: 'landing.benefit1.body',
    iconTone: 'bg-forest-50 text-forest-700 border-forest-200',
  },
  {
    icon: Sprout,
    title: 'landing.benefit2.title',
    body: 'landing.benefit2.body',
    iconTone: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  {
    icon: BellRing,
    title: 'landing.benefit3.title',
    body: 'landing.benefit3.body',
    iconTone: 'bg-amber-50 text-amber-700 border-amber-100',
  },
  {
    icon: HeartHandshake,
    title: 'landing.benefit4.title',
    body: 'landing.benefit4.body',
    iconTone: 'bg-forest-50 text-forest-700 border-forest-200',
  },
] as const

const steps = [
  { title: 'landing.how.step1.title', body: 'landing.how.step1.body' },
  { title: 'landing.how.step2.title', body: 'landing.how.step2.body' },
  { title: 'landing.how.step3.title', body: 'landing.how.step3.body' },
  { title: 'landing.how.step4.title', body: 'landing.how.step4.body' },
] as const

const previewBars = [
  { height: 44, temp: '6°', risk: false },
  { height: 54, temp: '5°', risk: false },
  { height: 68, temp: '4°', risk: false },
  { height: 78, temp: '3°', risk: false },
  { height: 62, temp: '3°', risk: false },
  { height: 84, temp: '2°', risk: false },
  { height: 92, temp: '2°', risk: false },
  { height: 74, temp: '1°', risk: false },
  { height: 52, temp: '1°', risk: false },
  { height: 36, temp: '0°', risk: true },
  { height: 28, temp: '-1°', risk: true },
  { height: 22, temp: '-1°', risk: true },
]

export function LandingPage() {
  const { t } = useI18n()
  const heroRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    if (!heroRef.current) return
    const ctx = gsap.context(() => {
      gsap.from('.fg-hero-item', {
        y: 18,
        duration: 0.65,
        ease: 'power2.out',
        stagger: 0.08,
        clearProps: 'transform',
      })
      gsap.from('.fg-hero-visual', {
        y: 22,
        scale: 0.98,
        duration: 0.8,
        delay: 0.14,
        ease: 'power2.out',
        clearProps: 'transform',
      })
    }, heroRef)
    return () => ctx.revert()
  }, [])

  return (
    <div className="fg-page-enter min-h-dvh bg-transparent text-charcoal transition-colors duration-300">
      <header className="sticky top-0 z-40 border-b border-cream-300 bg-surface/90 backdrop-blur-md transition-colors duration-300">
        <div className="mx-auto flex min-h-18 max-w-6xl items-center justify-between gap-2 px-3 py-1.5 sm:gap-3 sm:px-4">
          <BrandMark />

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <ThemeToggleButton />
            <LanguageSelector />
            <Link to="/dashboard" className={`${buttonStyles('secondary', 'md')} hidden md:inline-flex`}>
              {t('nav.openDashboard')}
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      <main className="relative z-10">
        <section ref={heroRef} className="fg-hero-surface border-b border-cream-300">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:py-16 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:gap-14">
            <div>
              <p className="fg-eyebrow fg-hero-item">
                <Snowflake size={14} className="text-sky-600" aria-hidden="true" />
                {t('landing.eyebrow')}
              </p>
              <h1 className="fg-hero-item mt-4 text-4xl font-extrabold leading-[1.1] text-forest-950 sm:text-5xl">
                {t('landing.title')}{' '}
                <span className="block bg-gradient-to-r from-forest-600 via-sky-600 to-forest-700 bg-clip-text text-transparent">
                  {t('landing.titleAccent')}
                </span>
              </h1>
              <p className="fg-hero-item mt-5 max-w-xl text-base text-muted sm:text-lg">
                {t('landing.subtitle')}
              </p>
              <div className="fg-hero-item mt-7 flex flex-col gap-3 sm:flex-row">
                <Link to="/dashboard" className={buttonStyles('primary', 'lg')}>
                  {t('landing.ctaPrimary')}
                  <ArrowRight size={18} aria-hidden="true" />
                </Link>
                <a href="#how-it-works" className={buttonStyles('secondary', 'lg')}>
                  {t('landing.ctaSecondary')}
                </a>
              </div>
              <p className="fg-hero-item mt-5 flex items-start gap-2 text-sm text-muted">
                <CheckCircle2
                  size={17}
                  className="mt-0.5 shrink-0 text-forest-600"
                  aria-hidden="true"
                />
                {t('landing.trust')}
              </p>
            </div>

            <div className="fg-hero-visual">
              <Card interactive className="relative overflow-hidden p-5 sm:p-6">
                <div className="pointer-events-none absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-forest-500 via-sky-500 to-danger-500" />
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                      {t('landing.visual.title')}
                    </p>
                    <p className="mt-1 text-sm font-bold text-charcoal">
                      {cropLabel(t, 'mustard')} · {stageLabel(t, 'flowering')}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-danger-100 bg-danger-50 px-3 py-1 text-xs font-bold text-danger-700">
                    <span className="h-1.5 w-1.5 rounded-full bg-danger-500" aria-hidden="true" />
                    {t('landing.visual.status')}
                  </span>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-3">
                  <div className="rounded-2xl border border-danger-100 bg-danger-50/70 p-4">
                    <p className="text-xs font-semibold text-danger-700">
                      {t('landing.visual.tempLabel')}
                    </p>
                    <p className="mt-1 text-3xl font-extrabold text-danger-600">
                      {t('landing.visual.tempValue')}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-sky-200/70 bg-sky-50/80 p-4">
                    <p className="text-xs font-semibold text-sky-700">{t('common.crop')}</p>
                    <p className="mt-1 text-sm font-bold text-charcoal">{cropLabel(t, 'mustard')}</p>
                    <p className="text-sm font-semibold text-sky-700">0°C</p>
                  </div>
                </div>

                <div className="mt-4 rounded-2xl border border-cream-300 bg-cream-50 p-4">
                  <p className="text-xs font-semibold text-muted">
                    {t('landing.visual.threshold')}
                  </p>
                  <div className="mt-3 flex items-end gap-1.5" aria-hidden="true">
                    {previewBars.map((bar, index) => (
                      <span
                        key={index}
                        className={`w-full rounded-t-md transition-all duration-300 ${
                          bar.risk
                            ? 'bg-danger-500'
                            : index >= 6
                              ? 'bg-sky-500'
                              : 'bg-forest-400'
                        }`}
                        style={{ height: `${bar.height * 0.44}px` }}
                      />
                    ))}
                  </div>
                </div>

                <div className="mt-4 flex items-start gap-3 rounded-2xl border border-forest-200 bg-forest-50 p-4">
                  <HeartHandshake
                    size={20}
                    className="mt-0.5 shrink-0 text-forest-700"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-xs font-semibold text-forest-700">
                      {t('landing.visual.family')}
                    </p>
                    <p className="mt-0.5 text-sm font-medium text-charcoal">
                      {t('landing.visual.familyText')}
                    </p>
                  </div>
                </div>

                <p className="mt-4 text-sm text-muted">{t('landing.visual.action')}</p>
              </Card>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-14 sm:py-18">
          <div className="max-w-2xl">
            <p className="fg-eyebrow">{t('landing.benefits.eyebrow')}</p>
            <h2 className="mt-2 text-2xl font-extrabold sm:text-3xl">
              {t('landing.benefits.title')}
            </h2>
            <p className="mt-2 text-muted">{t('landing.benefits.subtitle')}</p>
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {benefits.map((benefit, index) => (
              <Card
                key={benefit.title}
                as="article"
                interactive
                snowCap={benefitCaps[index % benefitCaps.length]}
                className="p-5"
              >
                <span
                  className={`flex h-11 w-11 items-center justify-center rounded-2xl border ${benefit.iconTone}`}
                >
                  <benefit.icon size={21} aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-base font-bold text-charcoal">{t(benefit.title)}</h3>
                <p className="mt-1.5 text-sm text-muted">{t(benefit.body)}</p>
              </Card>
            ))}
          </div>
        </section>

        <section id="how-it-works" className="fg-grid-pattern border-y border-cream-300 bg-cream-50/75">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:py-18">
            <div className="max-w-2xl">
              <p className="fg-eyebrow">{t('landing.how.eyebrow')}</p>
              <h2 className="mt-2 text-2xl font-extrabold sm:text-3xl">
                {t('landing.how.title')}
              </h2>
            </div>
            <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {steps.map((step, index) => (
                <li key={step.title} className="fg-card fg-card-interactive relative p-5">
                  <SnowCap variant={stepCaps[index % stepCaps.length]} />
                  <h3 className="text-base font-bold text-forest-800">{t(step.title)}</h3>
                  <p className="mt-1.5 text-sm text-muted">{t(step.body)}</p>
                </li>
              ))}
            </ol>
            <p className="mt-8 max-w-3xl rounded-2xl border border-amber-100 bg-amber-50 px-4 py-3 text-sm text-amber-700">
              {t('landing.disclaimer')}
            </p>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-14">
          <div className="relative flex flex-col items-start justify-between gap-6 rounded-3xl bg-gradient-to-br from-[#145333] via-[#1b6940] to-[#135782] px-6 py-8 text-white shadow-lift sm:flex-row sm:items-center sm:px-10">
            <SnowCap variant="long" />
            <SnowCap variant="top-right" />
            <div>
              <p className="text-sm font-semibold text-white/80">{t('app.tagline')}</p>
              <h2 className="mt-1 max-w-xl text-2xl font-extrabold">{t('landing.title')}</h2>
            </div>
            <Link
              to="/dashboard"
              className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#fffdf7] px-5 py-2.5 font-bold text-[#145333] shadow-soft transition-all duration-200 hover:scale-[1.02] hover:bg-white active:scale-[0.98]"
            >
              {t('landing.ctaPrimary')}
              <ArrowRight size={18} aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>

      <footer className="relative z-10 border-t border-cream-300 bg-surface">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#145333] text-white">
              <Users size={17} aria-hidden="true" />
            </span>
            <p className="text-sm text-muted">{t('landing.footerNote')}</p>
          </div>
          <nav className="flex flex-wrap gap-4 text-sm font-semibold text-forest-800">
            <Link to="/" className="hover:underline">
              {t('landing.footerHome')}
            </Link>
            <Link to="/settings#privacy" className="hover:underline">
              {t('landing.footerPrivacy')}
            </Link>
            <Link to="/settings" className="hover:underline">
              {t('landing.footerSettings')}
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  )
}
