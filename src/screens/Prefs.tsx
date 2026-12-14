import { useState } from 'react'
import Icon from '../components/Icon'
import { Confirm, Logo } from '../components/ui'
import { useStore } from '../lib/store'
import { useT } from '../i18n'
import { LANGS, type Lang } from '../lib/types'
import { speechTag, stopAllSpeech, speakText } from '../lib/speech'
import { APP_VERSION } from '../lib/version'

function Group({ children, label }: { children: React.ReactNode; label?: string }) {
  return (
    <>
      {label && <div className="section-label">{label}</div>}
      <div className="glass list anim-rise">{children}</div>
    </>
  )
}

export function LanguageScreen() {
  const { state, dispatch } = useStore()
  const t = useT()
  return (
    <div className="screen-body gutter">
      <div className="center-col" style={{ paddingBottom: 30 }}>
        <p style={{ color: 'var(--fg-dim)', fontSize: 14, margin: '6px 6px 14px', lineHeight: 1.5 }}>{t('set.lang.hint')}</p>
        <Group>
          {LANGS.map((l) => {
            const on = state.settings.lang === l.code
            return (
              <button key={l.code} type="button" className={`row lang-row check ${on ? 'on' : ''}`} onClick={() => dispatch({ type: 'updateSettings', patch: { lang: l.code as Lang } })} aria-pressed={on}>
                <span className="txt">
                  <b className="native" style={{ fontFamily: l.code === 'ar' || l.code === 'hi' ? 'inherit' : undefined }}>{l.native}</b>
                </span>
                <span className="code">{l.code.toUpperCase()}</span>
                <span className="tick" style={{ opacity: on ? 1 : 0, transition: 'opacity .2s' }}>
                  <Icon name="check" size={18} />
                </span>
              </button>
            )
          })}
        </Group>
      </div>
    </div>
  )
}

export function VoiceSettingsScreen() {
  const { state, dispatch } = useStore()
  const t = useT()
  const s = state.settings
  const effective = s.voiceLang === 'app' ? s.lang : s.voiceLang
  const preview = () => {
    stopAllSpeech()
    speakText(t('set.voice.sample'), { tag: speechTag(effective), rate: s.voiceSpeed, volume: s.voiceVolume })
  }
  return (
    <div className="screen-body gutter">
      <div className="center-col" style={{ paddingBottom: 30 }}>
        <Group label={t('set.voice.lang')}>
          <div style={{ padding: 14 }}>
            <div className="seg" role="radiogroup" style={{ gridAutoFlow: 'row', gridTemplateColumns: 'repeat(4, 1fr)' }}>
              <button type="button" role="radio" aria-checked={s.voiceLang === 'app'} onClick={() => dispatch({ type: 'updateSettings', patch: { voiceLang: 'app' } })} style={{ gridColumn: 'span 4' }}>
                {t('set.voice.same')}
              </button>
            </div>
            <div className="chips" style={{ marginTop: 10 }}>
              {LANGS.map((l) => (
                <button
                  key={l.code}
                  type="button"
                  className="chip"
                  role="radio"
                  aria-checked={s.voiceLang === l.code}
                  onClick={() => dispatch({ type: 'updateSettings', patch: { voiceLang: l.code as Lang } })}
                  style={s.voiceLang === l.code ? { background: 'linear-gradient(120deg, rgba(236,72,153,.45), rgba(139,92,246,.45))', color: '#fff', borderColor: 'transparent' } : undefined}
                >
                  {l.native}
                </button>
              ))}
            </div>
            <div className="hint" style={{ fontSize: 12.5, color: 'var(--fg-faint)', marginTop: 10 }}>{t('set.voice.hint')}</div>
          </div>
        </Group>

        <Group>
          <div style={{ padding: '14px 16px' }}>
            <div className="flabel" style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <span>{t('set.voice.speed')}</span>
              <span style={{ color: 'var(--fg-faint)' }}>{s.voiceSpeed.toFixed(1)}×</span>
            </div>
            <input className="slider" type="range" min={0.6} max={1.6} step={0.1} value={s.voiceSpeed} onChange={(e) => dispatch({ type: 'updateSettings', patch: { voiceSpeed: Number(e.target.value) } })} />
          </div>
          <div style={{ padding: '4px 16px 16px' }}>
            <div className="flabel" style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <span>{t('set.voice.volume')}</span>
              <span style={{ color: 'var(--fg-faint)' }}>{Math.round(s.voiceVolume * 100)}%</span>
            </div>
            <input className="slider" type="range" min={0.2} max={1} step={0.05} value={s.voiceVolume} onChange={(e) => dispatch({ type: 'updateSettings', patch: { voiceVolume: Number(e.target.value) } })} />
          </div>
        </Group>

        <button type="button" className="btn btn-primary btn-block" onClick={preview}>
          <Icon name="play" size={16} /> {t('set.voice.preview')}
        </button>
      </div>
    </div>
  )
}

