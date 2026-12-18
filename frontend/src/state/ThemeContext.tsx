import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react'
import { flushSync } from 'react-dom'

export type ThemeMode = 'light' | 'dark'

const THEME_STORAGE_KEY = 'fg.theme.v1'

interface ThemeContextValue {
  theme: ThemeMode
  isDark: boolean
  snowfallEnabled: boolean
  setSnowfallEnabled: (enabled: boolean) => void
  setTheme: (
    next: ThemeMode,
    origin?: MouseEvent<HTMLElement> | { x: number; y: number } | HTMLElement | null,
  ) => void
  toggleTheme: (
    eventOrOrigin?: MouseEvent<HTMLElement> | { x: number; y: number } | HTMLElement | null,
  ) => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

function readInitialTheme(): ThemeMode {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY)
    if (stored === 'dark' || stored === 'light') return stored
    if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) return 'dark'
  } catch {
    // Ignore storage/media failures and fall back to light mode.
  }
  return 'light'
}

function applyDomTheme(mode: ThemeMode) {
  const root = document.documentElement
  root.classList.toggle('dark', mode === 'dark')
  root.dataset.theme = mode
  root.style.colorScheme = mode
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) {
    meta.setAttribute('content', mode === 'dark' ? '#130e0b' : '#1b6642')
  }
}

function resolveOrigin(
  input?: MouseEvent<HTMLElement> | { x: number; y: number } | HTMLElement | null,
): { x: number; y: number } {
  const fallback = {
    x: typeof window !== 'undefined' ? window.innerWidth - 48 : 0,
    y: 36,
  }
  if (!input) return fallback

  if ('currentTarget' in input && input.currentTarget instanceof HTMLElement) {
    const rect = input.currentTarget.getBoundingClientRect()
    if (rect.width > 0 || rect.height > 0) {
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
    }
    return { x: input.clientX || fallback.x, y: input.clientY || fallback.y }
  }

  if (input instanceof HTMLElement) {
    const rect = input.getBoundingClientRect()
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
  }

  if ('x' in input && 'y' in input) {
    return input
  }

  return fallback
}

type ViewTransitionDocument = Document & {
  startViewTransition?: (updateCallback: () => void) => {
    ready: Promise<void>
    finished: Promise<void>
  }
}

function triggerFallbackRipple(x: number, y: number, nextTheme: ThemeMode) {
  if (typeof document === 'undefined' || !document.body) return
  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y),
  )
  const overlay = document.createElement('div')
  overlay.setAttribute('aria-hidden', 'true')
  overlay.style.position = 'fixed'
  overlay.style.inset = '0'
  overlay.style.pointerEvents = 'none'
  overlay.style.zIndex = '9999'
  overlay.style.background =
    nextTheme === 'dark'
      ? 'radial-gradient(circle at center, rgba(20, 14, 11, 0.28), rgba(27, 102, 66, 0.14))'
      : 'radial-gradient(circle at center, rgba(250, 246, 238, 0.35), rgba(90, 194, 248, 0.14))'
  overlay.style.clipPath = `circle(0px at ${x}px ${y}px)`
  document.body.appendChild(overlay)

  const anim = overlay.animate?.(
    [
      { clipPath: `circle(0px at ${x}px ${y}px)`, opacity: 0.9 },
      { clipPath: `circle(${endRadius}px at ${x}px ${y}px)`, opacity: 0 },
    ],
    {
      duration: 560,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'forwards',
    },
  )

  if (anim) {
    anim.onfinish = () => overlay.remove()
  } else {
    window.setTimeout(() => overlay.remove(), 580)
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(readInitialTheme)
  const [snowfallEnabled, setSnowfallEnabled] = useState<boolean>(true)

  useEffect(() => {
    applyDomTheme(theme)
  }, [theme])

  const setTheme = useCallback(
    (
      next: ThemeMode,
      originInput?: MouseEvent<HTMLElement> | { x: number; y: number } | HTMLElement | null,
    ) => {
      if (next === theme) return

      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next)
      } catch {
        // Theme still updates in memory if storage is restricted.
      }

      const reducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

      if (reducedMotion || typeof document === 'undefined') {
        applyDomTheme(next)
        setThemeState(next)
        return
      }

      const { x, y } = resolveOrigin(originInput)
      const doc = document as ViewTransitionDocument

      if (typeof doc.startViewTransition === 'function') {
        const endRadius = Math.hypot(
          Math.max(x, window.innerWidth - x),
          Math.max(y, window.innerHeight - y),
        )

        const transition = doc.startViewTransition(() => {
          applyDomTheme(next)
          flushSync(() => {
            setThemeState(next)
          })
        })

        transition.ready
          .then(() => {
            document.documentElement.animate(
              {
                clipPath: [
                  `circle(0px at ${x}px ${y}px)`,
                  `circle(${endRadius}px at ${x}px ${y}px)`,
                ],
              },
              {
                duration: 580,
                easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
                pseudoElement: '::view-transition-new(root)',
              },
            )
          })
          .catch(() => {
            // Ignore aborted transition animations when rapid clicks happen.
          })
        return
      }

      applyDomTheme(next)
      setThemeState(next)
      triggerFallbackRipple(x, y, next)
    },
    [theme],
  )

  const toggleTheme = useCallback(
    (eventOrOrigin?: MouseEvent<HTMLElement> | { x: number; y: number } | HTMLElement | null) => {
      setTheme(theme === 'dark' ? 'light' : 'dark', eventOrOrigin)
    },
    [theme, setTheme],
  )

  const value = useMemo(
    () => ({
      theme,
      isDark: theme === 'dark',
      snowfallEnabled,
      setSnowfallEnabled,
      setTheme,
      toggleTheme,
    }),
    [theme, snowfallEnabled, setSnowfallEnabled, setTheme, toggleTheme],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider')
  return ctx
}
