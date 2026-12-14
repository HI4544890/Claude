// Renders the NEXUS mark to PNG icons with the Chromium that ships with the sandbox/CI.
import { chromium } from 'playwright'
import { writeFileSync, mkdirSync } from 'node:fs'
import { logoSvg } from './logo.svg.js'

const browser = await chromium.launch()
const page = await browser.newPage({ deviceScaleFactor: 1 })
const render = async (svg, px) => {
  await page.setViewportSize({ width: px, height: px })
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`)
  return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: px, height: px } })
}
const out = (p) => { mkdirSync(p.split('/').slice(0, -1).join('/'), { recursive: true }); return p }
writeFileSync(out('public/icons/icon-512.png'), await render(logoSvg({ size: 512 }), 512))
writeFileSync(out('public/icons/icon-192.png'), await render(logoSvg({ size: 192 }), 192))
writeFileSync(out('public/icons/icon-maskable-512.png'), await render(logoSvg({ size: 512, bleed: true }), 512))
for (const [dir, px] of [['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]]) {
  writeFileSync(out(`android/app/src/main/res/mipmap-${dir}/ic_launcher.png`), await render(logoSvg({ size: px, bleed: true }), px))
}
await browser.close()
console.log('icons written')
