import { nativeBridge, onNative } from './native'
import { LANGS, type Lang } from './types'
import { clamp, uid } from './utils'

/* ------------------------------------------------------------------ */
/* Language tags                                                       */
/* ------------------------------------------------------------------ */

/**
 * BCP-47 tag for recognition and read-aloud. If the phone itself is set to a regional variant of the
 * chosen language (e.g. ar-IQ, en-GB) that variant is used — it recognises local accents much better.
 */
export function speechTag(lang: Lang): string {
  const base = LANGS.find((l) => l.code === lang)?.speech ?? 'en-US'
  const nav = (typeof navigator !== 'undefined' ? (navigator.languages?.[0] ?? navigator.language ?? '') : '').replace('_', '-')
  if (nav.toLowerCase().startsWith(lang) && nav.includes('-')) return nav
  return base
}

/* ------------------------------------------------------------------ */
/* Speech recognition                                                  */
/* ------------------------------------------------------------------ */

export type SpeechErrorCode = 'unsupported' | 'denied' | 'no-speech' | 'network' | 'language' | 'other'

export interface ListenHandlers {
  onStart(): void
  /** live transcript while the user is still talking */
  onInterim(text: string): void
  /** final transcript (called once, before onEnd) */
  onFinal(text: string): void
  /** microphone level 0..1 for the orb */
  onLevel(level: number): void
  onError(code: SpeechErrorCode): void
  /** always called last, after onFinal or onError (not after abort()) */
  onEnd(): void
}

export interface Listener {
  /** finish: deliver what was heard so far */
  stop(): void
  /** cancel silently */
  abort(): void
}

type SRCtor = new () => any // eslint-disable-line @typescript-eslint/no-explicit-any

const webSR = (): SRCtor | undefined => {
  const W = window as unknown as { SpeechRecognition?: SRCtor; webkitSpeechRecognition?: SRCtor }
  return W.SpeechRecognition ?? W.webkitSpeechRecognition
}

export function recognitionSupported(): boolean {
  const nb = nativeBridge()
  if (nb) {
    try {
      return nb.sttAvailable()
    } catch {
      return false
    }
  }
  return !!webSR()
}

/** Wraps the handlers so that nothing fires after abort() and onEnd fires at most once. */
function guarded(h: ListenHandlers) {
  let dead = false
  let ended = false
  return {
    kill: () => {
      dead = true
    },
    h: {
      onStart: () => !dead && h.onStart(),
      onInterim: (t: string) => !dead && h.onInterim(t),
      onFinal: (t: string) => !dead && h.onFinal(t),
      onLevel: (v: number) => !dead && h.onLevel(v),
      onError: (c: SpeechErrorCode) => !dead && h.onError(c),
      onEnd: () => {
        if (dead || ended) return
        ended = true
        h.onEnd()
      },
    } as ListenHandlers,
  }
}

export function startListening(tag: string, handlers: ListenHandlers): Listener {
  const nb = nativeBridge()
  return nb ? nativeListen(nb, tag, handlers) : webListen(tag, handlers)
}

function nativeListen(nb: NonNullable<ReturnType<typeof nativeBridge>>, tag: string, handlers: ListenHandlers): Listener {
  const g = guarded(handlers)
  const offs: (() => void)[] = []
  const cleanup = () => {
    offs.forEach((f) => f())
    offs.length = 0
  }
  offs.push(
    onNative('stt', 'start', () => g.h.onStart()),
    onNative('stt', 'partial', (t) => t && g.h.onInterim(t)),
    onNative('stt', 'rms', (v) => g.h.onLevel(clamp(Number(v) || 0, 0, 1))),
    onNative('stt', 'final', (t) => {
      cleanup()
      const text = (t ?? '').trim()
      text ? g.h.onFinal(text) : g.h.onError('no-speech')
      g.h.onEnd()
    }),
    onNative('stt', 'error', (c) => {
      cleanup()
      g.h.onError(((c as SpeechErrorCode) || 'other') as SpeechErrorCode)
      g.h.onEnd()
    }),
  )
  try {
    nb.sttStart(tag)
  } catch {
    cleanup()
    g.h.onError('other')
    g.h.onEnd()
  }
  return {
    stop: () => {
      try {
        nb.sttStop()
      } catch {
        /* ignore */
      }
    },
    abort: () => {
      g.kill()
      cleanup()
      try {
        nb.sttAbort()
      } catch {
        /* ignore */
      }
    },
  }
}

const IS_MOBILE = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)

