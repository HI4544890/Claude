import { useCallback, useRef } from 'react'
import { activeApiOf, apiLabel, useStore } from './store'
import { describeError, streamChat, type ChatTurn } from './api'
import { uid } from './utils'
import { useT } from '../i18n'
import type { Attachment, ChatMessage, Conversation } from './types'

/* One in-flight reply for the whole app (survives navigation between screens). */
let currentAbort: AbortController | null = null
let currentFrame: number | null = null

export type SendResult = 'noApi' | 'busy' | 'sent'

export interface ChatHooks {
  onDelta?: (delta: string) => void
  /** ok=false when stopped or failed */
  onDone?: (full: string, ok: boolean) => void
}

/** The text sent to the model: the typed message plus the content of any attached text files. */
export function contentFor(m: Pick<ChatMessage, 'text' | 'attachments'>): string {
  const files = (m.attachments ?? [])
    .filter((a) => a.content)
    .map((a) => `\n\n[Attached file: ${a.name}]\n\`\`\`\n${a.content}\n\`\`\``)
    .join('')
  return m.text + files
}

/**
 * Chat engine. Nothing is sent or answered unless an API is active:
 * with no API the call returns 'noApi' and the chat stays silent.
 */
export function useChat() {
  const { state, dispatch } = useStore()
  const t = useT()
  const stateRef = useRef(state)
  stateRef.current = state

  const runAssistant = useCallback(
    async (convId: string, history: ChatMessage[], hooks?: ChatHooks) => {
      const api = activeApiOf(stateRef.current)
      if (!api) return
      const asst: ChatMessage = { id: uid(), role: 'assistant', text: '', createdAt: Date.now(), model: apiLabel(api) }
      dispatch({ type: 'appendMessage', convId, message: asst })
      dispatch({ type: 'setGenerating', value: true })
      dispatch({ type: 'setOrb', orbMode: 'thinking' })

      const ctl = new AbortController()
      currentAbort = ctl
      let full = ''
      let scheduled = false
      const flush = () => {
        scheduled = false
        dispatch({ type: 'patchMessage', convId, messageId: asst.id, patch: { text: full } })
      }
      const turns: ChatTurn[] = history
        .filter((m) => !m.error && (m.text || m.attachments?.length))
        .map((m) => ({ role: m.role, content: contentFor(m) }))

      let ok = false
      let failed = false
      try {
        await streamChat(api, turns, {
          signal: ctl.signal,
          onDelta: (d) => {
            full += d
            hooks?.onDelta?.(d)
            if (!scheduled) {
              scheduled = true
              currentFrame = requestAnimationFrame(flush)
            }
          },
        })
        ok = true
      } catch (e) {
        const aborted = (e as { name?: string })?.name === 'AbortError'
        if (aborted) {
          if (!full) dispatch({ type: 'deleteMessage', convId, messageId: asst.id })
        } else {
          const { title, detail } = describeError(e, t)
          failed = true
          dispatch({
            type: 'patchMessage',
            convId,
            messageId: asst.id,
            patch: { error: true, text: detail ? `${title}\n${detail}` : title },
          })
        }
      } finally {
        if (currentFrame) cancelAnimationFrame(currentFrame)
        // keep whatever streamed in (also after Stop); never overwrite an error message
        if (!failed && full) dispatch({ type: 'patchMessage', convId, messageId: asst.id, patch: { text: full } })
        currentAbort = null
        dispatch({ type: 'setGenerating', value: false })
        dispatch({ type: 'setOrb', orbMode: 'idle' })
        hooks?.onDone?.(full, ok)
      }
    },
    [dispatch, t],
  )

  /** Sends a new user message and streams the answer. */
  const send = useCallback(
    (text: string, atts: Attachment[] = [], hooks?: ChatHooks): SendResult => {
      const s = stateRef.current
      if (!activeApiOf(s)) return 'noApi'
      if (currentAbort) return 'busy'
      let convId = s.activeConversationId
      let conv: Conversation | undefined = s.conversations.find((c) => c.id === convId)
      if (!conv) {
        conv = { id: uid(), title: '', createdAt: Date.now(), updatedAt: Date.now(), messages: [] }
        convId = conv.id
        dispatch({ type: 'newConversation', conv })
      }
      const prev = conv.messages
      const user: ChatMessage = { id: uid(), role: 'user', text, createdAt: Date.now(), attachments: atts.length ? atts : undefined }
      dispatch({ type: 'appendMessage', convId: convId!, message: user })
      if (!conv.title) {
        const title = text.replace(/\s+/g, ' ').trim().slice(0, 48) || atts[0]?.name || ''
        dispatch({ type: 'renameConversation', id: convId!, title })
      }
      void runAssistant(convId!, [...prev, user], hooks)
      return 'sent'
    },
    [dispatch, runAssistant],
  )

  /** Re-runs the answer that came after the user message before `assistantId`. */
  const regenerate = useCallback(
    (assistantId: string, hooks?: ChatHooks): SendResult => {
      const s = stateRef.current
      if (!activeApiOf(s)) return 'noApi'
      if (currentAbort) return 'busy'
      const conv = s.conversations.find((c) => c.id === s.activeConversationId)
      if (!conv) return 'sent'
      const idx = conv.messages.findIndex((m) => m.id === assistantId)
      if (idx < 0) return 'sent'
      const history = conv.messages.slice(0, idx)
      dispatch({ type: 'truncateFrom', convId: conv.id, messageId: assistantId })
      void runAssistant(conv.id, history, hooks)
      return 'sent'
    },
    [dispatch, runAssistant],
  )

  /** Replaces a user message (and everything after it) with new text, then answers again. */
  const editAndResend = useCallback(
    (userId: string, text: string, hooks?: ChatHooks): SendResult => {
      const s = stateRef.current
      if (!activeApiOf(s)) return 'noApi'
      if (currentAbort) return 'busy'
      const conv = s.conversations.find((c) => c.id === s.activeConversationId)
      if (!conv) return 'sent'
      const idx = conv.messages.findIndex((m) => m.id === userId)
      if (idx < 0) return 'sent'
      const original = conv.messages[idx]
      const history = conv.messages.slice(0, idx)
      dispatch({ type: 'truncateFrom', convId: conv.id, messageId: userId })
      const user: ChatMessage = { id: uid(), role: 'user', text, createdAt: Date.now(), attachments: original.attachments }
      dispatch({ type: 'appendMessage', convId: conv.id, message: user })
      void runAssistant(conv.id, [...history, user], hooks)
      return 'sent'
    },
    [dispatch, runAssistant],
  )

  const stop = useCallback(() => currentAbort?.abort(), [])

  return { send, regenerate, editAndResend, stop, generating: state.generating }
}
