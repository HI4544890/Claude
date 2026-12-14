import type { ApiConfig } from './types'
import { httpStream, NetError } from './http'

/**
 * The user only enters: API key, model, and (optionally) base URL + endpoint.
 * There is no provider "type" — the wire format is detected from the final URL:
 *   …/chat/completions          → OpenAI-compatible  (OpenAI, OpenRouter, Groq, DeepSeek, Mistral, Ollama, LM Studio, Gemini-OpenAI …)
 *   …/responses                 → OpenAI Responses
 *   …/messages                  → Anthropic Messages
 *   …:generateContent / …:streamGenerateContent → Google Gemini
 */
export type ApiStyle = 'openai' | 'responses' | 'anthropic' | 'gemini'

export const DEFAULT_BASE_URL = 'https://api.openai.com/v1'
export const DEFAULT_ENDPOINT = '/chat/completions'

export type ApiFailure = 'url' | 'model' | 'network' | 'timeout' | 'http' | 'provider' | 'empty'

export class ApiError extends Error {
  kind: ApiFailure
  status?: number
  detail: string
  constructor(kind: ApiFailure, detail = '', status?: number) {
    super(detail || kind)
    this.kind = kind
    this.detail = detail
    this.status = status
  }
}

export interface ResolvedApi {
  style: ApiStyle
  url: string
  headers: Record<string, string>
}

function normaliseBase(raw: string): string {
  let s = raw.trim()
  if (!s) return DEFAULT_BASE_URL
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s
  return s.replace(/\/+$/, '')
}

/** Turns what the user typed into the exact URL / format / headers that will be used. */
export function resolveApi(api: Pick<ApiConfig, 'baseUrl' | 'endpoint' | 'apiKey' | 'model'>, stream: boolean): ResolvedApi {
  const model = api.model.trim()
  const base = normaliseBase(api.baseUrl)
  let baseUrl: URL
  try {
    baseUrl = new URL(base)
  } catch {
    throw new ApiError('url')
  }
  const host = baseUrl.hostname.toLowerCase()
  const isAnthropic = /(^|\.)anthropic\.com$/.test(host)
  const isGemini = host === 'generativelanguage.googleapis.com'
  const geminiCompat = isGemini && /\/openai/i.test(baseUrl.pathname)
  const isAzure = /\.openai\.azure\.com$/.test(host)

  let endpoint = api.endpoint.trim().replace(/\{model\}/g, encodeURIComponent(model))
  let urlStr: string
  if (/^https?:\/\//i.test(endpoint)) {
    urlStr = endpoint
  } else {
    if (!endpoint) {
      if (isAnthropic) endpoint = /\/v\d+$/.test(baseUrl.pathname) ? '/messages' : '/v1/messages'
      else if (isGemini && !geminiCompat)
        endpoint = `${/\/v\d+(beta)?$/.test(baseUrl.pathname) ? '' : '/v1beta'}/models/${encodeURIComponent(model)}:streamGenerateContent`
      else endpoint = DEFAULT_ENDPOINT
    }
    urlStr = base + (endpoint.startsWith('/') || endpoint.startsWith('?') ? '' : '/') + endpoint
  }

  let url: URL
  try {
    url = new URL(urlStr)
  } catch {
    throw new ApiError('url')
  }

  const path = url.pathname
  let style: ApiStyle
  if (/:(stream)?generatecontent$/i.test(path)) style = 'gemini'
  else if (/\/messages\/?$/i.test(path)) style = 'anthropic'
  else if (/\/responses\/?$/i.test(path)) style = 'responses'
  else style = 'openai'

  if (style === 'gemini') {
    url.pathname = path.replace(/:(stream)?generatecontent$/i, stream ? ':streamGenerateContent' : ':generateContent')
    if (stream) url.searchParams.set('alt', 'sse')
    else url.searchParams.delete('alt')
  }

  const key = api.apiKey.trim()
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (style === 'anthropic') {
    if (key) headers['x-api-key'] = key
    headers['anthropic-version'] = '2023-06-01'
    headers['anthropic-dangerous-direct-browser-access'] = 'true'
  } else if (style === 'gemini') {
    if (key) headers['x-goog-api-key'] = key
  } else if (key) {
    if (isAzure) headers['api-key'] = key
    else headers['Authorization'] = `Bearer ${key}`
  }
  return { style, url: url.toString(), headers }
}

export interface ChatTurn {
  role: 'user' | 'assistant'
  content: string
}

