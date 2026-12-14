import { useMemo } from 'react'
import type { Lang } from '../lib/types'
import { useStore } from '../lib/store'
import { en, type Dict, type Key } from './en'
import { ar } from './ar'
import { ru } from './ru'
import { ko } from './ko'
import { zh } from './zh'
import { ja } from './ja'
import { hi } from './hi'

export type { Key }

const dicts: Record<Lang, Dict> = { en, ar, ru, ko, zh, ja, hi }

export type TFn = (key: Key, vars?: Record<string, string | number>) => string

export function translate(lang: Lang, key: Key, vars?: Record<string, string | number>): string {
  let s = dicts[lang]?.[key] ?? en[key] ?? key
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''))
  return s
}

export function useT(): TFn {
  const { state } = useStore()
  const lang = state.settings.lang
  return useMemo<TFn>(() => (key, vars) => translate(lang, key, vars), [lang])
}
