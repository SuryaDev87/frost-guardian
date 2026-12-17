import { ShieldCheck, Eye, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import gsap from 'gsap'
import { useI18n } from '../i18n'
import { statusSubtitleKey, statusTitleKey } from '../lib/risk'
import type { RiskLevel } from '../services/types'

const tones: Record<
  RiskLevel,
  { wrapper: string; iconBox: string; icon: typeof ShieldCheck; label: string }
> = {
  safe: {
    wrapper: 'border-forest-200 bg-forest-50',
    iconBox: 'bg-forest-700 text-white',
    icon: ShieldCheck,
    label: 'text-forest-800',
  },
  watch: {
    wrapper: 'border-amber-100 bg-amber-50',
    iconBox: 'bg-amber-500 text-white',
    icon: Eye,
    label: 'text-amber-700',
  },
  warning: {
    wrapper: 'border-danger-100 bg-danger-50',
    iconBox: 'bg-danger-600 text-white',
    icon: TriangleAlert,
    label: 'text-danger-700',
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
        { opacity: 0.6, y: 8 },
        { opacity: 1, y: 0, duration: 0.45, ease: 'power2.out' },
      )
    }, cardRef)
    return () => ctx.revert()
  }, [level])

  return (
    <section
      ref={cardRef}
      className={`rounded-2xl border p-5 shadow-soft sm:p-6 ${tone.wrapper}`}
      aria-labelledby="status-title"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <div
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${tone.iconBox}`}
        >
          <Icon size={24} aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className={`fg-eyebrow ${tone.label}`}>{t('status.label')}</p>
          <h1 id="status-title" className="mt-1 text-2xl font-extrabold sm:text-3xl">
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
