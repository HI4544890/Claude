import { createContext, useContext } from 'react'

export type Screen =
  | 'home'
  | 'chat'
  | 'voice'
  | 'settings'
  | 'api'
  | 'language'
  | 'voiceSettings'
  | 'appearance'
  | 'profile'
  | 'data'
  | 'about'

export interface Nav {
  go(s: Screen): void
  back(): void
  /** replace the whole stack with one screen */
  reset(s: Screen): void
  openHistory(): void
  openModels(): void
}

const noop = () => {}
export const NavContext = createContext<Nav>({ go: noop, back: noop, reset: noop, openHistory: noop, openModels: noop })
export const useNav = () => useContext(NavContext)
