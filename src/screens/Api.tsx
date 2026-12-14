import { useEffect, useRef, useState } from 'react'
import Icon from '../components/Icon'
import { Confirm, Sheet, Switch } from '../components/ui'
import { useStore } from '../lib/store'
import { describeError, resolveApi, testApi, type TestResult } from '../lib/api'
import { useT, type TFn } from '../i18n'
import { uid } from '../lib/utils'
import type { ApiConfig } from '../lib/types'

/** Friendly provider name from the base URL (only a label — never required). */
export function providerName(baseUrl: string): string {
  const raw = baseUrl.trim() || 'https://api.openai.com/v1'
  let host = raw.replace(/^https?:\/\//i, '').split('/')[0].toLowerCase()
  const known: [RegExp, string][] = [
    [/openai\.com$/, 'OpenAI'],
    [/anthropic\.com$/, 'Anthropic'],
    [/googleapis\.com$/, 'Google Gemini'],
    [/openrouter\.ai$/, 'OpenRouter'],
    [/groq\.com$/, 'Groq'],
    [/deepseek\.com$/, 'DeepSeek'],
    [/mistral\.ai$/, 'Mistral'],
    [/x\.ai$/, 'xAI'],
    [/perplexity\.ai$/, 'Perplexity'],
    [/together\.xyz$|together\.ai$/, 'Together AI'],
    [/azure\.com$/, 'Azure OpenAI'],
    [/localhost|127\.0\.0\.1|10\.|192\.168\./, 'Local server'],
  ]
  const hit = known.find(([re]) => re.test(host))
  return hit ? hit[1] : host
}

const emptyDraft = (): ApiConfig => ({ id: uid(), name: '', model: '', apiKey: '', baseUrl: '', endpoint: '', enabled: true })

export default function ApiScreen() {
  const { state, dispatch } = useStore()
  const t = useT()
  const [editor, setEditor] = useState<ApiConfig | null>(null)
  const [isNew, setIsNew] = useState(false)
  const [open, setOpen] = useState(false)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [results, setResults] = useState<Record<string, TestResult | 'testing'>>({})
  const ctrls = useRef(new Map<string, AbortController>())

  useEffect(() => () => ctrls.current.forEach((c) => c.abort()), [])

  const openNew = () => {
    setEditor(emptyDraft())
    setIsNew(true)
    setOpen(true)
  }
  const openEdit = (a: ApiConfig) => {
    setEditor({ ...a })
    setIsNew(false)
    setOpen(true)
  }

  const runTest = async (a: ApiConfig) => {
    ctrls.current.get(a.id)?.abort()
    const c = new AbortController()
    ctrls.current.set(a.id, c)
    setResults((r) => ({ ...r, [a.id]: 'testing' }))
    try {
      const res = await testApi(a, c.signal)
      setResults((r) => ({ ...r, [a.id]: res }))
    } catch {
      /* aborted */
    }
  }

  const apis = state.apis
  const selectedId = state.selectedApiId

  return (
    <div className="screen-body gutter">
      <div className="center-col" style={{ paddingBottom: 96 }}>
        <p style={{ color: 'var(--fg-dim)', fontSize: 14, lineHeight: 1.55, margin: '4px 4px 16px' }}>{t('api.intro')}</p>

        {apis.length === 0 ? (
          <div className="glass empty-state anim-rise">
            <span className="ic-big grad-magenta" style={{ width: 56, height: 56, borderRadius: 18, margin: '0 auto', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}>
              <Icon name="key" size={26} />
            </span>
            <h3>{t('api.empty')}</h3>
            <p>{t('api.emptyHint')}</p>
            <button type="button" className="btn btn-primary" onClick={openNew}>
              <Icon name="plus" size={18} /> {t('api.add')}
            </button>
          </div>
        ) : (
          apis.map((a) => {
            const selected = a.id === selectedId && a.enabled
            const res = results[a.id]
            return (
              <div key={a.id} className={`glass specular api-card ${a.enabled ? 'on' : ''}`}>
                <div className="top">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="name">{a.name.trim() || a.model.trim() || providerName(a.baseUrl)}</div>
                    <div className="meta">
                      {providerName(a.baseUrl)} · {a.model.trim() || '—'}
                    </div>
                  </div>
                  <Switch checked={a.enabled} onChange={() => dispatch({ type: 'toggleApi', id: a.id })} label={t('api.on')} />
                </div>
                <div className="actions">
                  <span className={`pill ${a.enabled ? 'ok' : ''}`}>
                    <span className="dot" />
                    {a.enabled ? t('api.on') : t('api.off')}
                  </span>
                  {selected && <span className="pill live">{t('api.inUse')}</span>}
                  {!a.apiKey.trim() && <span className="pill">{t('api.noKey')}</span>}
                </div>
                <div className="actions">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => runTest(a)} disabled={res === 'testing'}>
                    {res === 'testing' ? <><Icon name="refresh" size={15} className="spin" /> {t('api.testing')}</> : <><Icon name="bolt" size={15} /> {t('api.test')}</>}
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEdit(a)}>
                    <Icon name="pencil" size={15} /> {t('api.edit')}
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDeleteId(a.id)} aria-label={t('api.delete')} style={{ marginInlineStart: 'auto' }}>
                    <Icon name="trash" size={15} />
                  </button>
                </div>
                {res && res !== 'testing' && <TestBox res={res} t={t} />}
              </div>
            )
          })
        )}

        {apis.length > 0 && (
          <button type="button" className="btn btn-primary btn-block" style={{ marginTop: 6 }} onClick={openNew}>
            <Icon name="plus" size={18} /> {t('api.add')}
          </button>
        )}
      </div>

      <ApiForm
        open={open}
        isNew={isNew}
        draft={editor}
        t={t}
        onClose={() => setOpen(false)}
        onSave={(api) => {
          dispatch({ type: 'upsertApi', api })
          setOpen(false)
        }}
      />

      <Confirm
        open={!!deleteId}
        title={t('api.deleteTitle')}
        body={t('api.deleteBody')}
        confirmLabel={t('api.delete')}
        cancelLabel={t('common.cancel')}
        onClose={() => setDeleteId(null)}
        onConfirm={() => deleteId && dispatch({ type: 'deleteApi', id: deleteId })}
      />
    </div>
  )
}

