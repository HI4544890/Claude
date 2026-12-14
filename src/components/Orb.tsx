import { useEffect, useRef, useState } from 'react'
import type { OrbMode } from '../lib/types'

/*
 * The orb: same GLSL as the web version (noise-displaced icosphere with an
 * iridescent violet→magenta→ice palette), drawn with raw WebGL so the APK does
 * not need three.js.
 */

const VERT = `
attribute vec3 aPos;
uniform mat4 uMVP;
uniform mat3 uNormalMat;
uniform float uTime;
uniform float uAmp;
uniform float uSpeed;
varying vec3 vNormal;
varying vec3 vPos;
varying float vNoise;

vec4 permute(vec4 x){return mod(((x*34.0)+1.0)*x,289.0);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0);
  const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy));
  vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);
  vec3 l=1.0-g;
  vec3 i1=min(g.xyz,l.zxy);
  vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+1.0*C.xxx;
  vec3 x2=x0-i2+2.0*C.xxx;
  vec3 x3=x0-1.+3.0*C.xxx;
  i=mod(i,289.0);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=1.0/7.0;
  vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z);
  vec4 x_=floor(j*ns.z);
  vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy;
  vec4 y=y_*ns.x+ns.yyyy;
  vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);
  vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0;
  vec4 s1=floor(b1)*2.0+1.0;
  vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;
  vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x);
  vec3 p1=vec3(a0.zw,h.y);
  vec3 p2=vec3(a1.xy,h.z);
  vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);
  m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}

void main(){
  vec3 nrm = aPos;
  float t = uTime * uSpeed;
  float n = snoise(nrm * 1.6 + vec3(t * 0.6));
  float n2 = snoise(nrm * 4.2 - vec3(t * 0.9)) * 0.35;
  vNoise = n + n2;
  vec3 displaced = aPos * 1.15 + nrm * (vNoise * uAmp);
  vPos = displaced;
  vNormal = normalize(uNormalMat * nrm);
  gl_Position = uMVP * vec4(displaced, 1.0);
}
`

const FRAG = `
precision highp float;
uniform float uTime;
uniform float uEnergy;
varying vec3 vNormal;
varying vec3 vPos;
varying float vNoise;

vec3 palette(float t){
  vec3 a = vec3(0.42, 0.20, 0.85);
  vec3 b = vec3(0.85, 0.30, 0.90);
  vec3 c = vec3(0.95, 0.45, 0.75);
  vec3 d = vec3(0.45, 0.55, 1.00);
  float k = fract(t) * 4.0;
  if (k < 1.0) return mix(a, b, k);
  if (k < 2.0) return mix(b, c, k - 1.0);
  if (k < 3.0) return mix(c, d, k - 2.0);
  return mix(d, a, k - 3.0);
}

void main(){
  vec3 viewDir = vec3(0.0, 0.0, 1.0);
  float fres = pow(1.0 - abs(dot(normalize(vNormal), viewDir)), 2.2);
  float hue = vNoise * 0.28 + vPos.y * 0.35 + uTime * 0.05;
  vec3 iridescent = palette(hue);
  vec3 base = palette(hue + 0.13) * 0.35;
  vec3 rim = vec3(0.98, 0.72, 1.0) * fres * (1.1 + uEnergy * 0.9);
  float sparkle = smoothstep(0.75, 1.0, sin(vNoise * 14.0 + uTime * 2.0) * 0.5 + 0.5) * 0.5;
  vec3 col = base + iridescent * (0.55 + fres * 0.8) + rim + sparkle * vec3(0.9, 0.6, 1.0);
  col *= 0.85 + uEnergy * 0.45;
  gl_FragColor = vec4(col, 1.0);
}
`

/* ---------- tiny matrix helpers (column-major) ---------- */
function perspective(fovy: number, aspect: number, near: number, far: number) {
  const f = 1 / Math.tan(fovy / 2)
  const nf = 1 / (near - far)
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0])
}
function rotXY(ax: number, ay: number, s: number, tz: number) {
  // model = T(0,0,tz) * Ry(ay) * Rx(ax) * S(s)
  const cx = Math.cos(ax), sx = Math.sin(ax), cy = Math.cos(ay), sy = Math.sin(ay)
  const r00 = cy, r01 = sy * sx, r02 = sy * cx
  const r10 = 0, r11 = cx, r12 = -sx
  const r20 = -sy, r21 = cy * sx, r22 = cy * cx
  // column-major 4x4 of R*S with translation
  const m = new Float32Array([
    r00 * s, r10 * s, r20 * s, 0,
    r01 * s, r11 * s, r21 * s, 0,
    r02 * s, r12 * s, r22 * s, 0,
    0, 0, tz, 1,
  ])
  return { m, r: new Float32Array([r00, r10, r20, r01, r11, r21, r02, r12, r22]) }
}
function mul(a: Float32Array, b: Float32Array) {
  const o = new Float32Array(16)
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]
      o[c * 4 + r] = s
    }
  return o
}