/** Mic level meter. On phones the browser's recogniser already owns the mic, so a gentle synthetic pulse is used. */
function startMeter(onLevel: (v: number) => void): () => void {
  let stopped = false
  let raf = 0
  let stream: MediaStream | null = null
  let ctx: AudioContext | null = null

  const synthetic = () => {
    const t0 = performance.now()
    const tick = () => {
      if (stopped) return
      const t = (performance.now() - t0) / 1000
      onLevel(0.14 + 0.1 * Math.abs(Math.sin(t * 3.1)) + 0.07 * Math.abs(Math.sin(t * 7.3)))
      raf = requestAnimationFrame(tick)
    }
    tick()
  }

  if (IS_MOBILE || !navigator.mediaDevices?.getUserMedia) {
    synthetic()
  } else {
    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((s) => {
        if (stopped) return s.getTracks().forEach((t) => t.stop())
        stream = s
        ctx = new AudioContext()
        const analyser = ctx.createAnalyser()
        analyser.fftSize = 256
        ctx.createMediaStreamSource(s).connect(analyser)
        const data = new Uint8Array(analyser.frequencyBinCount)
        const tick = () => {
          if (stopped) return
          analyser.getByteFrequencyData(data)
          let sum = 0
          for (let i = 0; i < data.length; i++) sum += data[i]
          onLevel(Math.min(1, (sum / data.length / 255) * 2.4))
          raf = requestAnimationFrame(tick)
        }
        tick()
      })
      .catch(() => !stopped && synthetic())
  }
  return () => {
    stopped = true
    cancelAnimationFrame(raf)
    stream?.getTracks().forEach((t) => t.stop())
    ctx?.close().catch(() => {})
  }
}

function webError(e: string): SpeechErrorCode {
  switch (e) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'denied'
    case 'no-speech':
      return 'no-speech'
    case 'network':
      return 'network'
    case 'language-not-supported':
      return 'language'
    default:
      return 'other'
  }
}

function webListen(tag: string, handlers: ListenHandlers): Listener {
  const g = guarded(handlers)
  const SR = webSR()
  if (!SR) {
    queueMicrotask(() => {
      g.h.onError('unsupported')
      g.h.onEnd()
    })
    return { stop() {}, abort: () => g.kill() }
  }
  const rec = new SR()
  rec.lang = tag
  rec.interimResults = true
  rec.continuous = false
  rec.maxAlternatives = 1

  let finalText = ''
  let interim = ''
  let errored = false
  let stopMeter: (() => void) | null = null

  rec.onstart = () => {
    g.h.onStart()
    stopMeter = startMeter((v) => g.h.onLevel(v))
  }
  rec.onresult = (e: any) => {
    interim = ''
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i]
      if (r.isFinal) finalText += r[0].transcript
      else interim += r[0].transcript
    }
    g.h.onInterim((finalText + interim).trim())
  }
  rec.onerror = (e: any) => {
    if (e?.error === 'aborted') return
    errored = true
    g.h.onError(webError(e?.error))
  }
  rec.onend = () => {
    stopMeter?.()
    if (!errored) {
      const text = (finalText || interim).trim()
      text ? g.h.onFinal(text) : g.h.onError('no-speech')
    }
    g.h.onEnd()
  }
  try {
    rec.start()
  } catch {
    g.h.onError('other')
    g.h.onEnd()
  }
  return {
    stop: () => {
      try {
        rec.stop()
      } catch {
        /* already stopped */
      }
    },
    abort: () => {
      g.kill()
      stopMeter?.()
      try {
        rec.abort()
      } catch {
        /* already stopped */
      }
    },
  }
}

/* ------------------------------------------------------------------ */
/* Read aloud (text-to-speech)                                         */
/* ------------------------------------------------------------------ */

export function ttsSupported(): boolean {
  return !!nativeBridge() || (typeof window !== 'undefined' && 'speechSynthesis' in window)
}

export interface SpeakerOptions {
  tag: string
  rate: number
  volume: number
  onStart?: () => void
  /** everything that was pushed has been spoken */
  onIdle?: () => void
}

export interface Speaker {
  /** feed more (markdown) text — complete sentences are spoken as soon as they arrive */
  push(delta: string): void
  /** no more text is coming */
  end(): void
  stop(): void
}

let currentSpeaker: Speaker | null = null

export function stopAllSpeech() {
  currentSpeaker?.stop()
  currentSpeaker = null
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel()
  try {
    nativeBridge()?.stopSpeaking()
  } catch {
    /* ignore */
  }
}

