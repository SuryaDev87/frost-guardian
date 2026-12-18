import { Check, ChevronDown, X } from 'lucide-react'
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { useI18n } from '../i18n'
import { SnowCap, type SnowCapVariant } from './SnowCap'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
type Size = 'md' | 'lg' | 'sm'

const variants: Record<Variant, string> = {
  primary:
    'bg-[#145333] text-white hover:bg-[#0f4028] active:bg-[#0a2f1d] shadow-soft border border-[#145333] hover:shadow-lift',
  secondary:
    'bg-surface text-forest-800 border border-cream-300 hover:bg-forest-50 hover:border-forest-300 hover:shadow-soft',
  ghost:
    'bg-transparent text-forest-800 hover:bg-forest-50 border border-transparent hover:border-forest-200/70',
  danger:
    'bg-[#dc2626] text-white hover:bg-[#b91c1c] active:bg-[#991b1b] border border-[#dc2626] shadow-soft',
}

const sizes: Record<Size, string> = {
  sm: 'min-h-9 px-3.5 py-1.5 text-sm',
  md: 'min-h-11 px-4 py-2 text-sm',
  lg: 'min-h-12 px-5 py-2.5 text-base',
}

export function buttonStyles(variant: Variant = 'primary', size: Size = 'md'): string {
  return [
    'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-all duration-200',
    'cursor-pointer select-none active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-55 disabled:active:scale-100',
    variants[variant],
    sizes[size],
  ].join(' ')
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
}

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}: ButtonProps) {
  return <button type={type} className={`${buttonStyles(variant, size)} ${className}`} {...props} />
}

export function Card({
  children,
  className = '',
  id,
  as: Tag = 'section',
  interactive = false,
  snowCap,
}: {
  children: ReactNode
  className?: string
  id?: string
  as?: 'section' | 'article' | 'div'
  interactive?: boolean
  snowCap?: SnowCapVariant | 'none'
}) {
  return (
    <Tag
      id={id}
      className={`fg-card relative ${interactive ? 'fg-card-interactive' : ''} ${className}`}
    >
      {snowCap && snowCap !== 'none' ? <SnowCap variant={snowCap} /> : null}
      {children}
    </Tag>
  )
}

export function Badge({
  children,
  tone = 'neutral',
  className = '',
}: {
  children: ReactNode
  tone?: 'neutral' | 'green' | 'amber' | 'red' | 'blue'
  className?: string
}) {
  const tones = {
    neutral: 'bg-cream-200 text-charcoal border-cream-300',
    green: 'bg-forest-50 text-forest-800 border-forest-200',
    amber: 'bg-amber-50 text-amber-700 border-amber-100',
    red: 'bg-danger-50 text-danger-700 border-danger-100',
    blue: 'bg-sky-50 text-sky-700 border-sky-200',
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold leading-none transition-colors ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  )
}

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string
  subtitle?: string
  action?: ReactNode
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-extrabold text-charcoal sm:text-3xl">{title}</h1>
        {subtitle ? <p className="mt-1.5 max-w-2xl text-muted">{subtitle}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  )
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-xl bg-cream-300/70 ${className}`} />
}

export function LoadingBlock({ label }: { label: string }) {
  return (
    <div role="status" aria-live="polite" className="space-y-3 py-4">
      <span className="sr-only">{label}</span>
      <Skeleton className="h-6 w-1/3" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-4 w-2/3" />
    </div>
  )
}

export function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon?: ReactNode
  title: string
  body?: string
  action?: ReactNode
}) {
  return (
    <div className="fg-card relative flex flex-col items-center px-6 py-10 text-center">
      <SnowCap variant="short-2" />
      {icon ? (
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-forest-200 bg-forest-50 text-forest-700">
          {icon}
        </div>
      ) : null}
      <h2 className="text-lg font-bold">{title}</h2>
      {body ? <p className="mt-1.5 max-w-md text-sm text-muted">{body}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  )
}

export function ErrorNotice({
  title,
  message,
  retryLabel,
  onRetry,
}: {
  title: string
  message: string
  retryLabel: string
  onRetry?: () => void
}) {
  return (
    <div
      role="alert"
      className="rounded-2xl border border-danger-100 bg-danger-50 px-4 py-3.5 text-sm text-danger-700"
    >
      <p className="font-bold">{title}</p>
      <p className="mt-0.5">{message}</p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="mt-2 min-h-9 cursor-pointer rounded-lg border border-danger-500/40 bg-surface px-3 font-semibold text-danger-700 transition-colors hover:bg-danger-100/40"
        >
          {retryLabel}
        </button>
      ) : null}
    </div>
  )
}

const modalSizes = {
  md: 'max-w-xl',
  lg: 'max-w-3xl',
  wide: 'max-w-5xl',
} as const

export function Modal({
  open,
  title,
  onClose,
  size = 'md',
  children,
}: {
  open: boolean
  title: string
  onClose: () => void
  size?: keyof typeof modalSizes
  children: ReactNode
}) {
  const titleId = useId()
  const { t } = useI18n()
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [open, onClose])

  if (!open) return null

  const dialog = (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs sm:p-6"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`fg-modal-enter max-h-[90dvh] w-full ${modalSizes[size]} overflow-y-auto rounded-2xl border border-cream-300 bg-surface p-5 text-charcoal shadow-lift sm:p-6`}
      >
        <div className="mb-3 flex items-start justify-between gap-4 border-b border-cream-300/80 pb-3">
          <h2 id={titleId} className="text-xl font-bold">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-cream-300 text-charcoal transition-colors hover:bg-cream-200"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )

  return typeof document !== 'undefined' ? createPortal(dialog, document.body) : dialog
}

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
}) {
  return (
    <label className="group flex min-h-12 cursor-pointer items-center justify-between gap-4 rounded-xl px-2 py-1.5 transition-colors hover:bg-cream-200/50">
      <span className="text-sm font-medium text-charcoal">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative h-7 w-13 shrink-0 cursor-pointer rounded-full border transition-all duration-250 focus-visible:ring-3 focus-visible:ring-sky-500/35 ${
          checked
            ? 'border-[#145333] bg-[#145333] shadow-inner'
            : 'border-cream-300 bg-cream-200 group-hover:border-forest-400'
        }`}
      >
        <span
          className={`absolute top-0.5 flex h-5.5 w-5.5 items-center justify-center rounded-full bg-white shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
            checked ? 'translate-x-6.5' : 'translate-x-0.5'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full transition-colors ${
              checked ? 'bg-[#145333]' : 'bg-muted/50'
            }`}
          />
        </span>
      </button>
    </label>
  )
}

