import Icon from '../components/Icon'
import { Sheet } from '../components/ui'
import { useNav } from '../lib/nav'
import { apiLabel, useStore } from '../lib/store'
import { useT } from '../i18n'
import { providerName } from './Api'

/** Picks which active API the chat uses. */
export default function ModelPicker({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, dispatch } = useStore()
  const t = useT()
  const nav = useNav()
  const active = state.apis.filter((a) => a.enabled)
  const current = active.find((a) => a.id === state.selectedApiId) ?? active[0]

  const manage = () => {
    onClose()
    nav.go('api')
  }

  return (
    <Sheet open={open} onClose={onClose} title={t('model.title')}>
      {active.length === 0 ? (
        <div className="empty-state" style={{ padding: '24px 10px' }}>
          <h3>{t('model.empty')}</h3>
          <p>{t('model.emptyHint')}</p>
          <button type="button" className="btn btn-primary" onClick={manage}>
            <Icon name="key" size={16} /> {t('model.manage')}
          </button>
        </div>
      ) : (
        <>
          <div className="glass list">
            {active.map((a) => {
              const on = current?.id === a.id
              return (
                <button
                  key={a.id}
                  type="button"
                  className="row check"
                  aria-pressed={on}
                  onClick={() => {
                    dispatch({ type: 'selectApi', id: a.id })
                    onClose()
                  }}
                >
                  <span className="ic">
                    <Icon name="bolt" size={17} />
                  </span>
                  <span className="txt">
                    <b>{apiLabel(a)}</b>
                    <small>
                      {providerName(a.baseUrl)} · {a.model}
                    </small>
                  </span>
                  <span className="tick" style={{ opacity: on ? 1 : 0 }}>
                    <Icon name="check" size={18} />
                  </span>
                </button>
              )
            })}
          </div>
          <button type="button" className="btn btn-ghost btn-block" style={{ marginTop: 14 }} onClick={manage}>
            {t('model.manage')}
          </button>
        </>
      )}
    </Sheet>
  )
}
