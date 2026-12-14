// Standalone version of the NEXUS mark (same geometry as src/components/ui.tsx → Logo).
export const logoSvg = ({ bleed = false, size = 512 } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">
<defs>
  <linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ec4899"/><stop offset="0.5" stop-color="#d946ef"/><stop offset="1" stop-color="#8b5cf6"/></linearGradient>
  <radialGradient id="c" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="#fae8ff"/><stop offset="0.35" stop-color="#f0abfc"/><stop offset="0.8" stop-color="#7e22ce"/><stop offset="1" stop-color="#3b0764"/></radialGradient>
  <filter id="f" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>
${bleed
  ? `<rect width="64" height="64" fill="url(#g)"/><g transform="translate(32 32) scale(0.7) translate(-32 -32)">`
  : `<rect x="2" y="2" width="60" height="60" rx="18" fill="url(#g)"/><rect x="2.75" y="2.75" width="58.5" height="58.5" rx="17.3" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="1.2"/><g>`}
  <ellipse cx="32" cy="32" rx="22" ry="8.5" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="1.8" transform="rotate(-22 32 32)"/>
  <circle cx="32" cy="32" r="13" fill="url(#c)" filter="url(#f)"/>
  <circle cx="28" cy="27" r="3.4" fill="rgba(255,255,255,0.8)"/>
  <circle cx="51.5" cy="22.5" r="2.6" fill="#fdf4ff" filter="url(#f)"/>
</g></svg>`
