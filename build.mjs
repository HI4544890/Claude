// Bundles the web app into dist/ (works as a website AND as the Android WebView assets).
import * as esbuild from 'esbuild'
import { cpSync, mkdirSync, rmSync, existsSync } from 'node:fs'

const watch = process.argv.includes('--watch')
const out = 'dist'
rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })

const opts = {
  entryPoints: ['src/main.tsx'],
  bundle: true,
  outfile: `${out}/app.js`,
  format: 'iife', // classic script: works from file:// inside the Android WebView
  target: 'es2020',
  jsx: 'automatic',
  minify: !watch,
  sourcemap: watch ? 'inline' : false,
  legalComments: 'none',
  define: { 'process.env.NODE_ENV': watch ? '"development"' : '"production"' },
  loader: { '.png': 'file' },
  logLevel: 'info',
}

const copyStatic = () => {
  cpSync('index.html', `${out}/index.html`)
  if (existsSync('public')) cpSync('public', out, { recursive: true })
}

if (watch) {
  const ctx = await esbuild.context(opts)
  await ctx.watch()
  copyStatic()
  console.log('watching…')
} else {
  await esbuild.build(opts)
  copyStatic()
  console.log('built →', out)
}
