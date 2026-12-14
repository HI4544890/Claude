import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import Icon from './Icon'
import type { Attachment } from '../lib/types'
import { uid } from '../lib/utils'

export const MAX_FILE = 500 * 1024

interface Props {
  placeholder: string
  generating: boolean
  disabled?: boolean
  attachLabel: string
  sendLabel: string
  stopLabel: string
  micLabel: string
  voiceLabel: string
  tooBig: (name: string) => string
  onSend: (text: string, atts: Attachment[]) => void
  onStop: () => void
  onVoice: () => void
  /** shown when there is no active API; the composer does not send */
  onNoApi?: () => void
  dictate?: (onText: (t: string) => void) => (() => void) | void
  /** bump to focus the input (e.g. after editing a message) */
  focusKey?: number
  prefill?: string
}

export default function Composer(p: Props) {
  const [text, setText] = useState('')
  const [atts, setAtts] = useState<Attachment[]>([])
  const [listening, setListening] = useState(false)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const stopDictRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (p.prefill !== undefined) setText(p.prefill)
  }, [p.prefill])

  useEffect(() => {
    if (p.focusKey) taRef.current?.focus()
  }, [p.focusKey])

  // auto-grow the textarea
  useEffect(() => {
    const ta = taRef.current
    if (!ta) return
    ta.style.height = 'auto'
    ta.style.height = Math.min(ta.scrollHeight, 150) + 'px'
  }, [text])

  useEffect(() => () => stopDictRef.current?.(), [])

  const canSend = (text.trim().length > 0 || atts.length > 0) && !p.generating

  const submit = () => {
    if (p.generating) return
    if (!text.trim() && atts.length === 0) return
    const t = text.trim()
    if (p.disabled) {
      p.onNoApi?.()
      return
    }
    p.onSend(t, atts)
    setText('')
    setAtts([])
    stopDictRef.current?.()
    setListening(false)
  }

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !(e.nativeEvent as { isComposing?: boolean }).isComposing) {
      e.preventDefault()
      submit()
    }
  }

  const onFiles = async (files: FileList | null) => {
    if (!files) return
    const next: Attachment[] = []
    for (const f of Array.from(files)) {
      if (f.size > MAX_FILE) {
        window.alert(p.tooBig(f.name))
        continue
      }
      const content = await f.text().catch(() => '')
      next.push({ id: uid(), name: f.name, size: f.size, content })
    }
    setAtts((a) => [...a, ...next])
    if (fileRef.current) fileRef.current.value = ''
  }

  const toggleDictate = () => {
    if (!p.dictate) return
    if (listening) {
      stopDictRef.current?.()
      setListening(false)
      return
    }
    setListening(true)
    const base = text
    const stop = p.dictate((t) => {
      setText(base ? base + ' ' + t : t)
    })
    stopDictRef.current = typeof stop === 'function' ? stop : null
    if (!stop) setListening(false)
  }

  return (
    <div className="composer-wrap">
      {atts.length > 0 && (
        <div className="attach-chips">
          {atts.map((a) => (
            <span key={a.id} className="attach-chip">
              <Icon name="file" size={14} />
              <span style={{ maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</span>
              <button type="button" className="icon-btn sm" style={{ width: 22, height: 22 }} aria-label={`Remove ${a.name}`} onClick={() => setAtts((x) => x.filter((y) => y.id !== a.id))}>
                <Icon name="x" size={13} />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="composer">
        <input ref={fileRef} type="file" multiple hidden accept=".txt,.md,.csv,.json,.js,.ts,.tsx,.py,.html,.css,.xml,.log" onChange={(e) => onFiles(e.target.files)} />
        <button type="button" className="icon-btn sm" aria-label={p.attachLabel} onClick={() => fileRef.current?.click()} style={{ marginBottom: 2 }}>
          <Icon name="paperclip" size={19} />
        </button>
        <textarea
          ref={taRef}
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
          placeholder={p.placeholder}
          aria-label={p.placeholder}
          enterKeyHint="send"
        />
        {p.dictate && (
          <button type="button" className={`icon-btn sm ${listening ? 'on' : ''}`} aria-label={p.micLabel} onClick={toggleDictate} style={{ marginBottom: 2 }}>
            <Icon name="mic" size={19} />
          </button>
        )}
        {p.generating ? (
          <button type="button" className="send-btn" aria-label={p.stopLabel} onClick={p.onStop}>
            <Icon name="stop" size={16} />
          </button>
        ) : canSend ? (
          <button type="button" className="send-btn" aria-label={p.sendLabel} onClick={submit}>
            <Icon name="send" size={19} />
          </button>
        ) : (
          <button type="button" className="send-btn off" aria-label={p.voiceLabel} onClick={p.onVoice}>
            <Icon name="waves" size={19} />
          </button>
        )}
      </div>
    </div>
  )
}
