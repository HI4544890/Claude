import React, { createContext, useContext, useEffect, useMemo, useReducer } from 'react'
import type { ApiConfig, AppSettings, ChatMessage, Conversation, Lang, OrbMode } from './types'
import { LANGS } from './types'

const LS_KEY = 'nexus-state-v2'

export { uid } from './utils'

export function detectLang(): Lang {
  const nav = (typeof navigator !== 'undefined' ? navigator.language : 'en').toLowerCase()
  const hit = LANGS.find((l) => nav.startsWith(l.code))
  return hit?.code ?? 'en'
}

const DEFAULT_SETTINGS: AppSettings = {
  lang: 'en',
  voiceLang: 'app',
  userName: '',
  chatTextSize: 'md',
  voiceSpeed: 1,
  voiceVolume: 0.9,
}

export interface AppState {
  settings: AppSettings
  apis: ApiConfig[]
  selectedApiId: string | null
  conversations: Conversation[]
  activeConversationId: string | null
  /* ---- not persisted ---- */
  generating: boolean
  orbMode: OrbMode
}

type Persisted = Pick<AppState, 'settings' | 'apis' | 'selectedApiId' | 'conversations' | 'activeConversationId'>

function freshState(): AppState {
  return {
    settings: { ...DEFAULT_SETTINGS, lang: detectLang() },
    apis: [],
    selectedApiId: null,
    conversations: [],
    activeConversationId: null,
    generating: false,
    orbMode: 'idle',
  }
}

/** Defensive load: anything malformed falls back to defaults instead of crashing the app. */
function loadInitial(): AppState {
  const base = freshState()
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (!raw) return base
    const p = JSON.parse(raw) as Partial<Persisted>
    const settings = { ...base.settings, ...(p.settings ?? {}) }
    if (!LANGS.some((l) => l.code === settings.lang)) settings.lang = base.settings.lang
    if (settings.voiceLang !== 'app' && !LANGS.some((l) => l.code === settings.voiceLang)) settings.voiceLang = 'app'
    const apis = Array.isArray(p.apis)
      ? p.apis
          .filter((a) => a && typeof a.id === 'string')
          .map((a) => ({
            id: a.id,
            name: String(a.name ?? ''),
            model: String(a.model ?? ''),
            apiKey: String(a.apiKey ?? ''),
            baseUrl: String(a.baseUrl ?? ''),
            endpoint: String(a.endpoint ?? ''),
            enabled: !!a.enabled,
          }))
      : []
    const conversations = Array.isArray(p.conversations)
      ? p.conversations.filter((c) => c && typeof c.id === 'string' && Array.isArray(c.messages))
      : []
    return {
      ...base,
      settings,
      apis,
      selectedApiId: typeof p.selectedApiId === 'string' ? p.selectedApiId : null,
      conversations,
      activeConversationId:
        typeof p.activeConversationId === 'string' && conversations.some((c) => c.id === p.activeConversationId)
          ? p.activeConversationId
          : null,
    }
  } catch {
    return base
  }
}

export type Action =
  | { type: 'setOrb'; orbMode: OrbMode }
  | { type: 'setGenerating'; value: boolean }
  | { type: 'updateSettings'; patch: Partial<AppSettings> }
  | { type: 'upsertApi'; api: ApiConfig }
  | { type: 'deleteApi'; id: string }
  | { type: 'toggleApi'; id: string }
  | { type: 'selectApi'; id: string }
  | { type: 'newConversation'; conv: Conversation }
  | { type: 'setActiveConversation'; id: string | null }
  | { type: 'renameConversation'; id: string; title: string }
  | { type: 'deleteConversation'; id: string }
  | { type: 'clearConversations' }
  | { type: 'appendMessage'; convId: string; message: ChatMessage }
  | { type: 'patchMessage'; convId: string; messageId: string; patch: Partial<ChatMessage> }
  | { type: 'deleteMessage'; convId: string; messageId: string }
  | { type: 'truncateFrom'; convId: string; messageId: string }
  | { type: 'wipe' }

