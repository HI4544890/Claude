import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import Icon from '../components/Icon'
import { Confirm, usePresence } from '../components/ui'
import { useNav } from '../lib/nav'
import { useStore } from '../lib/store'
import { useT, type TFn } from '../i18n'
import { groupLabel, downloadText, safeFileName } from '../lib/utils'
import { shareOrDownload } from '../lib/native'
import { useBack } from '../lib/backstack'
import { contentFor } from '../lib/useChat'
import type { Conversation } from '../lib/types'

const ORDER = ['today', 'yesterday', 'week', 'older'] as const

/** Slide-in chat list (left, or right in RTL). Search, rename, export, delete. */
export default function History({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, dispatch } = useStore()
  const t = useT()
  const nav = useNav()
  const { mounted, leaving } = usePresence(open, 260)
  const [q, setQ] = useState('')
  const [menu, setMenu] = useState<{ conv: Conversation; x: number; y: number } | null>(null)
  const [renaming, setRenaming] = useState<Conversation | null>(null)
  const [deleting, setDeleting] = useState<Conversation | null>(null)
  useBack(open, onClose)

  const list = useMemo(() => {
    const term = q.trim().toLowerCase()
    return [...state.conversations]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .filter((c) => !term || c.title.toLowerCase().includes(term) || c.messages.some((m) => m.text.toLowerCase().includes(term)))
  }, [state.conversations, q])

  const groups = useMemo(() => {
    const g: Record<string, Conversation[]> = { today: [], yesterday: [], week: [], older: [] }
    list.forEach((c) => g[groupLabel(c.updatedAt)].push(c))
    return g
  }, [list])

  if (!mounted) return null

  const labels: Record<(typeof ORDER)[number], string> = {
    today: t('hist.today'),
    yesterday: t('hist.yesterday'),
    week: t('hist.week'),
    older: t('hist.older'),
  }

  const pick = (c: Conversation) => {
    dispatch({ type: 'setActiveConversation', id: c.id })
    nav.reset('chat')
    onClose()
  }

  const exportConv = async (c: Conversation) => {
    const md =
      `# ${c.title || t('hist.untitled')}\n\n` +
      c.messages.map((m) => `**${m.role === 'user' ? 'You' : 'NEXUS'}:**\n\n${contentFor(m)}`).join('\n\n---\n\n')
    await shareOrDownload(`${safeFileName(c.title)}.md`, md, 'text/markdown', downloadText)
  }

  return createPortal(
    <>
      <div className={`scrim ${leaving ? 'leaving' : ''}`} onClick={onClose} />
      <aside className={`drawer glass-strong ${leaving ? 'leaving' : ''}`} role="dialog" aria-modal="true" aria-label={t('hist.title')}>
        <div className="topbar-group" style={{ justifyContent: 'space-between', padding: '4px 4px 8px' }}>
          <span className="topbar-title" style={{ fontSize: 20 }}>{t('hist.title')}</span>
          <button type="button" className="icon-btn sm" onClick={onClose} aria-label={t('common.close')}>
            <Icon name="x" size={18} />
          </button>
        </div>

        <label className="search">
          <Icon name="search" size={17} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('hist.search')} aria-label={t('hist.search')} />
        </label>

        <div className="conv-list">
          {state.conversations.length === 0 && (
            <div style={{ textAlign: 'center', padding: '40px 14px', color: 'var(--fg-dim)' }}>
              <Icon name="message" size={34} />
              <p style={{ margin: '12px 0 4px', color: 'var(--fg)', fontWeight: 500 }}>{t('hist.empty')}</p>
              <small style={{ color: 'var(--fg-faint)' }}>{t('hist.emptyHint')}</small>
            </div>
          )}
          {state.conversations.length > 0 && list.length === 0 && (
            <p style={{ textAlign: 'center', color: 'var(--fg-faint)', padding: '24px 0' }}>{t('hist.none')}</p>
          )}
          {ORDER.map((k) =>
            groups[k].length ? (
              <div key={k}>
                <div className="group-label">{labels[k]}</div>
                {groups[k].map((c) => (
                  <div key={c.id} className={`conv-item ${c.id === state.activeConversationId ? 'active' : ''}`}>
                    <button type="button" className="title" onClick={() => pick(c)}>
                      {c.title || t('hist.untitled')}
                    </button>
                    <button
                      type="button"
                      className="icon-btn sm"
                      aria-label={t('hist.rename')}
                      onClick={(e) => {
                        const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
                        setMenu({ conv: c, x: r.left, y: r.bottom + 4 })
                      }}
                    >
                      <Icon name="chevDown" size={16} style={{ transform: 'rotate(-90deg)' }} />
                    </button>
                  </div>
                ))}
              </div>
            ) : null,
          )}
        </div>
      </aside>

      {menu && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 58 }} onClick={() => setMenu(null)} />
          <div className="menu" role="menu" style={{ left: Math.min(menu.x, window.innerWidth - 200), top: Math.min(menu.y, window.innerHeight - 170) }}>
            <button type="button" role="menuitem" onClick={() => { setRenaming(menu.conv); setMenu(null) }}>
              <Icon name="pencil" size={16} /> {t('hist.rename')}
            </button>
            <button type="button" role="menuitem" onClick={() => { exportConv(menu.conv); setMenu(null) }}>
              <Icon name="download" size={16} /> {t('hist.export')}
            </button>
            <button type="button" role="menuitem" className="danger" onClick={() => { setDeleting(menu.conv); setMenu(null) }}>
              <Icon name="trash" size={16} /> {t('hist.delete')}
            </button>
          </div>
        </>
      )}

      {renaming && (
        <RenameDialog
          key={renaming.id}
          initial={renaming.title}
          t={t}
          onClose={() => setRenaming(null)}
          onSave={(title) => dispatch({ type: 'renameConversation', id: renaming.id, title: title.trim() || renaming.title })}
        />
      )}

      <Confirm
        open={!!deleting}
        title={t('hist.deleteTitle')}
        body={t('hist.deleteBody')}
        confirmLabel={t('hist.delete')}
        cancelLabel={t('common.cancel')}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (!deleting) return
          dispatch({ type: 'deleteConversation', id: deleting.id })
        }}
      />
    </>,
    document.body,
  )
}

function RenameDialog({ initial, t, onClose, onSave }: { initial: string; t: TFn; onClose: () => void; onSave: (v: string) => void }) {
  const [v, setV] = useState(initial)
  useBack(true, onClose)
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="modal glass-strong" role="dialog" aria-modal="true" aria-label={t('hist.renameTitle')}>
        <h3>{t('hist.renameTitle')}</h3>
        <input className="input" style={{ marginTop: 10 }} value={v} autoFocus maxLength={80} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (onSave(v), onClose())} />
        <div className="actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>{t('common.cancel')}</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => { onSave(v); onClose() }}>{t('common.save')}</button>
        </div>
      </div>
    </>
  )
}
