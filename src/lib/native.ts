/**
 * Bridge to the Android shell (window.NexusNative, injected by MainActivity).
 * In a normal browser none of this exists and the app falls back to Web APIs.
 */
export interface NexusNativeBridge {
  httpStart(id: string, method: string, url: string, headersJson: string, body: string): void
  httpAbort(id: string): void
  sttAvailable(): boolean
  sttStart(lang: string): void
  sttStop(): void
  sttAbort(): void
  speak(id: string, text: string, lang: string, rate: number, volume: number): void
  stopSpeaking(): void
  shareText(title: string, text: string): void
  appVersion?(): string
}

declare global {
  interface Window {
    NexusNative?: NexusNativeBridge
    __nx?: (kind: string, id: string, a?: string, b?: string) => void
  }
}

export const nativeBridge = (): NexusNativeBridge | undefined =>
  typeof window !== 'undefined' ? window.NexusNative : undefined

export const isNativeApp = () => !!nativeBridge()

type Listener = (a?: string, b?: string) => void
const listeners = new Map<string, Listener>()

/** Subscribe to events the native side pushes into the page ("kind:id"). Returns an unsubscribe function. */
export function onNative(kind: string, id: string, fn: Listener): () => void {
  const key = `${kind}:${id}`
  listeners.set(key, fn)
  return () => {
    if (listeners.get(key) === fn) listeners.delete(key)
  }
}

if (typeof window !== 'undefined') {
  window.__nx = (kind, id, a, b) => {
    try {
      listeners.get(`${kind}:${id}`)?.(a, b)
    } catch (e) {
      console.error('native event failed', kind, e)
    }
  }
}

/** Share / save text through the system share sheet (Android) or a file download (browser). */
export async function shareOrDownload(name: string, text: string, mime: string, download: (n: string, c: string, m: string) => void) {
  const nb = nativeBridge()
  if (nb) {
    try {
      nb.shareText(name, text)
      return
    } catch {
      /* fall through */
    }
  }
  download(name, text, mime)
}