function buildBody(style: ApiStyle, model: string, system: string, turns: ChatTurn[], stream: boolean, maxTokens?: number) {
  switch (style) {
    case 'anthropic':
      return { model, max_tokens: maxTokens ?? 4096, ...(system ? { system } : {}), messages: turns, ...(stream ? { stream: true } : {}) }
    case 'gemini':
      return {
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        contents: turns.map((t) => ({ role: t.role === 'assistant' ? 'model' : 'user', parts: [{ text: t.content }] })),
        ...(maxTokens ? { generationConfig: { maxOutputTokens: maxTokens } } : {}),
      }
    case 'responses':
      return {
        model,
        ...(system ? { instructions: system } : {}),
        input: turns.map((t) => ({ role: t.role, content: t.content })),
        ...(stream ? { stream: true } : {}),
      }
    default:
      return {
        model,
        messages: [...(system ? [{ role: 'system', content: system }] : []), ...turns],
        ...(stream ? { stream: true } : {}),
      }
  }
}

/* ------------------------------------------------------------------ */
/* Response parsing                                                    */
/* ------------------------------------------------------------------ */

type Json = any // eslint-disable-line @typescript-eslint/no-explicit-any

const textOfContent = (c: Json): string => {
  if (typeof c === 'string') return c
  if (Array.isArray(c)) return c.map((p) => (typeof p === 'string' ? p : (p?.text ?? ''))).join('')
  return ''
}

function errorMessageOf(j: Json): string {
  const e = j?.error ?? j
  if (typeof e === 'string') return e
  const m = e?.message ?? e?.detail ?? j?.message ?? j?.detail
  if (typeof m === 'string') return m
  if (Array.isArray(j) && j[0]?.error?.message) return String(j[0].error.message)
  return ''
}

function deltaOf(style: ApiStyle, j: Json): string {
  switch (style) {
    case 'anthropic':
      return j?.type === 'content_block_delta' && j.delta?.type === 'text_delta' ? (j.delta.text ?? '') : ''
    case 'gemini':
      return (j?.candidates?.[0]?.content?.parts ?? []).map((p: Json) => (p?.thought ? '' : (p?.text ?? ''))).join('')
    case 'responses':
      return j?.type === 'response.output_text.delta' ? (j.delta ?? '') : ''
    default: {
      const c = j?.choices?.[0]
      return textOfContent(c?.delta?.content) || (typeof c?.text === 'string' ? c.text : '')
    }
  }
}

function fullTextOf(style: ApiStyle, j: Json): string {
  switch (style) {
    case 'anthropic':
      return textOfContent(j?.content)
    case 'gemini':
      return (j?.candidates?.[0]?.content?.parts ?? []).map((p: Json) => (p?.thought ? '' : (p?.text ?? ''))).join('')
    case 'responses':
      if (typeof j?.output_text === 'string') return j.output_text
      return (j?.output ?? []).flatMap((o: Json) => o?.content ?? []).map((c: Json) => c?.text ?? '').join('')
    default: {
      const c = j?.choices?.[0]
      return textOfContent(c?.message?.content) || (typeof c?.text === 'string' ? c.text : '')
    }
  }
}

/** Splits a streamed body into complete `data:` payloads. */
class SseReader {
  private buf = ''
  push(chunk: string): string[] {
    this.buf += chunk
    const out: string[] = []
    let i: number
    while ((i = this.buf.indexOf('\n')) >= 0) {
      const line = this.buf.slice(0, i).replace(/\r$/, '')
      this.buf = this.buf.slice(i + 1)
      if (line.startsWith('data:')) out.push(line.slice(5).trim())
    }
    return out
  }
  flush(): string[] {
    const rest = this.buf.trim()
    this.buf = ''
    return rest.startsWith('data:') ? [rest.slice(5).trim()] : []
  }
}

export const SYSTEM_PROMPT =
  'You are NEXUS, a warm, capable AI companion. Always reply in the same language the user writes in. ' +
  'Use Markdown when it helps (lists, code blocks). Be concise unless the user asks for depth.'

export interface StreamOptions {
  signal?: AbortSignal
  onDelta?: (delta: string) => void
  system?: string
  maxTokens?: number
}

