import { memo, useMemo, type MouseEvent } from 'react'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { copyText } from '../lib/utils'

/** Renders model output as safe HTML (sanitised with DOMPurify) and adds copy buttons to code blocks. */
function Markdown({ text, copyLabel, copiedLabel }: { text: string; copyLabel: string; copiedLabel: string }) {
  const html = useMemo(() => {
    const raw = marked.parse(text, { async: false, gfm: true, breaks: true }) as string
    return DOMPurify.sanitize(raw, { ADD_ATTR: ['target'] })
  }, [text])

  const onClick = async (e: MouseEvent<HTMLDivElement>) => {
    const btn = (e.target as HTMLElement).closest('[data-copy-code]') as HTMLButtonElement | null
    if (!btn) return
    const code = btn.closest('pre')?.querySelector('code')?.textContent ?? ''
    const ok = await copyText(code)
    btn.textContent = ok ? copiedLabel : copyLabel
    setTimeout(() => (btn.textContent = copyLabel), 1400)
  }

  return <div className="prose-agent" onClick={onClick} dangerouslySetInnerHTML={{ __html: html.replace(/<pre>/g, `<pre><button type="button" class="code-copy" data-copy-code>${copyLabel}</button>`) }} />
}

export default memo(Markdown)
