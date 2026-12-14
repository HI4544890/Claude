export type Lang = 'ar' | 'ru' | 'en' | 'ko' | 'zh' | 'ja' | 'hi'

export const LANGS: { code: Lang; native: string; speech: string; rtl?: boolean }[] = [
  { code: 'ar', native: 'العربية', speech: 'ar-SA', rtl: true },
  { code: 'ru', native: 'Русский', speech: 'ru-RU' },
  { code: 'en', native: 'English', speech: 'en-US' },
  { code: 'ko', native: '한국어', speech: 'ko-KR' },
  { code: 'zh', native: '中文', speech: 'zh-CN' },
  { code: 'ja', native: '日本語', speech: 'ja-JP' },
  { code: 'hi', native: 'हिन्दी', speech: 'hi-IN' },
]

export type OrbMode = 'idle' | 'thinking' | 'listening' | 'speaking'

export interface Attachment {
  id: string
  name: string
  size: number
  content?: string
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  createdAt: number
  attachments?: Attachment[]
  /** assistant message that holds an error instead of a reply */
  error?: boolean
  /** display name of the model that produced the reply */
  model?: string
}

export interface Conversation {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  messages: ChatMessage[]
}

/**
 * One connected AI model. No provider "type" — the request format is detected
 * from the base URL / endpoint (see lib/api.ts).
 */
export interface ApiConfig {
  id: string
  /** optional label */
  name: string
  /** model id, e.g. gpt-4o-mini */
  model: string
  apiKey: string
  /** optional — empty means https://api.openai.com/v1 */
  baseUrl: string
  /** optional — empty means the default endpoint of the detected format */
  endpoint: string
  enabled: boolean
}

export interface AppSettings {
  lang: Lang
  /** language used for speech recognition + read-aloud; 'app' = follow the app language */
  voiceLang: 'app' | Lang
  userName: string
  chatTextSize: 'sm' | 'md' | 'lg'
  voiceSpeed: number
  voiceVolume: number
}
