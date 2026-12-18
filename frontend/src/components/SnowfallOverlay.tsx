import { useEffect, useRef } from 'react'
import frostDarkUrl from '../assests/snow/frost-dark.png'
import frostLightUrl from '../assests/snow/frost-light.png'
import { useTheme } from '../state/ThemeContext'

interface Flake {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  alpha: number
  kind: 'dot' | 'frost'
  rotation: number
  rotSpeed: number
}

function getFlakeCounts(width: number, height: number): { dots: number; frost: number } {
  const area = width * height
  if (width < 640) {
    return {
      dots: Math.min(14, Math.max(8, Math.round(area / 42000))),
      frost: 2,
    }
  }
  if (width < 1024) {
    return {
      dots: Math.min(34, Math.max(18, Math.round(area / 30000))),
      frost: 4,
    }
  }
  const dots = Math.min(60, Math.max(32, Math.round(area / 26000)))
  return {
    dots,
    frost: Math.min(8, Math.max(5, Math.round(dots * 0.14))),
  }
}

function createDotSprite(isDark: boolean): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 32
  canvas.height = 32
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const grad = ctx.createRadialGradient(16, 16, 1, 16, 16, 15)
  if (isDark) {
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)')
    grad.addColorStop(0.55, 'rgba(240, 249, 255, 0.92)')
    grad.addColorStop(0.82, 'rgba(168, 221, 246, 0.34)')
    grad.addColorStop(1, 'rgba(168, 221, 246, 0)')
  } else {
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)')
    grad.addColorStop(0.54, 'rgba(255, 255, 255, 0.95)')
    grad.addColorStop(0.82, 'rgba(38, 142, 199, 0.34)')
    grad.addColorStop(1, 'rgba(38, 142, 199, 0)')
  }
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 32, 32)
  return canvas
}

function bakeSprite(img: HTMLImageElement): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.drawImage(img, 0, 0, 64, 64)
  return canvas
}

function spawnFlake(
  width: number,
  height: number,
  kind: 'dot' | 'frost',
  initialScatter: boolean,
): Flake {
  const depth = Math.random()
  const speed = kind === 'frost' ? 66 + depth * 42 : 50 + depth * 84
  // Diagonal down-left trajectory from top-right corner toward bottom-left / left-down sides.
  const angle = Math.PI * (0.71 + Math.random() * 0.08)
  const vx = Math.cos(angle) * speed
  const vy = Math.sin(angle) * speed

  const size = kind === 'frost' ? 15 + depth * 12 : 4.5 + depth * 8
  const alpha = kind === 'frost' ? 0.56 + depth * 0.3 : 0.48 + depth * 0.44
  const margin = size + 24

  let x: number
  let y: number

  if (initialScatter) {
    x = Math.random() * (width + margin * 2) - margin
    y = Math.random() * (height + margin * 2) - margin
  } else if (Math.random() < 0.56) {
    x = width * 0.12 + Math.random() * (width * 0.92 + height * 0.38)
    y = -margin - Math.random() * 36
  } else {
    x = width + margin + Math.random() * 36
    y = -height * 0.12 + Math.random() * (height * 0.92)
  }

  return {
    x,
    y,
    vx,
    vy,
    size,
    alpha,
    kind,
    rotation: Math.random() * Math.PI * 2,
    rotSpeed: kind === 'frost' ? (Math.random() - 0.5) * 0.45 : 0,
  }
}