function cleanLine(s: string): string {
  return s
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/^\s{0,3}#{1,6}\s+/, '')
    .replace(/^\s*>+\s?/, '')
    .replace(/^\s*[-*+•]\s+/, '')
    .replace(/^\s*\d+[.)]\s+/, '')
    .replace(/[*_~`|]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const TERMINATOR = /[.!?؟。！？…]/
const CLOSER = /[.!?؟。！？…"'”’)\]]/
const CJK_END = /[。！？]/

/** Cuts finished sentences off the front of `buf`. */
export function splitSentences(buf: string, final: boolean): { out: string[]; rest: string } {
  const out: string[] = []
  let start = 0
  let i = 0
  while (i < buf.length) {
    if (TERMINATOR.test(buf[i])) {
      let j = i + 1
      while (j < buf.length && CLOSER.test(buf[j])) j++
      const cjk = CJK_END.test(buf[i])
      if (j >= buf.length) {
        // end of what we have so far: only commit when we know nothing more follows
        if (final || cjk) {
          out.push(buf.slice(start, j))
          start = j
        }
      } else if (cjk || /\s/.test(buf[j])) {
        out.push(buf.slice(start, j))
        start = j
      }
      i = j
      continue
    }
    i++
  }
  let rest = buf.slice(start)
  while (rest.length > 220) {
    const cut = Math.max(rest.lastIndexOf(', ', 200), rest.lastIndexOf('، ', 200), rest.lastIndexOf(' ', 200))
    const at = cut > 40 ? cut + 1 : 200
    out.push(rest.slice(0, at))
    rest = rest.slice(at)
  }
  if (final && rest.trim()) {
    out.push(rest)
    rest = ''
  }
  return { out: out.map((s) => s.trim()).filter(Boolean), rest }
}

function pickVoice(tag: string): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices()
  const norm = (s: string) => s.toLowerCase().replace('_', '-')
  const t = norm(tag)
  const base = t.split('-')[0]
  return voices.find((v) => norm(v.lang) === t) ?? voices.find((v) => norm(v.lang).startsWith(base))
}

export function createSpeaker(opts: SpeakerOptions): Speaker {
  currentSpeaker?.stop()
  const nb = nativeBridge()

  let raw = '' // incoming markdown not yet processed
  let pend = '' // cleaned text waiting for a sentence boundary
  let inFence = false
  let pending = 0 // utterances queued or playing
  let finished = false
  let stopped = false
  let started = false
  let idleFired = false
  const offs = new Set<() => void>()

  const checkIdle = () => {
    if (stopped || idleFired || !finished || pending > 0) return
    idleFired = true
    opts.onIdle?.()
  }

  const say = (text: string) => {
    if (stopped || !text) return
    pending++
    if (!started) {
      started = true
      opts.onStart?.()
    }
    const done = () => {
      pending = Math.max(0, pending - 1)
      checkIdle()
    }
    if (nb) {
      const id = uid()
      const off = onNative('tts', id, () => {
        off()
        offs.delete(off)
        done()
      })
      offs.add(off)
      try {
        nb.speak(id, text, opts.tag, opts.rate, opts.volume)
      } catch {
        off()
        offs.delete(off)
        done()
      }
    } else if ('speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(text)
      u.lang = opts.tag
      u.rate = opts.rate
      u.volume = opts.volume
      const v = pickVoice(opts.tag)
      if (v) u.voice = v
      u.onend = done
      u.onerror = done
      window.speechSynthesis.speak(u)
    } else {
      done()
    }
  }

  const flushPend = (final: boolean) => {
    const { out, rest } = splitSentences(pend, final)
    pend = rest
    out.forEach(say)
  }

  /** moves complete lines (and, for long lines, complete sentences) from `raw` into `pend` */
  const consume = (final: boolean) => {
    let idx: number
    while ((idx = raw.indexOf('\n')) >= 0) {
      const line = raw.slice(0, idx)
      raw = raw.slice(idx + 1)
      if (/^\s*```/.test(line)) {
        inFence = !inFence
        continue
      }
      if (inFence) continue
      pend += cleanLine(line) + ' '
      flushPend(false)
    }
    if (raw && !inFence && !/^\s*`/.test(raw) && (raw.length > 90 || final)) {
      // long paragraph still streaming: speak finished sentences without waiting for the line break
      if (final) {
        pend += cleanLine(raw) + ' '
        raw = ''
      } else {
        const probe = splitSentences(raw, false)
        if (probe.out.length) {
          const consumed = raw.length - probe.rest.length
          pend += cleanLine(raw.slice(0, consumed)) + ' '
          raw = raw.slice(consumed)
        }
      }
      flushPend(false)
    } else if (final && inFence) {
      raw = ''
    }
    if (final) flushPend(true)
  }

  const speaker: Speaker = {
    push(delta) {
      if (stopped || finished) return
      raw += delta
      consume(false)
    },
    end() {
      if (stopped || finished) return
      finished = true
      consume(true)
      checkIdle()
    },
    stop() {
      if (stopped) return
      stopped = true
      offs.forEach((f) => f())
      offs.clear()
      try {
        nb ? nb.stopSpeaking() : window.speechSynthesis?.cancel()
      } catch {
        /* ignore */
      }
      if (currentSpeaker === speaker) currentSpeaker = null
    },
  }
  currentSpeaker = speaker
  return speaker
}

/** Speak a finished piece of markdown. */
export function speakText(text: string, opts: SpeakerOptions): Speaker {
  const s = createSpeaker(opts)
  s.push(text)
  s.end()
  return s
}