function mapConv(state: AppState, id: string, fn: (c: Conversation) => Conversation): AppState {
  return { ...state, conversations: state.conversations.map((c) => (c.id === id ? fn(c) : c)) }
}

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'setOrb':
      return state.orbMode === action.orbMode ? state : { ...state, orbMode: action.orbMode }
    case 'setGenerating':
      return state.generating === action.value ? state : { ...state, generating: action.value }
    case 'updateSettings':
      return { ...state, settings: { ...state.settings, ...action.patch } }
    case 'upsertApi': {
      const exists = state.apis.some((a) => a.id === action.api.id)
      const apis = exists ? state.apis.map((a) => (a.id === action.api.id ? action.api : a)) : [...state.apis, action.api]
      const anyEnabled = apis.some((a) => a.enabled)
      const selectedOk = apis.some((a) => a.id === state.selectedApiId && a.enabled)
      return {
        ...state,
        apis,
        selectedApiId: selectedOk ? state.selectedApiId : anyEnabled ? (apis.find((a) => a.enabled)?.id ?? null) : state.selectedApiId,
      }
    }
    case 'deleteApi': {
      const apis = state.apis.filter((a) => a.id !== action.id)
      return { ...state, apis, selectedApiId: state.selectedApiId === action.id ? null : state.selectedApiId }
    }
    case 'toggleApi': {
      const apis = state.apis.map((a) => (a.id === action.id ? { ...a, enabled: !a.enabled } : a))
      const target = apis.find((a) => a.id === action.id)
      let selectedApiId = state.selectedApiId
      if (target?.enabled && !apis.some((a) => a.id === selectedApiId && a.enabled)) selectedApiId = target.id
      return { ...state, apis, selectedApiId }
    }
    case 'selectApi':
      return { ...state, selectedApiId: action.id }
    case 'newConversation':
      return { ...state, conversations: [action.conv, ...state.conversations], activeConversationId: action.conv.id }
    case 'setActiveConversation':
      return { ...state, activeConversationId: action.id }
    case 'renameConversation':
      return mapConv(state, action.id, (c) => ({ ...c, title: action.title, updatedAt: Date.now() }))
    case 'deleteConversation':
      return {
        ...state,
        conversations: state.conversations.filter((c) => c.id !== action.id),
        activeConversationId: state.activeConversationId === action.id ? null : state.activeConversationId,
      }
    case 'clearConversations':
      return { ...state, conversations: [], activeConversationId: null }
    case 'appendMessage':
      return mapConv(state, action.convId, (c) => ({ ...c, messages: [...c.messages, action.message], updatedAt: Date.now() }))
    case 'patchMessage':
      return mapConv(state, action.convId, (c) => ({
        ...c,
        messages: c.messages.map((m) => (m.id === action.messageId ? { ...m, ...action.patch } : m)),
        updatedAt: Date.now(),
      }))
    case 'deleteMessage':
      return mapConv(state, action.convId, (c) => ({ ...c, messages: c.messages.filter((m) => m.id !== action.messageId) }))
    case 'truncateFrom':
      return mapConv(state, action.convId, (c) => {
        const i = c.messages.findIndex((m) => m.id === action.messageId)
        return i < 0 ? c : { ...c, messages: c.messages.slice(0, i) }
      })
    case 'wipe':
      return { ...freshState(), settings: { ...freshState().settings, lang: state.settings.lang } }
    default:
      return state
  }
}

const StoreContext = createContext<{ state: AppState; dispatch: React.Dispatch<Action> }>({
  state: freshState(),
  dispatch: () => {},
})

function persist(state: AppState) {
  const data: Persisted = {
    settings: state.settings,
    apis: state.apis,
    selectedApiId: state.selectedApiId,
    conversations: state.conversations,
    activeConversationId: state.activeConversationId,
  }
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(data))
  } catch {
    /* storage full or blocked — the app keeps working in memory */
  }
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, loadInitial)

  // debounced save while typing/streaming …
  useEffect(() => {
    const t = setTimeout(() => persist(state), 300)
    return () => clearTimeout(t)
  }, [state.settings, state.apis, state.selectedApiId, state.conversations, state.activeConversationId])

  // … and an immediate save when the app goes to the background (Android may kill it there)
  useEffect(() => {
    const flush = () => persist(state)
    const onVis = () => document.visibilityState === 'hidden' && flush()
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('pagehide', flush)
    }
  }, [state])

  const value = useMemo(() => ({ state, dispatch }), [state])
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export const useStore = () => useContext(StoreContext)

/** The API that chat requests will use: the selected one if it is on, otherwise the first one that is on. */
export function activeApiOf(state: AppState): ApiConfig | null {
  const on = state.apis.filter((a) => a.enabled)
  return on.find((a) => a.id === state.selectedApiId) ?? on[0] ?? null
}

export const apiLabel = (a: ApiConfig) => a.name.trim() || a.model.trim() || 'API'

export const activeConversationOf = (state: AppState) =>
  state.conversations.find((c) => c.id === state.activeConversationId) ?? null
