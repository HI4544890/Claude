import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import Icon from './Icon'
import { useBack } from '../lib/backstack'

/** Keeps a panel mounted for its exit animation. */
export function usePresence(open: boolean, ms = 260) {
  const [mounted, setMounted] = useState(open)
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    if (open) {
      setMounted(true)
      setLeaving(false)
      return
    }
    if (!mounted) return
    setLeaving(true)
    const t = setTimeout(() => {
      setMounted(false)
      setLeaving(false)
    }, ms)
    return () => clearTimeout(t)
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  return { mounted, leaving }
}

/** The NEXUS mark: a glowing orb with an orbital ring and a spark. */
export function Logo({ size = 34, className }: { size?: number; className?: string }) {
  const id = useRef(`lg${Math.random().toString(36).slice(2, 7)}`).current
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ec4899" />
          <stop offset="0.5" stopColor="#d946ef" />
          <stop offset="1" stopColor="#8b5cf6" />
        </linearGradient>
        <radialGradient id={`${id}-c`} cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#fae8ff" />
          <stop offset="0.35" stopColor="#f0abfc" />
          <stop offset="0.8" stopColor="#7e22ce" />
          <stop offset="1" stopColor="#3b0764" />
        </radialGradient>
        <filter id={`${id}-f`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2.2" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="18" fill={`url(#${id}-g)`} />
      <rect x="2.75" y="2.75" width="58.5" height="58.5" rx="17.3" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="1.2" />
      <ellipse cx="32" cy="32" rx="22" ry="8.5" fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth="1.8" transform="rotate(-22 32 32)" />
      <circle cx="32" cy="32" r="13" fill={`url(#${id}-c)`} filter={`url(#${id}-f)`} />
      <circle cx="28" cy="27" r="3.4" fill="rgba(255,255,255,0.8)" />
      <circle cx="51.5" cy="22.5" r="2.6" fill="#fdf4ff" filter={`url(#${id}-f)`} />
    </svg>
  )
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className="switch"
      onClick={(e) => {
        e.stopPropagation()
        onChange(!checked)
      }}
    />
  )
}

/** Bottom sheet (phone) — slides up, closes on scrim tap or system back. */
export function Sheet({
  open,
  onClose,
  title,
  children,
  full = false,
  footer,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  full?: boolean
  footer?: ReactNode
}) {
  const { mounted, leaving } = usePresence(open, 300)
  useBack(open, onClose)
  if (!mounted) return null
  return createPortal(
    <>
      <div className={`scrim ${leaving ? 'leaving' : ''}`} onClick={onClose} />
      <div
        className={`sheet glass-strong ${leaving ? 'leaving' : ''}`}
        style={full ? { top: 'calc(var(--safe-top) + 8px)', maxHeight: 'none', borderRadius: '28px 28px 0 0' } : undefined}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="sheet-grab" />
        <div className="sheet-head">
          <button type="button" className="icon-btn sm" onClick={onClose} aria-label="Close">
            <Icon name="x" size={18} />
          </button>
          <h3>{title}</h3>
          <span style={{ width: 34 }} />
        </div>
        <div className="sheet-body" style={full ? { flex: 1 } : undefined}>
          {children}
        </div>
        {footer}
      </div>
    </>,
    document.body,
  )
}

export function Confirm({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel,
  danger = true,
  onConfirm,
  onClose,
}: {
  open: boolean
  title: string
  body: string
  confirmLabel: string
  cancelLabel: string
  danger?: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  const { mounted, leaving } = usePresence(open, 220)
  useBack(open, onClose)
  if (!mounted) return null
  return createPortal(
    <>
      <div className={`scrim ${leaving ? 'leaving' : ''}`} onClick={onClose} />
      <div className={`modal glass-strong ${leaving ? 'leaving' : ''}`} role="alertdialog" aria-modal="true" aria-label={title}>
        <h3>{title}</h3>
        <p>{body}</p>
        <div className="actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${danger ? 'btn-danger' : 'btn-primary'}`}
            onClick={() => {
              onConfirm()
              onClose()
            }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </>,
    document.body,
  )
}
