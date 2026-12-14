// Copies the built web app (dist/) into the Android project's assets.
import { cpSync, rmSync, mkdirSync, existsSync } from 'node:fs'
const from = 'dist'
const to = 'android/app/src/main/assets/www'
if (!existsSync(from)) {
  console.error('dist/ is missing — run `npm run build` first')
  process.exit(1)
}
rmSync(to, { recursive: true, force: true })
mkdirSync(to, { recursive: true })
cpSync(from, to, { recursive: true })
console.log('synced', from, '→', to)
