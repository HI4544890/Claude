import { nativeBridge, onNative } from './native'
import { uid } from './utils'

export interface HttpRequest {
  url: string
  method?: string
  headers: Record<string, string>
  body?: string
}

export interface HttpResponseInfo {
  status: number
  ok: boolean
  contentType: string
}

export interface HttpHooks {
  onResponse?: (info: HttpResponseInfo) => void
  onChunk: (text: string) => void
}

export type NetFailure = 'network' | 'timeout'

export class NetError extends Error {
  kind: NetFailure
  constructor(kind: NetFailure, detail = '') {
    super(detail || kind)
    this.kind = kind
  }
}

const FIRST_BYTE_TIMEOUT = 60_000

const isAbort = (e: unknown) => (e as { name?: string })?.name === 'AbortError'

/**
 * Streaming HTTP request.
 *  • Android app → native HttpURLConnection (no CORS limits, real streaming)
 *  • Browser     → fetch() with a streamed body
 * Rejects with NetError on connection problems and with an AbortError when `signal` fires.
 */
export function httpStream(req: HttpRequest, hooks: HttpHooks, signal?: AbortSignal): Promise<void> {
  const nb = nativeBridge()
  return nb ? nativeStream(nb, req, hooks, signal) : webStream(req, hooks, signal)
}

async function webStream(req: HttpRequest, hooks: HttpHooks, signal?: AbortSignal) {
  const ctl = new AbortController()
  const onAbort = () => ctl.abort()
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  signal?.addEventListener('abort', onAbort)
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    ctl.abort()
  }, FIRST_BYTE_TIMEOUT)

  try {
    let res: Response
    try {
      res = await fetch(req.url, { method: req.method ?? 'POST', headers: req.headers, body: req.body, signal: ctl.signal })
    } catch (e) {
      if (timedOut) throw new NetError('timeout')
      if (isAbort(e)) throw e
      throw new NetError('network', (e as Error)?.message)
    } finally {
      clearTimeout(timer)
    }
    hooks.onResponse?.({ status: res.status, ok: res.ok, contentType: res.headers.get('content-type') ?? '' })
    if (!res.body) {
      hooks.onChunk(await res.text())
      return
    }
    const reader = res.body.getReader()
    const dec = new TextDecoder()
    try {
      for (;;) {
        let r: ReadableStreamReadResult<Uint8Array>
        try {
          r = await reader.read()
        } catch (e) {
          if (isAbort(e)) throw e
          throw new NetError('network', (e as Error)?.message)
        }
        if (r.done) break
        // errors thrown by the hook (e.g. a provider error inside the stream) must pass through untouched
        if (r.value) hooks.onChunk(dec.decode(r.value, { stream: true }))
      }
      const tail = dec.decode()
      if (tail) hooks.onChunk(tail)
    } catch (e) {
      reader.cancel().catch(() => {})
      throw e
    }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

function nativeStream(nb: NonNullable<ReturnType<typeof nativeBridge>>, req: HttpRequest, hooks: HttpHooks, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'))
    const id = uid()
    const offs: (() => void)[] = []
    let settled = false
    let gotByte = false
    const finish = (err?: Error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      offs.forEach((f) => f())
      signal?.removeEventListener('abort', onAbort)
      err ? reject(err) : resolve()
    }
    const onAbort = () => {
      try {
        nb.httpAbort(id)
      } catch {
        /* ignore */
      }
      finish(new DOMException('Aborted', 'AbortError'))
    }
    const timer = setTimeout(() => {
      if (gotByte) return
      try {
        nb.httpAbort(id)
      } catch {
        /* ignore */
      }
      finish(new NetError('timeout'))
    }, FIRST_BYTE_TIMEOUT)

    signal?.addEventListener('abort', onAbort)
    offs.push(
      onNative('http.res', id, (status, ct) => {
        gotByte = true
        const s = Number(status) || 0
        hooks.onResponse?.({ status: s, ok: s >= 200 && s < 300, contentType: ct ?? '' })
      }),
      onNative('http.chunk', id, (text) => {
        gotByte = true
        if (!text) return
        try {
          hooks.onChunk(text)
        } catch (e) {
          // the hook rejected the stream (provider error) → stop the native request and surface the error
          try {
            nb.httpAbort(id)
          } catch {
            /* ignore */
          }
          finish(e as Error)
        }
      }),
      onNative('http.end', id, () => finish()),
      onNative('http.err', id, (msg) => finish(new NetError('network', msg))),
    )
    try {
      nb.httpStart(id, req.method ?? 'POST', req.url, JSON.stringify(req.headers), req.body ?? '')
    } catch (e) {
      finish(new NetError('network', (e as Error)?.message))
    }
  })
}
