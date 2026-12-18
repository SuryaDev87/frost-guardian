import { CircleAlert, Eye, ShieldCheck, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import gsap from 'gsap'
import { useI18n } from '../i18n'
import { statusSubtitleKey, statusTitleKey } from '../lib/risk'
import type { RiskLevel } from '../services/types'
import { SnowCap } from './SnowCap'

const tones: Record<
  RiskLevel,
  { wrapper: string; iconBox: string; icon: typeof ShieldCheck; label: string; accent: string }
> = {
  safe: {
    wrapper: 'border-forest-200 bg-gradient-to-br from-forest-50 via-surface to-sky-50',
    iconBox: 'bg-[#145333] text-white shadow-soft',
    icon: ShieldCheck,
    label: 'text-forest-800',
    accent: 'from-forest-500 to-sky-500',
  },
  watch: {
    wrapper: 'border-amber-100 bg-gradient-to-br from-amber-50 via-surface to-cream-50',
    iconBox: 'bg-amber-500 text-white shadow-soft',
    icon: Eye,
    label: 'text-amber-700',
    accent: 'from-amber-500 to-sky-500',
  },
  warning: {
    wrapper: 'border-danger-100 bg-gradient-to-br from-danger-50 via-surface to-amber-50/40',
    iconBox: 'bg-[#dc2626] text-white shadow-soft ring-4 ring-danger-500/15',
    icon: TriangleAlert,
    label: 'text-danger-700',
    accent: 'from-[#dc2626] to-amber-500',
  },
  unknown: {
    wrapper: 'border-cream-300 bg-gradient-to-br from-cream-100 via-surface to-cream-50',
    iconBox: 'bg-cream-300 text-charcoal shadow-soft',
    icon: CircleAlert,
    label: 'text-charcoal',
    accent: 'from-cream-300 to-amber-300',
  },
}

export function StatusBanner({
  level,
  children,
}: {
  level: RiskLevel
  children?: ReactNode
}) {
  const { t } = useI18n()
  const cardRef = useRef<HTMLElement>(null)
  const tone = tones[level]
  const Icon = tone.icon

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    if (!cardRef.current) return
    const ctx = gsap.context(() => {
      gsap.fromTo(
        cardRef.current,
        { opacity: 0.72, y: 10 },
        { opacity: 1, y: 0, duration: 0.42, ease: 'power2.out' },
      )
    }, cardRef)
    return () => ctx.revert()
  }, [level])

  return (
    <section
      ref={cardRef}
      className={`relative rounded-2xl border p-5 shadow-soft transition-colors sm:p-6 ${tone.wrapper}`}
      aria-labelledby="status-title"
    >
      <SnowCap variant="top-left-long" />
      <SnowCap variant="long" />
      <SnowCap variant="top-right" />
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 h-1 rounded-t-2xl bg-gradient-to-r ${tone.accent}`}
        aria-hidden="true"
      />
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <div
          className={`flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl transition-transform duration-300 ${tone.iconBox}`}
        >
          <Icon size={25} aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className={`fg-eyebrow ${tone.label}`}>{t('status.label')}</p>
          <h1 id="status-title" className="mt-1 text-2xl font-extrabold text-charcoal sm:text-3xl">
            {t(statusTitleKey(level))}
          </h1>
          <p className={`mt-1.5 max-w-2xl text-sm font-medium sm:text-base ${tone.label}`}>
            {t(statusSubtitleKey(level))}
          </p>
          {children ? <div className="mt-4">{children}</div> : null}
        </div>
      </div>
    </section>
  )
}
