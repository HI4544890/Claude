import { useEffect, useRef } from 'react'

/**
 * Tiny "back button" stack. Every open overlay (sheet, drawer, settings, voice…) registers itself;
 * the hardware/system back button (Android app via window.__nexusBack, browser via popstate)
 * closes the top-most one instead of leaving the app.
 */
interface Entry {
  fn: () => void
}

const stack: Entry[] = []
let ignorePop = 0

function push(e: Entry) {
  stack.push(e)
  try {
    history.pushState({ nx: stack.length }, '')
  } catch {
    /* sandboxed iframe etc. */
  }
}

function remove(e: Entry) {
  const i = stack.lastIndexOf(e)
  if (i < 0) return
  stack.splice(i, 1)
  ignorePop++
  try {
    history.back()
  } catch {
    ignorePop--
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    if (ignorePop > 0) {
      ignorePop--
      return
    }
    const top = stack.pop()
    top?.fn()
  })
  ;(window as unknown as { __nexusBack: () => boolean }).__nexusBack = () => {
    const top = stack[stack.length - 1]
    if (!top) return false
    top.fn()
    return true
  }
}

export function useBack(active: boolean, onBack: () => void) {
  const fnRef = useRef(onBack)
  fnRef.current = onBack
  useEffect(() => {
    if (!active) return
    const entry: Entry = { fn: () => fnRef.current() }
    push(entry)
    return () => remove(entry)
  }, [active])
}
