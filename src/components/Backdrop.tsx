import { useEffect, useRef } from 'react'

/**
 * Ambient nebula — same look as the web version: violet/magenta fog blobs and
 * a drifting starfield. Drawn with a 2D canvas (no 3D library needed).
 */
export default function Backdrop() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let w = 0
    let h = 0
    let dpr = 1
    let raf = 0
    let t0 = performance.now()

    const COUNT = 220
    const stars = Array.from({ length: COUNT }, () => ({
      x: Math.random(),
      y: Math.random(),
      z: 0.3 + Math.random() * 0.7,
      p: Math.random() * Math.PI * 2,
    }))

    const blobs = [
      { x: 0.12, y: 0.2, r: 0.55, o: 0.5 },
      { x: 0.9, y: 0.78, r: 0.62, o: 0.42 },
      { x: 0.55, y: 0.05, r: 0.42, o: 0.36 },
      { x: 0.15, y: 0.85, r: 0.48, o: 0.4 },
    ]

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      w = canvas.clientWidth
      h = canvas.clientHeight
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    const draw = (t: number) => {
      ctx.clearRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'lighter'
      const size = Math.max(w, h)
      blobs.forEach((b, i) => {
        const dx = reduced ? 0 : Math.sin(t * 0.11 + i * 1.7) * 14
        const dy = reduced ? 0 : Math.cos(t * 0.09 + i * 2.1) * 12
        const cx = b.x * w + dx
        const cy = b.y * h + dy
        const r = b.r * size
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
        g.addColorStop(0, `rgba(168,85,247,${b.o})`)
        g.addColorStop(0.5, 'rgba(126,34,206,0.18)')
        g.addColorStop(1, 'rgba(126,34,206,0)')
        ctx.fillStyle = g
        ctx.fillRect(cx - r, cy - r, r * 2, r * 2)
      })
      const pulse = 0.7 + Math.sin(t * 0.8) * 0.15
      for (const s of stars) {
        const drift = reduced ? 0 : t * 0.006 * s.z
        const x = ((s.x + drift) % 1) * w
        const y = (s.y + Math.sin(t * 0.07 + s.p) * 0.01) * h
        const r = (0.6 + s.z * 1.4) * (0.7 + 0.3 * Math.sin(t * 1.3 + s.p))
        ctx.globalAlpha = Math.min(1, pulse * s.z)
        ctx.fillStyle = 'rgba(240,171,252,1)'
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
    }

    const loop = (now: number) => {
      draw((now - t0) / 1000)
      raf = requestAnimationFrame(loop)
    }

    resize()
    if (reduced) draw(0)
    else raf = requestAnimationFrame(loop)
    const ro = new ResizeObserver(() => {
      resize()
      if (reduced) draw(0)
    })
    ro.observe(canvas)
    const onVis = () => {
      if (document.visibilityState === 'hidden') cancelAnimationFrame(raf)
      else if (!reduced) {
        t0 = performance.now() - 0
        raf = requestAnimationFrame(loop)
      }
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [])

  return (
    <div className="backdrop" aria-hidden="true">
      <canvas ref={ref} />
    </div>
  )
}