/* UV sphere — vertex positions are also normals (unit sphere). */
function sphere(seg: number, ring: number) {
  const pos: number[] = []
  const idx: number[] = []
  for (let y = 0; y <= ring; y++) {
    const v = y / ring
    const th = v * Math.PI
    for (let x = 0; x <= seg; x++) {
      const u = x / seg
      const ph = u * Math.PI * 2
      pos.push(Math.cos(ph) * Math.sin(th), Math.cos(th), Math.sin(ph) * Math.sin(th))
    }
  }
  for (let y = 0; y < ring; y++)
    for (let x = 0; x < seg; x++) {
      const a = y * (seg + 1) + x
      const b = a + seg + 1
      idx.push(a, b, a + 1, b, b + 1, a + 1)
    }
  return { pos: new Float32Array(pos), idx: new Uint16Array(idx) }
}

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const s = gl.createShader(type)!
  gl.shaderSource(s, src)
  gl.compileShader(s)
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader')
  return s
}

interface OrbProps {
  mode?: OrbMode
  size?: number
  energy?: number
  className?: string
}

function CssOrb({ size }: { size: number }) {
  return <div className="orb-css" style={{ width: size, height: size }} aria-hidden="true" />
}

export default function Orb({ mode = 'idle', size = 260, energy = 0, className }: OrbProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [failed, setFailed] = useState(false)
  const modeRef = useRef(mode)
  const energyRef = useRef(energy)
  modeRef.current = mode
  energyRef.current = energy

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let gl: WebGLRenderingContext | null = null
    try {
      gl = (canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: false }) as WebGLRenderingContext) || null
    } catch {
      gl = null
    }
    if (!gl) {
      setFailed(true)
      return
    }
    const g = gl
    let program: WebGLProgram
    try {
      program = g.createProgram()!
      g.attachShader(program, compile(g, g.VERTEX_SHADER, VERT))
      g.attachShader(program, compile(g, g.FRAGMENT_SHADER, FRAG))
      g.linkProgram(program)
      if (!g.getProgramParameter(program, g.LINK_STATUS)) throw new Error('link')
    } catch {
      setFailed(true)
      return
    }
    g.useProgram(program)
    const geo = sphere(64, 40)
    const vbo = g.createBuffer()
    g.bindBuffer(g.ARRAY_BUFFER, vbo)
    g.bufferData(g.ARRAY_BUFFER, geo.pos, g.STATIC_DRAW)
    const ibo = g.createBuffer()
    g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, ibo)
    g.bufferData(g.ELEMENT_ARRAY_BUFFER, geo.idx, g.STATIC_DRAW)
    const aPos = g.getAttribLocation(program, 'aPos')
    g.enableVertexAttribArray(aPos)
    g.vertexAttribPointer(aPos, 3, g.FLOAT, false, 0, 0)
    const U = (n: string) => g.getUniformLocation(program, n)
    const uMVP = U('uMVP'), uNormalMat = U('uNormalMat'), uTime = U('uTime'), uAmp = U('uAmp'), uSpeed = U('uSpeed'), uEnergy = U('uEnergy')
    g.enable(g.DEPTH_TEST)
    g.clearColor(0, 0, 0, 0)

    const proj = perspective((38 * Math.PI) / 180, 1, 0.1, 100)
    let raf = 0
    let smoothEnergy = 0
    let amp = 0.12
    let speed = 0.4
    const start = performance.now()

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = canvas.clientWidth || size
      const h = canvas.clientHeight || size
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      g.viewport(0, 0, canvas.width, canvas.height)
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)

    const frame = () => {
      raf = requestAnimationFrame(frame)
      const t = reduced ? 0 : (performance.now() - start) / 1000
      const m = modeRef.current
      const e = energyRef.current
      const target = m === 'thinking' ? 0.3 : m === 'listening' ? 0.22 : m === 'speaking' ? 0.26 : 0.12
      const sp = m === 'idle' ? 0.35 : 0.8
      smoothEnergy += ((m === 'idle' ? 0 : 1) + e * 2 - smoothEnergy) * 0.06
      amp += (target + e * 0.25 - amp) * 0.05
      speed += (sp - speed) * 0.05
      const ay = reduced ? 0 : t * 0.18
      const ax = reduced ? 0 : Math.sin(t * 0.22) * 0.16
      const breathe = 1 + (reduced ? 0 : Math.sin(t * 1.1) * 0.02) + smoothEnergy * 0.05
      // sphere sits 4.2 units in front of the camera, like the original scene
      const { m: model, r } = rotXY(ax, ay, 0.92 * breathe, -4.2)
      const mvp = mul(proj, model)
      g.uniformMatrix4fv(uMVP, false, mvp)
      g.uniformMatrix3fv(uNormalMat, false, r)
      g.uniform1f(uTime, t)
      g.uniform1f(uAmp, amp)
      g.uniform1f(uSpeed, speed)
      g.uniform1f(uEnergy, Math.min(smoothEnergy, 2.2))
      g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT)
      g.drawElements(g.TRIANGLES, geo.idx.length, g.UNSIGNED_SHORT, 0)
    }
    frame()

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      g.deleteBuffer(vbo)
      g.deleteBuffer(ibo)
      g.deleteProgram(program)
      const lose = g.getExtension('WEBGL_lose_context')
      lose?.loseContext()
    }
  }, [size])

  if (failed) return <CssOrb size={size} />
  return (
    <div className={className} style={{ width: size, height: size, position: 'relative' }} aria-hidden="true">
      <div className="orb-halo" />
      <canvas ref={ref} className="orb-canvas" />
    </div>
  )
}
