import { useEffect, useRef, useState } from 'react'
import Orb from '../components/Orb'
import Icon from '../components/Icon'
import { useNav } from '../lib/nav'
import { activeApiOf, useStore } from '../lib/store'
import { useChat } from '../lib/useChat'
import { useT, type TFn } from '../i18n'
import { createSpeaker, speechTag, startListening, stopAllSpeech, recognitionSupported, type Listener, type SpeechErrorCode, type Speaker } from '../lib/speech'
import type { OrbMode } from '../lib/types'
import { LANGS } from '../lib/types'

type Phase = 'idle' | 'listening' | 'thinking' | 'speaking'

const errorText = (t: TFn, c: SpeechErrorCode) =>
  c === 'unsupported' ? t('voice.unsupported')
  : c === 'denied' ? t('voice.denied')
  : c === 'no-speech' ? t('voice.noSpeech')
  : c === 'network' ? t('voice.network')
  : c === 'language' ? t('voice.language')
  : t('voice.error')

/**
 * Voice conversation: speak → the words are recognised in the voice language →
 * the answer streams from your API and is read aloud as it arrives.
 */
export default function Voice() {
  const { state } = useStore()
  const t = useT()
  const nav = useNav()
  const chat = useChat()
  const api = activeApiOf(state)
  const [phase, setPhase] = useState<Phase>('idle')
  const [transcript, setTranscript] = useState('')
  const [level, setLevel] = useState(0)
  const [note, setNote] = useState('')
  const listenerRef = useRef<Listener | null>(null)
  const speakerRef = useRef<Speaker | null>(null)
  const phaseRef = useRef<Phase>('idle')
  phaseRef.current = phase

  const voiceLang = state.settings.voiceLang === 'app' ? state.settings.lang : state.settings.voiceLang
  const langName = LANGS.find((l) => l.code === voiceLang)?.native ?? ''
  const supported = recognitionSupported()

  const cleanup = () => {
    listenerRef.current?.abort()
    listenerRef.current = null
    stopAllSpeech()
    speakerRef.current = null
  }

  useEffect(() => cleanup, []) // eslint-disable-line react-hooks/exhaustive-deps

  const speakAnswer = () => {
    const speaker = createSpeaker({
      tag: speechTag(voiceLang),
      rate: state.settings.voiceSpeed,
      volume: state.settings.voiceVolume,
      onStart: () => setPhase('speaking'),
      onIdle: () => {
        speakerRef.current = null
        setPhase((p) => (p === 'speaking' ? 'idle' : p))
      },
    })
    speakerRef.current = speaker
    return speaker
  }

  const askModel = (text: string) => {
    setPhase('thinking')
    setNote('')
    let speaker: Speaker | null = null
    let heard = false
    const r = chat.send(text, [], {
      onDelta: (d) => {
        if (!speaker) speaker = speakAnswer()
        speaker.push(d)
        heard = true
      },
      onDone: (_full, ok) => {
        if (!ok) {
          speaker?.stop()
          speakerRef.current = null
          setPhase('idle')
          if (!heard) setNote(t('chat.failed'))
          return
        }
        if (speaker) speaker.end()
        else setPhase('idle')
      },
    })
    if (r === 'noApi') {
      setPhase('idle')
      setNote(t('voice.noApi'))
    } else if (r === 'busy') {
      setPhase('idle')
    }
  }

  const start = () => {
    if (!api) {
      setNote(t('voice.noApi'))
      return
    }
    stopAllSpeech()
    setTranscript('')
    setNote('')
    const l = startListening(speechTag(voiceLang), {
      onStart: () => setPhase('listening'),
      onInterim: (txt) => setTranscript(txt),
      onLevel: (v) => setLevel(v),
      onFinal: (txt) => {
        setTranscript(txt)
        listenerRef.current = null
        askModel(txt)
      },
      onError: (code) => {
        setNote(errorText(t, code))
      },
      onEnd: () => {
        if (phaseRef.current === 'listening') setPhase('idle')
        setLevel(0)
      },
    })
    listenerRef.current = l
    setPhase('listening')
  }

  const onMic = () => {
    if (phase === 'listening') {
      listenerRef.current?.stop()
      return
    }
    if (phase === 'speaking' || phase === 'thinking') {
      stopAllSpeech()
      speakerRef.current = null
      setPhase('idle')
      return
    }
    start()
  }

  const endSession = () => {
    cleanup()
    nav.back()
  }

  const mode: OrbMode = phase === 'listening' ? 'listening' : phase === 'thinking' ? 'thinking' : phase === 'speaking' ? 'speaking' : 'idle'
  const status =
    phase === 'listening' ? t('voice.listening')
    : phase === 'thinking' ? t('voice.thinking')
    : phase === 'speaking' ? t('voice.speaking')
    : t('voice.tap')

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <header className="topbar">
        <button type="button" className="icon-btn" onClick={endSession} aria-label={t('voice.end')}>
          <span className="flip-rtl" style={{ display: 'inline-flex' }}>
            <Icon name="chevLeft" size={22} />
          </span>
        </button>
        <span className="topbar-title">{t('voice.title')}</span>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('voice.keyboard')}
          onClick={endSession}
        >
          <Icon name="message" size={20} />
        </button>
      </header>

      <div className="voice-stage">
        <div className="voice-orb-wrap">
          <div className="shard-ring" aria-hidden="true">
            {Array.from({ length: 10 }, (_, i) => {
              const a = (i / 10) * Math.PI * 2
              const r = 132 + Math.sin(i * 2.7) * 10
              return <span key={i} className="shard" style={{ transform: `translate(${Math.cos(a) * r}px, ${Math.sin(a) * r}px) rotate(45deg)` }} />
            })}
          </div>
          <Orb size={260} mode={mode} energy={level} />
        </div>

        <div className="voice-status" aria-live="polite">{status}</div>
        <div className="transcript" aria-live="polite">{transcript}</div>
        <div className="voice-sub">
          {!api
            ? t('voice.noApi')
            : !supported
              ? t('voice.unsupported')
              : note || t('voice.hint', { lang: langName })}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 22, marginTop: 4 }}>
          {(phase === 'speaking' || phase === 'thinking') && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={onMic} aria-label={t('voice.interrupt')}>
              <Icon name="stop" size={14} /> {t('voice.interrupt')}
            </button>
          )}
          <button
            type="button"
            className={`mic-btn ${phase === 'listening' ? 'listening' : ''} ${phase === 'listening' ? 'stop-ui' : ''}`}
            onClick={onMic}
            disabled={!api || !supported}
            aria-label={phase === 'listening' ? t('voice.stopListen') : t('voice.start')}
            style={{ opacity: !api || !supported ? 0.45 : 1 }}
          >
            <Icon name={phase === 'listening' ? 'stop' : 'mic'} size={phase === 'listening' ? 24 : 30} />
          </button>
        </div>
      </div>
    </div>
  )
}