function TestBox({ res, t }: { res: TestResult; t: TFn }) {
  if (res.ok) {
    return (
      <div className="test-result ok">
        <b>✓ {t('api.test.ok')}</b> <span style={{ opacity: 0.7 }}>· {res.ms} ms</span>
        {res.sample && <small>{t('api.test.reply', { text: res.sample })}</small>}
      </div>
    )
  }
  const e = describeError(res.error, t)
  return (
    <div className="test-result bad">
      <b>{t('api.test.fail')}</b>
      <div>{e.title}</div>
      {e.detail && <small>{e.detail}</small>}
    </div>
  )
}

function ApiForm({
  open,
  isNew,
  draft,
  t,
  onClose,
  onSave,
}: {
  open: boolean
  isNew: boolean
  draft: ApiConfig | null
  t: TFn
  onClose: () => void
  onSave: (a: ApiConfig) => void
}) {
  const [d, setD] = useState<ApiConfig | null>(draft)
  const [show, setShow] = useState(false)
  const [testing, setTesting] = useState(false)
  const [res, setRes] = useState<TestResult | null>(null)
  const ctrl = useRef<AbortController | null>(null)

  useEffect(() => {
    if (open) {
      setD(draft)
      setShow(false)
      setRes(null)
      setTesting(false)
    }
  }, [open, draft])

  useEffect(() => () => ctrl.current?.abort(), [])

  if (!d) return null
  const set = (patch: Partial<ApiConfig>) => setD((x) => (x ? { ...x, ...patch } : x))

  let preview = ''
  let styleLabel = ''
  try {
    const r = resolveApi(d, true)
    preview = r.url
    styleLabel = t(`api.format.${r.style}` as 'api.format.openai')
  } catch {
    preview = ''
  }

  const test = async () => {
    ctrl.current?.abort()
    const c = new AbortController()
    ctrl.current = c
    setTesting(true)
    setRes(null)
    try {
      setRes(await testApi(d, c.signal))
    } catch {
      /* aborted */
    } finally {
      setTesting(false)
    }
  }

  const canSave = d.model.trim().length > 0

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={isNew ? t('api.formNew') : t('api.formEdit')}
      full
      footer={
        <div style={{ padding: '10px 16px 4px', display: 'flex', gap: 10 }}>
          <button type="button" className="btn btn-primary btn-block" disabled={!canSave} onClick={() => onSave(d)}>
            {t('common.save')}
          </button>
        </div>
      }
    >
      <div className="field">
        <label htmlFor="api-name">{t('api.f.name')}</label>
        <input id="api-name" className="input" value={d.name} placeholder={t('api.f.name.ph')} onChange={(e) => set({ name: e.target.value })} />
        <div className="hint">{t('api.f.name.hint')}</div>
      </div>

      <div className="field">
        <label htmlFor="api-model">{t('api.f.model')}</label>
        <input id="api-model" className="input input-mono" value={d.model} placeholder={t('api.f.model.ph')} autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={(e) => set({ model: e.target.value })} />
        <div className="hint">{t('api.f.model.hint')}</div>
      </div>

      <div className="field">
        <label htmlFor="api-key">{t('api.f.key')}</label>
        <div className="input-wrap">
          <input
            id="api-key"
            className="input input-mono"
            type={show ? 'text' : 'password'}
            value={d.apiKey}
            placeholder={t('api.f.key.ph')}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => set({ apiKey: e.target.value })}
          />
          <button type="button" className="icon-btn sm" onClick={() => setShow((v) => !v)} aria-label={show ? t('api.hide') : t('api.show')}>
            <Icon name={show ? 'eyeOff' : 'eye'} size={18} />
          </button>
        </div>
        <div className="hint">{t('api.f.key.hint')}</div>
      </div>

      <div className="field">
        <label htmlFor="api-base">{t('api.f.base')}</label>
        <input id="api-base" className="input input-mono" value={d.baseUrl} placeholder={t('api.f.base.ph')} inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={(e) => set({ baseUrl: e.target.value })} />
        <div className="hint">{t('api.f.base.hint')}</div>
      </div>

      <div className="field">
        <label htmlFor="api-endpoint">{t('api.f.endpoint')}</label>
        <input id="api-endpoint" className="input input-mono" value={d.endpoint} placeholder={t('api.f.endpoint.ph')} autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={(e) => set({ endpoint: e.target.value })} />
        <div className="hint">{t('api.f.endpoint.hint')}</div>
      </div>

      {preview && (
        <div className="field">
          <div className="flabel">{t('api.f.preview')} · {styleLabel}</div>
          <div className="req-preview">POST {preview}</div>
        </div>
      )}

      <button type="button" className="btn btn-ghost btn-block" onClick={test} disabled={testing || !d.model.trim()} style={{ marginBottom: 10 }}>
        {testing ? <><Icon name="refresh" size={16} className="spin" /> {t('api.testing')}</> : <><Icon name="bolt" size={16} /> {t('api.test')}</>}
      </button>
      {res && <TestBox res={res} t={t} />}
      <div style={{ height: 18 }} />
    </Sheet>
  )
}