export function Checkbox({
  checked,
  onChange,
  label,
  hint,
  id,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
  hint?: string
  id?: string
}) {
  const autoId = useId()
  const inputId = id ?? autoId

  return (
    <label
      htmlFor={inputId}
      className="group flex cursor-pointer items-start gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-cream-200/50"
    >
      <span className="relative mt-0.5 flex h-5.5 w-5.5 shrink-0 items-center justify-center">
        <input
          id={inputId}
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className={`flex h-5.5 w-5.5 items-center justify-center rounded-lg border transition-all duration-200 peer-focus-visible:ring-3 peer-focus-visible:ring-sky-500/35 ${
            checked
              ? 'scale-100 border-[#145333] bg-[#145333] text-white shadow-xs'
              : 'border-cream-300 bg-surface text-transparent group-hover:border-forest-500'
          }`}
        >
          <Check
            size={14}
            strokeWidth={3}
            className={`transition-transform duration-200 ${checked ? 'scale-100' : 'scale-0'}`}
          />
        </span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-charcoal">{label}</span>
        {hint ? <span className="mt-0.5 block text-xs text-muted">{hint}</span> : null}
      </span>
    </label>
  )
}

export interface SelectOption<T extends string = string> {
  value: T
  label: string
  sublabel?: string
}

export function SelectMenu<T extends string = string>({
  value,
  onChange,
  options,
  id,
  ariaLabel,
  title,
  className = '',
  compact = false,
}: {
  value: T
  onChange: (next: T) => void
  options: SelectOption<T>[]
  id?: string
  ariaLabel?: string
  title?: string
  className?: string
  compact?: boolean
}) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const listboxId = useId()

  const activeOption = options.find((opt) => opt.value === value) ?? options[0]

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

  function handleTriggerKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) {
        setOpen(true)
        return
      }
      const currentIndex = options.findIndex((o) => o.value === value)
      const delta = event.key === 'ArrowDown' ? 1 : -1
      const nextIndex = (currentIndex + delta + options.length) % options.length
      if (options[nextIndex]) {
        onChange(options[nextIndex].value)
      }
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      setOpen((prev) => !prev)
    }
  }

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-label={ariaLabel}
        title={title}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
        className={`flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl border border-cream-300 bg-surface text-left font-semibold text-charcoal shadow-xs transition-all duration-200 hover:border-forest-400 hover:bg-cream-50 focus:outline-none focus-visible:ring-3 focus-visible:ring-sky-500/30 ${
          compact ? 'min-h-10 px-3 text-sm' : 'min-h-11.5 px-3.5 py-2 text-sm sm:text-base'
        } ${open ? 'border-forest-500 ring-3 ring-sky-500/20' : ''}`}
      >
        <span className="truncate">{activeOption?.label ?? ''}</span>
        <ChevronDown
          size={16}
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
          aria-label={ariaLabel}
          className="fg-menu-pop absolute left-0 right-0 z-50 mt-1.5 max-h-64 min-w-44 overflow-y-auto rounded-2xl border border-cream-300 bg-surface p-1.5 shadow-lift"
        >
          {options.map((option) => {
            const isSelected = option.value === value
            return (
              <li
                key={option.value}
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(option.value)
                  setOpen(false)
                }}
                className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm transition-colors duration-150 ${
                  isSelected
                    ? 'bg-forest-50 font-bold text-forest-800'
                    : 'font-medium text-charcoal hover:bg-cream-200/75'
                }`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{option.label}</span>
                  {option.sublabel ? (
                    <span className="block truncate text-xs font-normal text-muted">
                      {option.sublabel}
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