export function SnowfallOverlay() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { isDark, snowfallEnabled } = useTheme()
  const themeRef = useRef(isDark)
  const spritesRef = useRef<{
    dotLight: HTMLCanvasElement | null
    dotDark: HTMLCanvasElement | null
    frostLight: HTMLCanvasElement | null
    frostDark: HTMLCanvasElement | null
  }>({
    dotLight: null,
    dotDark: null,
    frostLight: null,
    frostDark: null,
  })

  useEffect(() => {
    themeRef.current = isDark
  }, [isDark])

  useEffect(() => {
    if (!snowfallEnabled) return
    const canvas = canvasRef.current
    if (!canvas) return

    let ctx: CanvasRenderingContext2D | null = null
    try {
      ctx = canvas.getContext('2d', { alpha: true })
    } catch {
      ctx = null
    }
    if (!ctx) return

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    spritesRef.current.dotLight = createDotSprite(false)
    spritesRef.current.dotDark = createDotSprite(true)

    let cancelled = false

    const lightImg = new Image()
    lightImg.onload = () => {
      if (!cancelled) spritesRef.current.frostLight = bakeSprite(lightImg)
    }
    lightImg.src = frostLightUrl

    const darkImg = new Image()
    darkImg.onload = () => {
      if (!cancelled) spritesRef.current.frostDark = bakeSprite(darkImg)
    }
    darkImg.src = frostDarkUrl

    let width = window.innerWidth
    let height = window.innerHeight
    let dpr = Math.min(window.devicePixelRatio || 1, 2)

    const buildFlakes = (w: number, h: number): Flake[] => {
      const { dots, frost } = getFlakeCounts(w, h)
      return [
        ...Array.from({ length: dots }, () => spawnFlake(w, h, 'dot', true)),
        ...Array.from({ length: frost }, () => spawnFlake(w, h, 'frost', true)),
      ]
    }

    let flakes: Flake[] = buildFlakes(width, height)
    let lastCountKey = `${flakes.length}`

    const resize = () => {
      width = window.innerWidth
      height = window.innerHeight
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)

      const counts = getFlakeCounts(width, height)
      const nextKey = `${counts.dots}:${counts.frost}`
      if (nextKey !== lastCountKey) {
        lastCountKey = nextKey
        flakes = buildFlakes(width, height)
      }
    }

    resize()

    const drawFrame = (dt: number) => {
      if (!ctx) return
      ctx.clearRect(0, 0, width, height)

      const dark = themeRef.current
      const dotSprite = dark ? spritesRef.current.dotDark : spritesRef.current.dotLight
      const frostSprite = dark ? spritesRef.current.frostDark : spritesRef.current.frostLight

      for (let i = 0; i < flakes.length; i += 1) {
        const flake = flakes[i]
        flake.x += flake.vx * dt
        flake.y += flake.vy * dt
        if (flake.rotSpeed !== 0) {
          flake.rotation += flake.rotSpeed * dt
        }

        const margin = flake.size + 28
        if (flake.x < -margin || flake.y > height + margin) {
          flakes[i] = spawnFlake(width, height, flake.kind, false)
        }

        ctx.globalAlpha = flake.alpha
        if (flake.kind === 'frost' && frostSprite) {
          ctx.save()
          ctx.translate(flake.x, flake.y)
          ctx.rotate(flake.rotation)
          ctx.drawImage(frostSprite, -flake.size / 2, -flake.size / 2, flake.size, flake.size)
          ctx.restore()
        } else if (dotSprite) {
          ctx.drawImage(
            dotSprite,
            flake.x - flake.size / 2,
            flake.y - flake.size / 2,
            flake.size,
            flake.size,
          )
        }
      }
      ctx.globalAlpha = 1
    }

    if (reducedMotion) {
      drawFrame(0)
      return () => {
        cancelled = true
      }
    }

    let rafId = 0
    let lastTime = performance.now()

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05)
      lastTime = now
      drawFrame(dt)
      rafId = window.requestAnimationFrame(tick)
    }

    const onVisibilityChange = () => {
      if (document.hidden) {
        window.cancelAnimationFrame(rafId)
      } else {
        lastTime = performance.now()
        rafId = window.requestAnimationFrame(tick)
      }
    }

    window.addEventListener('resize', resize, { passive: true })
    document.addEventListener('visibilitychange', onVisibilityChange)
    rafId = window.requestAnimationFrame(tick)

    return () => {
      cancelled = true
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [snowfallEnabled])

  if (!snowfallEnabled) return null

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0"
    />
  )
}
