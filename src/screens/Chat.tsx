import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Composer, { MAX_FILE } from '../components/Composer'
import Icon from '../components/Icon'
import Markdown from '../components/Markdown'
import { Logo } from '../components/ui'
import { useNav } from '../lib/nav'
import { activeApiOf, activeConversationOf, useStore } from '../lib/store'
import { useChat } from '../lib/useChat'
import { useT } from '../i18n'
import { copyText } from '../lib/utils'
import { speakText, stopAllSpeech, speechTag } from '../lib/speech'
import type { Attachment, ChatMessage } from '../lib/types'

/** Chat transcript + composer. Works on the active conversation. */
export default function Chat() {
  const { state } = useStore()
  const t = useT()
  const nav = useNav()
  const chat = useChat()
  const conv = activeConversationOf(state)
  const api = activeApiOf(state)
  const scrollRef = useRef<HTMLDivElement>(null)
  const [nearBottom, setNearBottom] = useState(true)
  const [editing, setEditing] = useState<ChatMessage | null>(null)
  const [prefill, setPrefill] = useState<string | undefined>(undefined)
  const [speakingId, setSpeakingId] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const msgs = conv?.messages ?? []
  const last = msgs[msgs.length - 1]
  const streaming = chat.generating && last?.role === 'assistant' && !last.error

  // keep the view pinned to the bottom while the user is already there
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (el && nearBottom) el.scrollTop = el.scrollHeight
  }, [msgs.length, last?.text, nearBottom])

  const onScroll = () => {
    const el = scrollRef.current
    if (!el) return
    setNearBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 120)
  }

  const scrollDown = () => {
    const el = scrollRef.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
    setNearBottom(true)
  }

  // read-aloud for a single answer
  const toggleSpeak = (m: ChatMessage) => {
    if (speakingId === m.id) {
      stopAllSpeech()
      setSpeakingId(null)
      return
    }
    stopAllSpeech()
    const lang = state.settings.voiceLang === 'app' ? state.settings.lang : state.settings.voiceLang
    setSpeakingId(m.id)
    speakText(m.text.replace(/```[\s\S]*?```/g, ' '), {
      tag: speechTag(lang),
      rate: state.settings.voiceSpeed,
      volume: state.settings.voiceVolume,
      onIdle: () => setSpeakingId((id) => (id === m.id ? null : id)),
    })
  }

  useEffect(() => () => stopAllSpeech(), [])

  const copy = async (m: ChatMessage) => {
    const ok = await copyText(m.text)
    if (ok) {
      setCopiedId(m.id)
      setTimeout(() => setCopiedId((id) => (id === m.id ? null : id)), 1400)
    }
  }

  const onSend = (text: string, atts: Attachment[]) => {
    if (editing) {
      const r = chat.editAndResend(editing.id, text, undefined)
      setEditing(null)
      if (r === 'noApi') nav.go('api')
      return
    }
    const r = chat.send(text, atts)
    if (r === 'noApi') nav.go('api')
  }

  const startEdit = (m: ChatMessage) => {
    setEditing(m)
    setPrefill(m.text)
  }

  const cancelEdit = () => {
    setEditing(null)
    setPrefill('')
  }

  return (
    <div className="screen-body" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
        <div ref={scrollRef} onScroll={onScroll} className="screen-body" style={{ height: '100%' }}>
          {msgs.length === 0 ? (
            <div className="empty-chat anim-rise">
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}>
                <Logo size={52} />
              </div>
              <p className="grad-text font-display" style={{ fontSize: 22, fontStyle: 'italic', margin: 0 }}>{t('greet.sub')}</p>
              {!api && <p style={{ fontSize: 14, marginTop: 14, color: '#fbcfe8' }}>{t('composer.noApi')}</p>}
            </div>
          ) : (
            <div className="msgs">
              {msgs.map((m, i) => {
                const isLast = i === msgs.length - 1
                if (m.role === 'user') {
                  return (
                    <div key={m.id} className="msg user">
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', maxWidth: '100%' }}>
                        {m.attachments?.map((a) => (
                          <span key={a.id} className="attach-chip" style={{ marginBottom: 6 }}>
                            <Icon name="file" size={13} /> {a.name}
                          </span>
                        ))}
                        <div className="msg-bubble-user">{m.text}</div>
                        <div className="msg-actions">
                          <button type="button" className="icon-btn" aria-label={t('chat.edit')} onClick={() => startEdit(m)} disabled={chat.generating}>
                            <Icon name="pencil" size={15} />
                          </button>
                          <button type="button" className="icon-btn" aria-label={t('chat.copy')} onClick={() => copy(m)}>
                            <Icon name={copiedId === m.id ? 'check' : 'copy'} size={15} />
                          </button>
                        </div>
                      </div>
                    </div>
                  )
                }
                const waiting = streaming && isLast && !m.text
                return (
                  <div key={m.id} className="msg">
                    <Logo size={28} className="mini-logo" />
                    <div className="msg-ai">
                      <div className="msg-body" style={{ minWidth: 0 }}>
                        {m.error ? (
                          <div className="msg-error">
                            <Icon name="info" size={18} />
                            <div style={{ minWidth: 0 }}>
                              <div>{m.text.split('\n')[0] || t('chat.failed')}</div>
                              {m.text.includes('\n') && <small>{m.text.split('\n').slice(1).join(' ')}</small>}
                            </div>
                          </div>
                        ) : waiting ? (
                          <div className="typing" aria-label={t('chat.thinking')}><i /><i /><i /></div>
                        ) : (
                          <Markdown text={m.text} copyLabel={t('chat.codeCopy')} copiedLabel={t('chat.codeCopied')} />
                        )}
                        {!waiting && (
                          <div className="msg-actions">
                            {!m.error && m.text && (
                              <>
                                <button type="button" className="icon-btn" aria-label={t('chat.copy')} onClick={() => copy(m)}>
                                  <Icon name={copiedId === m.id ? 'check' : 'copy'} size={15} />
                                </button>
                                <button
                                  type="button"
                                  className={`icon-btn ${speakingId === m.id ? 'on' : ''}`}
                                  aria-label={speakingId === m.id ? t('chat.stopSpeak') : t('chat.speak')}
                                  onClick={() => toggleSpeak(m)}
                                >
                                  <Icon name={speakingId === m.id ? 'stop' : 'speaker'} size={15} />
                                </button>
                              </>
                            )}
                            {!chat.generating && (
                              <button type="button" className="icon-btn" aria-label={t('chat.regen')} onClick={() => chat.regenerate(m.id)}>
                                <Icon name="refresh" size={15} />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
        {!nearBottom && (
          <button type="button" className="scroll-down" onClick={scrollDown} aria-label={t('chat.scrollDown')}>
            <Icon name="arrowDown" size={18} />
          </button>
        )}
      </div>

      {editing && (
        <div className="notice notice-inline" style={{ margin: '0 14px 6px', padding: '8px 12px' }}>
          <Icon name="pencil" size={16} />
          <span style={{ fontSize: 13.5 }}>{t('chat.editTitle')}</span>
          <button type="button" className="icon-btn sm" style={{ marginInlineStart: 'auto' }} onClick={cancelEdit} aria-label={t('common.cancel')}>
            <Icon name="x" size={16} />
          </button>
        </div>
      )}

      <Composer
        placeholder={editing ? t('composer.placeholderReply') : t('composer.placeholder')}
        generating={chat.generating}
        disabled={!api}
        attachLabel={t('composer.attach')}
        sendLabel={editing ? t('chat.resend') : t('composer.send')}
        stopLabel={t('composer.stop')}
        micLabel={t('composer.dictate')}
        voiceLabel={t('composer.voice')}
        tooBig={(n) => t('composer.fileBig', { name: n, max: MAX_FILE })}
        prefill={prefill}
        focusKey={editing ? editing.createdAt : 0}
        onSend={onSend}
        onStop={chat.stop}
        onVoice={() => nav.go('voice')}
        onNoApi={() => nav.go('api')}
      />
    </div>
  )
}
