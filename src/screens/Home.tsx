import { useState } from 'react'
import Orb from '../components/Orb'
import Composer from '../components/Composer'
import Icon from '../components/Icon'
import { Logo } from '../components/ui'
import { useNav } from '../lib/nav'
import { activeApiOf, useStore } from '../lib/store'
import { useChat } from '../lib/useChat'
import { useT } from '../i18n'
import { MAX_FILE } from '../components/Composer'

export default function Home() {
  const { state } = useStore()
  const t = useT()
  const nav = useNav()
  const chat = useChat()
  const [prefill, setPrefill] = useState<string | undefined>(undefined)
  const [focusKey, setFocusKey] = useState(0)
  const name = state.settings.userName.trim()
  const api = activeApiOf(state)

  const toChat = () => nav.go('chat')

  const quick = (p: string) => {
    setPrefill(p)
    setFocusKey((k) => k + 1)
  }

  return (
    <div className="screen-body gutter" style={{ display: 'flex', flexDirection: 'column' }}>
      <div className="center-col" style={{ flex: 1, paddingTop: 6, paddingBottom: 16 }}>
        <div className="greet">
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 10 }}>
            <Logo size={44} />
          </div>
          <h1>{name ? t('greet.hi', { name }) : t('greet.hello')}</h1>
          <p className="grad-text">{t('greet.sub')}</p>
        </div>

        {!api && (
          <div className="notice notice-inline glass">
            <Icon name="key" size={20} />
            <span>{t('composer.noApi')}</span>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => nav.go('api')}>
              {t('composer.noApiBtn')}
            </button>
          </div>
        )}

        <div className="feature-grid">
          <button type="button" className="glass specular lift feature-card orb-card" onClick={() => nav.go('voice')} aria-label={t('composer.voice')}>
            <Orb size={118} mode={chat.generating ? 'thinking' : 'idle'} />
            <div>
              <b>{t('voice.title')}</b>
              <small>{t('voice.tap')}</small>
            </div>
          </button>
          <button type="button" className="glass specular lift feature-card" onClick={() => quick(t('chip.write.p'))}>
            <span className="ic grad-magenta"><Icon name="pencil" size={20} /></span>
            <span>
              <b>{t('chip.write')}</b>
              <small>{t('chip.write.p')}…</small>
            </span>
          </button>
          <button type="button" className="glass specular lift feature-card" onClick={() => quick(t('chip.learn.p'))}>
            <span className="ic grad-magenta"><Icon name="star" size={20} /></span>
            <span>
              <b>{t('chip.learn')}</b>
              <small>{t('chip.learn.p')}…</small>
            </span>
          </button>
        </div>

        <div className="chips">
          <button type="button" className="chip" onClick={() => quick(t('chip.code.p'))}>{t('chip.code')}</button>
          <button type="button" className="chip" onClick={() => quick(t('chip.ideas.p'))}>{t('chip.ideas')}</button>
        </div>
      </div>

      <Composer
        placeholder={t('composer.placeholder')}
        generating={chat.generating}
        disabled={!api}
        attachLabel={t('composer.attach')}
        sendLabel={t('composer.send')}
        stopLabel={t('composer.stop')}
        micLabel={t('composer.dictate')}
        voiceLabel={t('composer.voice')}
        tooBig={(n) => t('composer.fileBig', { name: n, max: MAX_FILE })}
        prefill={prefill}
        focusKey={focusKey}
        onSend={(text, atts) => {
          if (chat.send(text, atts) === 'sent') toChat()
        }}
        onStop={chat.stop}
        onVoice={() => nav.go('voice')}
        onNoApi={() => nav.go('api')}
      />
    </div>
  )
}