export function AppearanceScreen() {
  const { state, dispatch } = useStore()
  const t = useT()
  const sizes: ('sm' | 'md' | 'lg')[] = ['sm', 'md', 'lg']
  const label = { sm: t('set.text.sm'), md: t('set.text.md'), lg: t('set.text.lg') }
  return (
    <div className="screen-body gutter">
      <div className="center-col" style={{ paddingBottom: 30 }}>
        <Group label={t('set.text.title')}>
          <div style={{ padding: 14 }}>
            <div className="seg" role="radiogroup">
              {sizes.map((z) => (
                <button key={z} type="button" role="radio" aria-checked={state.settings.chatTextSize === z} onClick={() => dispatch({ type: 'updateSettings', patch: { chatTextSize: z } })}>
                  {label[z]}
                </button>
              ))}
            </div>
            <div className="msg-bubble-user" style={{ marginTop: 16, marginInlineStart: 'auto', width: 'fit-content', maxWidth: '86%' }}>
              {t('greet.sub')}
            </div>
          </div>
        </Group>
      </div>
    </div>
  )
}

export function ProfileScreen() {
  const { state, dispatch } = useStore()
  const t = useT()
  return (
    <div className="screen-body gutter">
      <div className="center-col" style={{ paddingBottom: 30 }}>
        <div className="field" style={{ marginTop: 8 }}>
          <label htmlFor="pname">{t('set.name')}</label>
          <input id="pname" className="input" value={state.settings.userName} placeholder={t('set.name.ph')} maxLength={40} onChange={(e) => dispatch({ type: 'updateSettings', patch: { userName: e.target.value } })} />
          <div className="hint">{t('set.name.hint')}</div>
        </div>
      </div>
    </div>
  )
}

export function DataScreen() {
  const { dispatch } = useStore()
  const t = useT()
  const [clearOpen, setClearOpen] = useState(false)
  const [wipeOpen, setWipeOpen] = useState(false)
  return (
    <div className="screen-body gutter">
      <div className="center-col" style={{ paddingBottom: 30 }}>
        <p style={{ color: 'var(--fg-dim)', fontSize: 14, lineHeight: 1.55, margin: '6px 6px 16px' }}>{t('set.data.note')}</p>
        <div style={{ display: 'grid', gap: 12 }}>
          <button type="button" className="btn btn-ghost btn-block" onClick={() => setClearOpen(true)}>
            <Icon name="trash" size={16} /> {t('set.data.clear')}
          </button>
          <button type="button" className="btn btn-danger btn-block" onClick={() => setWipeOpen(true)}>
            <Icon name="logout" size={16} /> {t('set.data.wipe')}
          </button>
        </div>
        <Confirm open={clearOpen} title={t('set.data.clear')} body={t('set.data.clearBody')} confirmLabel={t('common.delete')} cancelLabel={t('common.cancel')} onClose={() => setClearOpen(false)} onConfirm={() => dispatch({ type: 'clearConversations' })} />
        <Confirm open={wipeOpen} title={t('set.data.wipe')} body={t('set.data.wipeBody')} confirmLabel={t('set.data.wipe')} cancelLabel={t('common.cancel')} onClose={() => setWipeOpen(false)} onConfirm={() => dispatch({ type: 'wipe' })} />
      </div>
    </div>
  )
}

export function AboutScreen() {
  const t = useT()
  return (
    <div className="screen-body gutter">
      <div className="center-col" style={{ textAlign: 'center', paddingTop: 30 }}>
        <div className="anim-rise" style={{ display: 'flex', justifyContent: 'center' }}>
          <Logo size={96} />
        </div>
        <h2 className="font-display" style={{ fontSize: 30, fontWeight: 500, margin: '16px 0 4px' }}>NEXUS</h2>
        <p className="grad-text font-display" style={{ fontStyle: 'italic', fontSize: 18, margin: 0 }}>AI Companion</p>
        <p style={{ color: 'var(--fg-faint)', fontSize: 13, margin: '10px 0 22px' }}>{t('set.about.version', { v: APP_VERSION })}</p>
        <div className="glass" style={{ borderRadius: 22, padding: 18, textAlign: 'start', color: 'var(--fg-dim)', lineHeight: 1.6, fontSize: 14.5 }}>
          {t('set.about.text')}
        </div>
      </div>
    </div>
  )
}
