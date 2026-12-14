import Icon from '../components/Icon'
import { useNav, type Screen } from '../lib/nav'
import { useStore } from '../lib/store'
import { useT, type Key } from '../i18n'
import { LANGS } from '../lib/types'

interface Row {
  screen: Screen
  icon: string
  title: Key
  sub: Key
  end?: string
}

/** Settings list: API & models, language, voice, appearance, profile, data, about. */
export default function Settings() {
  const { state } = useStore()
  const t = useT()
  const nav = useNav()
  const activeCount = state.apis.filter((a) => a.enabled).length
  const langName = LANGS.find((l) => l.code === state.settings.lang)?.native ?? ''

  const rows: Row[] = [
    { screen: 'api', icon: 'key', title: 'set.api', sub: 'set.api.sub', end: `${activeCount}/${state.apis.length}` },
    { screen: 'language', icon: 'globe', title: 'set.language', sub: 'set.lang.hint', end: langName },
    { screen: 'voiceSettings', icon: 'waves', title: 'set.voice', sub: 'set.voice.sub' },
    { screen: 'appearance', icon: 'palette', title: 'set.appearance', sub: 'set.appearance.sub' },
    { screen: 'profile', icon: 'user', title: 'set.profile', sub: 'set.profile.sub' },
    { screen: 'data', icon: 'database', title: 'set.data', sub: 'set.data.sub' },
    { screen: 'about', icon: 'info', title: 'set.about', sub: 'set.about.sub' },
  ]

  return (
    <div className="screen-body gutter">
      <div className="center-col" style={{ paddingBottom: 30 }}>
        <div className="glass list anim-rise" style={{ marginTop: 6 }}>
          {rows.slice(0, 1).map((r) => (
            <Item key={r.screen} row={r} t={t} onClick={() => nav.go(r.screen)} />
          ))}
        </div>
        <div className="section-label">{t('set.lang.title')}</div>
        <div className="glass list anim-rise">
          {rows.slice(1, 3).map((r) => (
            <Item key={r.screen} row={r} t={t} onClick={() => nav.go(r.screen)} />
          ))}
        </div>
        <div className="section-label">{t('set.appearance')}</div>
        <div className="glass list anim-rise">
          {rows.slice(3, 5).map((r) => (
            <Item key={r.screen} row={r} t={t} onClick={() => nav.go(r.screen)} />
          ))}
        </div>
        <div className="section-label">{t('set.data')}</div>
        <div className="glass list anim-rise">
          {rows.slice(5).map((r) => (
            <Item key={r.screen} row={r} t={t} onClick={() => nav.go(r.screen)} />
          ))}
        </div>
      </div>
    </div>
  )
}

function Item({ row, t, onClick }: { row: Row; t: (k: Key) => string; onClick: () => void }) {
  return (
    <button type="button" className="row" onClick={onClick}>
      <span className="ic">
        <Icon name={row.icon} size={18} />
      </span>
      <span className="txt">
        <b>{t(row.title)}</b>
        <small>{t(row.sub)}</small>
      </span>
      {row.end && <span className="end">{row.end}</span>}
      <span className="chev">
        <Icon name="chevRight" size={18} />
      </span>
    </button>
  )
}