/** Sends the conversation to the model and streams the answer. Resolves with the full text. */
export async function streamChat(api: ApiConfig, turns: ChatTurn[], opts: StreamOptions = {}): Promise<string> {
  const model = api.model.trim()
  if (!model) throw new ApiError('model')
  const { style, url, headers } = resolveApi(api, true)
  const body = JSON.stringify(buildBody(style, model, opts.system ?? SYSTEM_PROMPT, turns, true, opts.maxTokens))

  let status = 0
  let ok = true
  let raw = ''
  let acc = ''
  const sse = new SseReader()

  const handlePayload = (payload: string) => {
    if (!payload || payload === '[DONE]') return
    let j: Json
    try {
      j = JSON.parse(payload)
    } catch {
      return
    }
    if (j?.type === 'error' || (j?.error && !deltaOf(style, j))) {
      throw new ApiError('provider', errorMessageOf(j), status || undefined)
    }
    const d = deltaOf(style, j)
    if (d) {
      acc += d
      opts.onDelta?.(d)
    }
  }

  await httpStream(
    { url, method: 'POST', headers, body },
    {
      onResponse: (r) => {
        status = r.status
        ok = r.ok
      },
      onChunk: (text) => {
        raw += text
        if (!ok) return
        for (const p of sse.push(text)) handlePayload(p)
      },
    },
    opts.signal,
  )

  if (!ok) {
    let msg = ''
    try {
      msg = errorMessageOf(JSON.parse(raw))
    } catch {
      msg = raw.trim().slice(0, 300)
    }
    throw new ApiError('http', msg, status)
  }
  for (const p of sse.flush()) handlePayload(p)

  // Some servers ignore stream:true and answer with one JSON document.
  if (!acc && raw.trim().startsWith('{')) {
    try {
      const j = JSON.parse(raw)
      if (j?.error) throw new ApiError('provider', errorMessageOf(j), status || undefined)
      const full = fullTextOf(style, j)
      if (full) {
        acc = full
        opts.onDelta?.(full)
      }
    } catch (e) {
      if (e instanceof ApiError) throw e
    }
  }
  if (!acc.trim()) throw new ApiError('empty', '', status || undefined)
  return acc
}

export interface TestResult {
  ok: boolean
  ms: number
  style?: ApiStyle
  url?: string
  sample?: string
  error?: ApiError | NetError
}

/** REAL connection test: sends an actual (tiny) chat request through the same pipeline chat uses. */
export async function testApi(api: ApiConfig, signal?: AbortSignal): Promise<TestResult> {
  const t0 = performance.now()
  let resolved: ResolvedApi | undefined
  try {
    if (!api.model.trim()) throw new ApiError('model')
    resolved = resolveApi(api, true)
    const text = await streamChat(
      api,
      [{ role: 'user', content: 'Reply with just the word OK.' }],
      { signal, maxTokens: 64, system: 'You are a connection test. Answer with one short word.' },
    )
    return { ok: true, ms: Math.round(performance.now() - t0), style: resolved.style, url: resolved.url, sample: text.trim().slice(0, 60) }
  } catch (e) {
    if ((e as { name?: string })?.name === 'AbortError') throw e
    return {
      ok: false,
      ms: Math.round(performance.now() - t0),
      style: resolved?.style,
      url: resolved?.url,
      error: e instanceof ApiError || e instanceof NetError ? e : new ApiError('network', (e as Error)?.message),
    }
  }
}

/** Human-readable (localised) explanation for any failure. `t` is the i18n function. */
export function describeError(e: unknown, t: (k: any, v?: Record<string, string | number>) => string): { title: string; detail: string } {
  if (e instanceof NetError) {
    return { title: t(e.kind === 'timeout' ? 'err.timeout' : 'err.network'), detail: e.kind === 'network' ? e.message.replace(/^network$/, '') : '' }
  }
  if (e instanceof ApiError) {
    const s = e.status ?? 0
    const detail = e.detail
    switch (e.kind) {
      case 'url':
        return { title: t('err.url'), detail: '' }
      case 'model':
        return { title: t('err.model'), detail: '' }
      case 'empty':
        return { title: t('err.empty'), detail: '' }
      case 'network':
        return { title: t('err.network'), detail }
      case 'timeout':
        return { title: t('err.timeout'), detail: '' }
      default:
        if (s === 401 || s === 403) return { title: t('err.auth', { status: s }), detail }
        if (s === 404) return { title: t('err.notfound'), detail }
        if (s === 429) return { title: t('err.rate'), detail }
        if (s >= 500) return { title: t('err.server', { status: s }), detail }
        return { title: t('err.bad', { status: s || '—' }), detail }
    }
  }
  return { title: t('err.network'), detail: (e as Error)?.message ?? '' }
}
