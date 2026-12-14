import { useCallback, useEffect, useMemo, useState } from 'react'
import Backdrop from './components/Backdrop'
import Icon from './components/Icon'
import HomeScreen from './screens/Home'
import ChatScreen from './screens/Chat'
import VoiceScreen from './screens/Voice'
import SettingsScreen from './screens/Settings'
import ApiScreen from './screens/Api'
import { LanguageScreen, VoiceSettingsScreen, AppearanceScreen, ProfileScreen, DataScreen, AboutScreen } from './screens/Prefs'
import History from './screens/History'
import ModelPicker from './screens/ModelPicker'
import { activeApiOf, apiLabel, useStore } from './lib/store'
import { NavContext, type Nav, type Screen } from './lib/nav'
import { useBack } from './lib/backstack'
import { useT, type TFn } from './i18n'
import { LANGS } from './lib/types'
import type { Key } from './i18n'

const TITLES: Partial<Record<Screen, Key>> = {
  settings: 'set.title',
  api: 'api.title',
  language: 'set.language',
  voiceSettings: 'set.voice',
  appearance: 'set.appearance',
  profile: 'set.profile',
  data: 'set.data',
  about: 'set.about',
}

/** Document language + direction follow the app language (Arabic → RTL). */
function useDocumentLang(lang: string, textSize: string) {
  useEffect(() => {
    const info = LANGS.find((l) => l.code === lang)
    document.documentElement.lang = lang
    document.documentElement.dir = info?.rtl ? 'rtl' : 'ltr'
  }, [lang])
  useEffect(() => {
    document.documentElement.dataset.text = textSize
  }, [textSize])
}

function TopBar({
  screen,
  t,
  onBack,
  onSettings,
  onHistory,
  onModels,
  onNew,
  modelName,
  hasApi,
}: {
  screen: Screen
  t: TFn
  onBack: () => void
  onSettings: () => void
  onHistory: () => void
  onModels: () => void
  onNew: () => void
  modelName: string
  hasApi: boolean
}) {
  const sub = screen !== 'home' && screen !== 'chat'
  if (sub) {
    return (
      <header className="topbar">
        <button type="button" className="icon-btn" onClick={onBack} aria-label={t('common.back')}>
          <span className="flip-rtl" style={{ display: 'inline-flex' }}>
            <Icon name="chevLeft" size={22} />
          </span>
        </button>
        <span className="topbar-title">{TITLES[screen] ? t(TITLES[screen]!) : ''}</span>
        <span style={{ width: 42 }} />
      </header>
    )
  }
  return (
    <header className="topbar">
      <div className="topbar-group">
        <button type="button" className="icon-btn" onClick={onSettings} aria-label={t('top.settings')}>
          <Icon name="settings" size={21} />
        </button>
      </div>
      <button
        type="button"
        onClick={onModels}
        className="glass lift"
        style={{ borderRadius: 999, padding: '7px 14px', display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 14, maxWidth: '52vw' }}
        aria-label={t('top.model')}
      >
        <span className="dot" style={{ color: hasApi ? '#34d399' : '#f472b6', boxShadow: `0 0 10px ${hasApi ? 'rgba(52,211,153,.7)' : 'rgba(244,114,182,.7)'}` }} />
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{hasApi ? modelName : t('top.noApi')}</span>
        <Icon name="chevDown" size={15} />
      </button>
      <div className="topbar-group">
        {screen === 'chat' && (
          <button type="button" className="icon-btn" onClick={onNew} aria-label={t('top.new')}>
            <Icon name="plus" size={21} />
          </button>
        )}
        <button type="button" className="icon-btn" onClick={onHistory} aria-label={t('top.history')}>
          <Icon name="history" size={21} />
        </button>
      </div>
    </header>
  )
}

export default function App() {
  const { state, dispatch } = useStore()
  const t = useT()
  const [stack, setStack] = useState<Screen[]>(['home'])
  const [historyOpen, setHistoryOpen] = useState(false)
  const [modelsOpen, setModelsOpen] = useState(false)
  const screen = stack[stack.length - 1]

  useDocumentLang(state.settings.lang, state.settings.chatTextSize)

  const back = useCallback(() => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)), [])
  const go = useCallback((s: Screen) => setStack((st) => (st[st.length - 1] === s ? st : [...st, s])), [])
  const reset = useCallback((s: Screen) => setStack([s]), [])
  useBack(stack.length > 1, back)

  const nav: Nav = useMemo(
    () => ({ go, back, reset, openHistory: () => setHistoryOpen(true), openModels: () => setModelsOpen(true) }),
    [go, back, reset],
  )

  const api = activeApiOf(state)
  const showTop = screen !== 'voice'

  return (
    <NavContext.Provider value={nav}>
      <Backdrop />
      <div className="app">
        {showTop && (
          <TopBar
            screen={screen}
            t={t}
            onBack={back}
            onSettings={() => go('settings')}
            onHistory={() => setHistoryOpen(true)}
            onModels={() => setModelsOpen(true)}
            onNew={() => {
              dispatch({ type: 'setActiveConversation', id: null })
              reset('chat')
            }}
            modelName={api ? apiLabel(api) : ''}
            hasApi={!!api}
          />
        )}
        <div key={screen} className="screen" style={{ paddingTop: showTop ? undefined : 'var(--safe-top)' }}>
          {screen === 'home' && <HomeScreen />}
          {screen === 'chat' && <ChatScreen />}
          {screen === 'voice' && <VoiceScreen />}
          {screen === 'settings' && <SettingsScreen />}
          {screen === 'api' && <ApiScreen />}
          {screen === 'language' && <LanguageScreen />}
          {screen === 'voiceSettings' && <VoiceSettingsScreen />}
          {screen === 'appearance' && <AppearanceScreen />}
          {screen === 'profile' && <ProfileScreen />}
          {screen === 'data' && <DataScreen />}
          {screen === 'about' && <AboutScreen />}
        </div>
      </div>

      <History open={historyOpen} onClose={() => setHistoryOpen(false)} />
      <ModelPicker open={modelsOpen} onClose={() => setModelsOpen(false)} />
    </NavContext.Provider>
  )
}
