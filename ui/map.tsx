import { useEffect, useMemo, useRef, useState } from 'react'
import { Maximize2, Minus, Pause, Play, Plus } from 'lucide-react'
import type { Sample } from '../app/core'
import { Sheet, useWidth } from './base'
import { useApp } from './context'
import { num, t, timed } from './text'
import { decode, draw, fit, needed, project, type Tile, type View } from './tiles'

const store = new Map<string, Tile>()
export type Tint = 'route' | 'hr' | 'speed'
const ramp = { dark: ['#33486b', '#41608f', '#679bdc', '#8fc3ff', '#ffb874', '#ff8a84'], light: ['#9dc1ec', '#6aa1e0', '#3b81d1', '#1a5aa8', '#c2660c', '#c22f39'] }
const middle = (points: Sample[], key: 'hr' | 'speed') => { const v = points.map(p => p[key] ?? 0).filter(x => x > 0).sort((a, b) => a - b); return { low: v[Math.floor(v.length * 0.05)] ?? 0, high: v[Math.floor(v.length * 0.95)] ?? 1 } }
export const hasPath = (points: Sample[] | undefined) => !!points && points.filter(p => p.x != null && p.y != null && (p.x || p.y)).length > 5

function Canvas({ points, picked, full, tint, streets }: { points: Sample[]; picked?: number; full?: boolean; tint: Tint; streets: boolean }) {
  const { puls, mode } = useApp(), [box, width] = useWidth<HTMLDivElement>(), canvas = useRef<HTMLCanvasElement>(null), frame = useRef<HTMLDivElement | null>(null)
  const [height, tall] = useState(0), [view, look] = useState<View>(), [loaded, bump] = useState(0), [trouble, warn] = useState(false)
  const route = useMemo(() => points.flatMap((p, i) => (p.x != null && p.y != null && (p.x || p.y) ? [{ ...project(p.x, p.y), i, p }] : [])), [points])
  const key = tint === 'hr' ? 'hr' : 'speed', limits = useMemo(() => middle(points, key), [points, key])
  const first = useMemo(() => (width && height ? fit(route, width, height, full ? 40 : 24) : undefined), [route, width, height, full]), now = view ?? first
  useEffect(() => { if (frame.current) tall(frame.current.clientHeight) }, [width])
  useEffect(() => {
    if (!now || !streets || !width || !height) return
    const missing = needed(now, width, height).filter(k => !store.has(k))
    if (!missing.length) return
    const stop = new AbortController(), timer = setTimeout(async () => {
      const found = await puls.host.tiles(missing, stop.signal).catch(() => new Map<string, Uint8Array>())
      if (stop.signal.aborted) return
      for (const [k, b] of found) { try { store.set(k, decode(b)) } catch { /* Skip an unreadable tile. */ } }
      while (store.size > 90) store.delete(store.keys().next().value!)
      warn(!found.size)
      if (found.size) bump(n => n + 1)
    }, view ? 260 : 0)
    return () => { stop.abort(); clearTimeout(timer) }
  }, [now, streets, width, height, puls, view])
  useEffect(() => {
    const c = canvas.current, ctx = c?.getContext('2d')
    if (!c || !ctx || !now || !width || !height) return
    const ratio = Math.min(3, window.devicePixelRatio || 1), scale = 256 * 2 ** now.zoom
    if (c.width !== Math.round(width * ratio) || c.height !== Math.round(height * ratio)) { c.width = Math.round(width * ratio); c.height = Math.round(height * ratio) }
    draw(ctx, streets ? store : new Map(), now, width, height, ratio, mode)
    const at = (p: { x: number; y: number }) => [width / 2 + (p.x - now.x) * scale, height / 2 + (p.y - now.y) * scale] as const
    const colors = ramp[mode], { low, high } = limits
    ctx.lineJoin = ctx.lineCap = 'round'
    const stroke = (color: string, size: number, part: typeof route) => { ctx.beginPath(); part.forEach((r, i) => { const [x, y] = at(r); if (i && !r.p.gap) ctx.lineTo(x, y); else ctx.moveTo(x, y) }); ctx.strokeStyle = color; ctx.lineWidth = size; ctx.stroke() }
    stroke(mode === 'dark' ? 'rgba(6,12,22,.75)' : 'rgba(255,255,255,.9)', 8, route)
    if (tint === 'route') stroke(mode === 'dark' ? '#ffb874' : '#c2660c', 4.5, route)
    else for (let i = 1; i < route.length; i++) { const v = route[i].p[key]; stroke(v ? colors[Math.max(0, Math.min(5, Math.floor(((v - low) / Math.max(1e-6, high - low)) * 6)))] : '#8593aa', 4.5, route.slice(i - 1, i + 1)) }
    const dot = (r: { x: number; y: number }, fill: string, size: number) => { const [x, y] = at(r); ctx.beginPath(); ctx.arc(x, y, size, 0, 7); ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = mode === 'dark' ? '#0a111f' : '#fff'; ctx.stroke() }
    if (route.length) { dot(route.at(-1)!, mode === 'dark' ? '#f2f6fd' : '#0d1b2e', 6); dot(route[0], mode === 'dark' ? '#5fe3c8' : '#087a66', 7) }
    if (picked != null) { const r = route.find(x => x.i >= picked) ?? route.at(-1); if (r) dot(r, '#fff', 8) }
  }, [now, width, height, loaded, streets, tint, key, limits, picked, route, mode])
  const fingers = useRef(new Map<number, { x: number; y: number }>())
  const zoom = (by: number, x = width / 2, y = height / 2) => { if (!now) return; const next = Math.max(8, Math.min(17.5, now.zoom + by)), a = 256 * 2 ** now.zoom, b = 256 * 2 ** next; look({ zoom: next, x: now.x + (x - width / 2) * (1 / a - 1 / b), y: now.y + (y - height / 2) * (1 / a - 1 / b) }) }
  const place = (e: React.PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
  const drag = full ? {
    onPointerDown: (e: React.PointerEvent) => { e.currentTarget.setPointerCapture(e.pointerId); fingers.current.set(e.pointerId, place(e)) },
    onPointerMove: (e: React.PointerEvent) => {
      const old = fingers.current.get(e.pointerId)
      if (!old || !now) return
      const p = place(e), scale = 256 * 2 ** now.zoom, other = [...fingers.current].find(f => f[0] !== e.pointerId)?.[1]
      fingers.current.set(e.pointerId, p)
      if (other) { const before = Math.hypot(old.x - other.x, old.y - other.y), after = Math.hypot(p.x - other.x, p.y - other.y); if (before > 10 && after > 10) zoom(Math.log2(after / before), (p.x + other.x) / 2, (p.y + other.y) / 2) }
      else look({ ...now, x: now.x - (p.x - old.x) / scale, y: now.y - (p.y - old.y) / scale })
    },
    onPointerUp: (e: React.PointerEvent) => { fingers.current.delete(e.pointerId) }, onPointerCancel: (e: React.PointerEvent) => { fingers.current.delete(e.pointerId) },
    onWheel: (e: React.WheelEvent) => { const r = e.currentTarget.getBoundingClientRect(); zoom(-e.deltaY / 300, e.clientX - r.left, e.clientY - r.top) },
  } : {}
  return <div className={'map' + (full ? ' full' : '')} ref={node => { frame.current = node; box(node) }}>
    <canvas ref={canvas} role="img" aria-label={t('Kaart van je route')} {...drag} />
    {full && <div className="zoom"><button type="button" aria-label={t('Inzoomen')} onClick={() => zoom(1)}><Plus size={20} /></button><button type="button" aria-label={t('Uitzoomen')} onClick={() => zoom(-1)}><Minus size={20} /></button></div>}
    {streets && <span className="credit">{trouble ? t('kaart niet bereikbaar') + ' · ' : ''}<a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a></span>}
  </div>
}
// The route, small at first. Streets only load when you ask for them.
export function RouteMap({ points, picked, onPick, run, km }: { points: Sample[]; picked?: number; onPick: (i: number | undefined) => void; run: boolean; km?: number[] }) {
  const { state, puls, mode } = useApp(), [open, show] = useState(false), [tint, color] = useState<Tint>('route'), [playing, play] = useState(false), streets = state.saved.pref.ui?.streets === true, heart = points.some(p => p.hr), at = picked ?? 0, step = useRef(at)
  useEffect(() => { step.current = at })
  useEffect(() => {
    if (!playing) return
    const every = Math.max(1, Math.round(points.length / 600)), timer = setInterval(() => { const next = step.current + every; if (next >= points.length) { play(false); onPick(points.length - 1) } else onPick(next) }, 50)
    return () => clearInterval(timer)
  }, [playing, points, onPick])
  const fast = (v: number) => (run ? timed(3600 / v) + '/km' : num(v, 1) + ' km/' + t('u')), key = tint === 'hr' ? 'hr' : 'speed', { low, high } = middle(points, key), here = points[at]
  const now = [km && num(km[at], 2) + ' km', here?.speed && here.speed > 1 ? fast(here.speed) : undefined, here?.hr ? num(here.hr) + ' bpm' : undefined, here?.power ? num(here.power) + ' W' : undefined, here?.alt != null ? num(here.alt) + ' m' : undefined].filter(Boolean)
  const toggle = () => void puls.setPref({ ui: { ...state.saved.pref.ui, streets: !streets } })
  return <>
    <Canvas points={points} picked={picked} tint={tint} streets={streets} />
    <div className="row wrap" style={{ gap: 8 }}><button type="button" className="btn" onClick={() => show(true)}><Maximize2 size={18} />{t('Open kaart')}</button><button type="button" className="btn" onClick={toggle}>{streets ? t('Zonder straten') : t('Toon straten')}</button></div>
    {!streets && <small>{t('De straten komen van OpenFreeMap. Dat ziet dan welk gebied je opvraagt, nooit je route.')}</small>}
    {open && <Sheet title={t('Kaart')} onClose={() => { show(false); play(false) }}><div className="stack">
      <Canvas full points={points} picked={picked} tint={tint} streets={streets} />
      <div className="row"><button type="button" className="btn" aria-label={playing ? t('Pauze') : t('Speel je route af')} onClick={() => { if (!playing && at >= points.length - 2) onPick(0); play(!playing) }}>{playing ? <Pause size={18} /> : <Play size={18} />}</button><input type="range" aria-label={t('Plaats op je route')} min={0} max={points.length - 1} value={at} onChange={e => { play(false); onPick(Number(e.target.value)) }} /></div>
      <p className="readout strong" aria-live="off">{now.join(' · ')}</p>
      <div className="chips">{([['route', t('Route')], ...(heart ? [['hr', t('Hartslag')]] : []), ['speed', run ? t('Tempo') : t('Snelheid')]] as [Tint, string][]).map(([id, name]) => <button key={id} type="button" className="chip" aria-pressed={tint === id} onClick={() => color(id)}>{name}</button>)}<button type="button" className="chip" aria-pressed={streets} onClick={toggle}>{t('Straten')}</button></div>
      {tint !== 'route' && <div className="row small muted" style={{ gap: 8 }}><span>{tint === 'hr' ? num(low) : fast(low)}</span><span aria-hidden="true" style={{ display: 'flex', flex: 1, gap: 2, height: 8 }}>{ramp[mode].map(c => <i key={c} style={{ flex: 1, background: c, borderRadius: 2 }} />)}</span><span>{tint === 'hr' ? num(high) + ' bpm' : fast(high)}</span></div>}
    </div></Sheet>}
  </>
}
