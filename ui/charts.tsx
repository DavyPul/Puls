import { useId, useMemo, useState, type ReactNode } from 'react'
import type { Sample } from '../app/core'
import type { SleepTimeline } from '../app/sleep-timeline'
import type { Reading } from '../health/normal'
import { clamp, quantile, real } from '../health/stats'
import { Plot } from './base'
import { at, num, span, t } from './text'

// ------------------------------------------------------------- Body Battery
// An athletics track: a full lap is 100 points. Start and finish are bottom
// right, and the lap runs the way athletes run it.
const bend = Math.PI * 66, lap = 440 + 2 * bend
const lane = (d = 0) => `M282 ${142 + d}H296A${66 + d} ${66 + d} 0 0 0 296 ${10 - d}H76A${66 + d} ${66 + d} 0 0 0 76 ${142 + d}H282`
export function onTrack(share: number) {
  let s = clamp(share, 0, 1) * lap
  if (s < 14) return { x: 282 + s, y: 142 }
  s -= 14
  if (s < bend) return { x: 296 + 66 * Math.sin(s / 66), y: 76 + 66 * Math.cos(s / 66) }
  s -= bend
  if (s < 220) return { x: 296 - s, y: 10 }
  s -= 220
  if (s < bend) return { x: 76 - 66 * Math.sin(s / 66), y: 76 - 66 * Math.cos(s / 66) }
  return { x: 76 + s - bend, y: 142 }
}
export function Track({ value, wake, low, children }: { value?: number; wake?: number; low?: boolean; children: ReactNode }) {
  const color = low ? 'var(--bad)' : 'var(--energy)', part = (v: number) => `${(clamp(v, 0, 100) / 100) * lap} ${lap}`
  const dot = value == null ? undefined : onTrack(value / 100)
  return <>
    <svg viewBox="0 -2 372 156" fill="none" aria-hidden="true">
      <path d={lane()} stroke="var(--raised)" strokeWidth="19" />
      {wake != null && value != null && wake > value && <path d={lane()} stroke={color} strokeOpacity=".34" strokeWidth="19" strokeDasharray={part(wake)} />}
      {value != null && value > 0 && <path d={lane()} stroke={color} strokeWidth="19" strokeDasharray={part(value)} />}
      {[-3.2, 3.2].map(d => <path key={d} d={lane(d)} stroke="var(--bg)" strokeOpacity=".34" strokeWidth="1" />)}
      {[0.25, 0.5, 0.75].map(q => <path key={q} d={lane()} stroke="var(--bg)" strokeWidth="19" strokeDasharray={`2 ${lap}`} strokeDashoffset={-q * lap} />)}
      <path d="M282 131V154" stroke="var(--text)" strokeWidth="3" />
      {dot && <circle cx={dot.x} cy={dot.y} r="12" fill={color} stroke="var(--bg)" strokeWidth="5" />}
    </svg>
    <span className="inside">{children}</span>
  </>
}

// ---------------------------------------------------------------- normal range
export function Range({ label, reading, value, unit, note, color, onClick }: { label: string; reading: Reading; value: string; unit?: string; note?: string; color?: string; onClick?: () => void }) {
  const say = { worse: t('slechter dan normaal'), usual: t('normaal'), better: t('beter dan normaal'), unknown: reading.value == null ? t('geen meting') : t('nog geen vergelijking') }[reading.side]
  const body = <>
    <span className="tight" style={{ gap: 0 }}><span className="cut">{label}</span>{note && <small className="cut">{note}</small>}</span>
    <span className="bar" aria-hidden="true"><i /><i /><i />{reading.place != null && <b style={{ left: reading.place * 100 + '%', ['--dot' as string]: color }} />}</span>
    <span className="value">{value}{unit && value !== '–' && <small> {unit}</small>}<span className="sr">, {say}</span></span>
  </>
  return onClick ? <button type="button" className="range" data-side={reading.side} onClick={onClick}>{body}</button> : <div className="range" data-side={reading.side}>{body}</div>
}
export const RangeHead = () => <div className="range-head" aria-hidden="true"><b /><span><i>{t('slechter')}</i><i>{t('beter')}</i></span><b /></div>

// ----------------------------------------------------------------------- bars
export type Bar = { key: string; label: string; value?: number; text?: string; on?: boolean; dashed?: [low: number, high: number]; name?: string }
export function Bars({ items, height = 74, color = 'var(--train)', dim, line, label, onPick, all }: { items: Bar[]; label?: string; height?: number; color?: string; dim?: string; line?: number; onPick?: (key: string) => void; all?: boolean }) {
  const top = Math.max(1, line ?? 0, ...items.map(b => Math.max(b.value ?? 0, b.dashed?.[1] ?? 0)))
  const size = (v: number) => Math.max(3, (v / top) * height)
  return <div style={{ position: 'relative' }}>
    {line != null && line > 0 && <div aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, bottom: 26 + size(line), borderTop: '1.5px dashed var(--sub)', opacity: .7 }} />}
    <div className="bars" role={onPick ? 'group' : 'list'} aria-label={label}>
      {items.map(b => {
        const inner = <>
          <small aria-hidden="true" style={{ minHeight: 18, fontWeight: 600, color: 'var(--text)', whiteSpace: 'nowrap' }}>{all || b.on || b.text ? b.text : ''}</small>
          {b.dashed && b.dashed[1] > 0 ? <span className="pillar" aria-hidden="true" style={{ height: Math.max(16, size(b.dashed[1])), border: '1.5px dashed ' + color, borderRadius: 6, display: 'flex', alignItems: 'flex-end' }}>
            {b.value ? <i style={{ width: '100%', height: Math.min(100, (b.value / Math.max(b.dashed[1], b.value)) * 100) + '%', background: color, borderRadius: 4 }} /> : null}</span>
            : <span className="pillar" aria-hidden="true" style={{ height: b.value ? size(b.value) : 3, background: b.value ? (dim && !b.on ? dim : color) : 'var(--line)' }} />}
          <small aria-hidden="true">{b.label}</small>
        </>
        return onPick ? <button key={b.key} type="button" data-on={b.on} aria-label={b.name ?? b.label + ': ' + (b.text ?? num(b.value))} onClick={() => onPick(b.key)}>{inner}</button>
          : <div key={b.key} role="listitem" data-on={b.on} aria-label={b.name ?? b.label + ': ' + (b.text ?? num(b.value))}>{inner}</div>
      })}
    </div>
  </div>
}

// ----------------------------------------------------------------------- lines
export const nice = (low: number, high: number, count = 4) => {
  const width = Math.max(1e-9, high - low), raw = width / count, unit = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].find(m => m * unit >= raw)! * unit
  const from = Math.floor(low / step + 1e-9) * step, out: number[] = []
  for (let v = from; v <= high + step * 0.999; v += step) out.push(Math.round(v * 1e6) / 1e6)
  return out
}
const path = (points: ([number, number] | undefined)[]) => {
  let d = '', open = false
  for (const p of points) {
    if (!p) { open = false; continue }
    d += (open ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)
    open = true
  }
  return d
}
export type LinePoint = { label: string; value?: number; raw?: number }
export function Line({ points, band, color, format, label, height = 210, ticks, invert, second }: { points: LinePoint[]; band?: { low: number; high: number }; color: string; format: (v: number) => string; label: string; height?: number; ticks: { i: number; text: string }[]; invert?: boolean; second?: { values: (number | undefined)[]; color: string; name: string; own: string } }) {
  const [pick, set] = useState<number>()
  const all = real([...points.flatMap(p => [p.value, p.raw]), band?.low, band?.high, ...(second?.values ?? [])])
  if (all.length < 1) return <p className="muted">{t('Nog geen metingen in deze periode.')}</p>
  const low = Math.min(...all), high = Math.max(...all), pad = Math.max((high - low) * 0.08, Math.abs(high) * 0.01, 1e-6)
  const grid = nice(low - pad, high + pad), bottom = grid[0], top = grid.at(-1)!
  const left = Math.max(34, 8 * Math.max(...grid.map(g => format(g).length)) + 6), foot = 26
  const chosen = pick == null ? points.findLastIndex(p => p.value != null || p.raw != null) : pick, c = points[chosen]
  return <div className="tight">
    <div className="readout" aria-live="polite">{c && <><b style={{ color: 'var(--text)' }}>{format((pick != null ? c.raw ?? c.value : c.value ?? c.raw) ?? NaN)}</b> {c.label}{pick != null && c.value != null && c.raw != null ? ', ' + t('gemiddeld {v}', { v: format(c.value) }) : ''}{second && second.values[chosen] != null ? ' · ' + second.name + ' ' + format(second.values[chosen]!) : ''}</>}</div>
    <Plot height={height} label={label} onMove={(x, w) => set(x == null ? undefined : clamp(Math.round(((x - left) / Math.max(1, w - left - 8)) * (points.length - 1)), 0, points.length - 1))}>{width => {
      const inner = width - left - 8, tall = height - foot - 8
      const x = (i: number) => left + (points.length < 2 ? inner / 2 : (i / (points.length - 1)) * inner), y = (v: number) => 8 + (invert ? (v - bottom) / (top - bottom) : 1 - (v - bottom) / (top - bottom)) * tall
      const main = points.map((p, i): [number, number] | undefined => (p.value == null ? undefined : [x(i), y(p.value)]))
      return <>
        {band && <rect x={left} width={inner} y={Math.min(y(band.high), y(band.low))} height={Math.max(2, Math.abs(y(band.low) - y(band.high)))} fill="var(--band)" opacity=".34" rx="4" />}
        {grid.map(g => <g key={g}><line className="grid" x1={left} x2={width - 8} y1={y(g)} y2={y(g)} /><text x={left - 8} y={y(g) + 4} textAnchor="end">{format(g)}</text></g>)}
        {ticks.map(k => <text key={k.i} x={k.i === 0 ? left : x(k.i)} y={height - 6} textAnchor={k.i === 0 ? 'start' : k.i === points.length - 1 ? 'end' : 'middle'}>{k.text}</text>)}
        {points.map((p, i) => p.raw != null && points.length <= 100 && <circle key={i} cx={x(i)} cy={y(p.raw)} r="1.8" fill={color} opacity=".45" />)}
        {second && <path d={path(second.values.map((v, i) => (v == null ? undefined : [x(i), y(v)])))} fill="none" stroke={second.color} strokeWidth="2" strokeLinejoin="round" />}
        <path d={path(main)} fill="none" stroke={color} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
        {c && (c.value ?? c.raw) != null && <>
          {pick != null && <line x1={x(chosen)} x2={x(chosen)} y1={8} y2={8 + tall} stroke="var(--sub)" strokeWidth="1" />}
          <circle cx={x(chosen)} cy={y((pick != null ? c.value ?? c.raw : c.value ?? c.raw)!)} r="5.5" fill={color} stroke="var(--card)" strokeWidth="2.5" />
        </>}
      </>
    }}</Plot>
    {second && <div className="legend"><span><i style={{ background: color }} />{second.own}</span><span><i style={{ background: second.color }} />{second.name}</span></div>}
  </div>
}
export function Spark({ values, color, band }: { values: (number | undefined)[]; color: string; band?: { low: number; high: number } }) {
  const xs = real(values)
  if (xs.length < 2) return <svg width="86" height="30" aria-hidden="true" />
  const low = Math.min(...xs, band?.low ?? Infinity), high = Math.max(...xs, band?.high ?? -Infinity), y = (v: number) => 27 - ((v - low) / Math.max(1e-9, high - low)) * 24
  return <svg className="spark" width="86" height="30" aria-hidden="true">
    {band && <rect x="0" width="86" y={y(band.high)} height={Math.max(1, y(band.low) - y(band.high))} fill="var(--band)" opacity=".3" rx="3" />}
    <path d={path(values.map((v, i) => (v == null ? undefined : [2 + (i / (values.length - 1)) * 82, y(v)])))} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />
  </svg>
}

// ----------------------------------------------------------------------- nights
const lanes = ['awake', 'rem', 'light', 'deep'] as const
export const stageColor = { awake: 'var(--text)', rem: 'color-mix(in srgb,var(--sleep) 72%,var(--card))', light: 'color-mix(in srgb,var(--sleep) 42%,var(--card))', deep: 'var(--sleep)', unknown: 'var(--line)' }
export const stageName = () => ({ awake: t('Wakker'), rem: t('REM'), light: t('Licht'), deep: t('Diep') })
export function Hypnogram({ timeline, clock }: { timeline: SleepTimeline; clock: (ms: number) => number }) {
  const parts = timeline.segments, from = parts[0].start, to = parts.at(-1)!.end, names = stageName()
  const first = clock(from), hours: number[] = []
  for (let m = Math.ceil(first / 60) * 60 - first; m < (to - from) / 60000; m += 60) hours.push(m)
  const every = hours.length > 6 ? 2 : 1
  return <Plot height={134} label={t('Verloop van je nacht')}>{width => {
    const left = 62, inner = width - left, x = (ms: number) => left + ((ms - from) / (to - from)) * inner
    return <>
      {lanes.map((k, i) => <g key={k}><text x="0" y={i * 27 + 16}>{names[k]}</text><line className="grid" x1={left} x2={width} y1={i * 27 + 12} y2={i * 27 + 12} /></g>)}
      {parts.map((p, i) => { const row = lanes.indexOf(p.stage as (typeof lanes)[number]); return row < 0 ? null : <rect key={i} x={x(p.start)} y={row * 27 + 3} width={Math.max(2, x(p.end) - x(p.start) - 1)} height="18" rx="3" fill={stageColor[p.stage]} /> })}
      {hours.filter((_, i) => i % every === 0).map(m => <text key={m} x={clamp(left + (m * 60000 / (to - from)) * inner, left + 14, width - 14)} y="126" textAnchor="middle">{at(first + m)}</text>)}
    </>
  }}</Plot>
}
export function StageBar({ parts }: { parts: { key: 'deep' | 'rem' | 'light' | 'awake'; minutes?: number }[] }) {
  const all = parts.reduce((s, p) => s + (p.minutes ?? 0), 0), names = stageName()
  if (!all) return null
  return <div aria-hidden="true" style={{ display: 'flex', gap: 2, height: 18, borderRadius: 9, overflow: 'hidden' }}>
    {parts.map(p => (p.minutes ? <i key={p.key} title={names[p.key]} style={{ flex: p.minutes, background: stageColor[p.key] }} /> : null))}
  </div>
}
export type NightRow = { key: string; label: string; from?: number; to?: number; text: string; on?: boolean; plan?: boolean }
// Bedtimes and wake times under each other, in minutes around midnight.
export function Rhythm({ rows, onPick }: { rows: NightRow[]; onPick?: (key: string) => void }) {
  const xs = real(rows.flatMap(r => [r.from, r.to]))
  if (!xs.length) return <p className="muted">{t('Nog geen nachten met slaaptijden.')}</p>
  const low = Math.floor(Math.min(...xs) / 60) * 60, high = Math.ceil(Math.max(...xs) / 60) * 60
  const step = high - low > 900 ? 180 : 120, lines: number[] = []
  for (let m = Math.ceil(low / step) * step; m <= high; m += step) lines.push(m)
  const height = rows.length * 27 + 22
  return <Plot height={height} label={rows.map(r => r.label + ' ' + r.text).join(', ')} onMove={onPick && undefined}>{width => {
    const left = 54, right = 64, inner = width - left - right, x = (m: number) => left + ((m - low) / (high - low)) * inner
    return <>
      {lines.map(m => <g key={m}><line className="grid" x1={x(m)} x2={x(m)} y1="18" y2={height} /><text x={x(m)} y="11" textAnchor="middle">{Math.floor((((m % 1440) + 1440) % 1440) / 60)} {t('u')}</text></g>)}
      {rows.map((r, i) => { const y = 24 + i * 27; return <g key={r.key} onClick={onPick && !r.plan ? () => onPick(r.key) : undefined} style={{ cursor: onPick && !r.plan ? 'pointer' : undefined }}>
        <rect x="0" y={y - 5} width={width} height="26" fill="transparent" />
        <text className={r.on ? 'on' : ''} x="0" y={y + 12}>{r.label}</text>
        {r.from != null && r.to != null && <rect x={x(r.from)} y={y} width={Math.max(4, x(r.to) - x(r.from))} height="15" rx="7.5" fill={r.plan ? 'none' : r.on ? 'var(--sleep)' : 'color-mix(in srgb,var(--sleep) 55%,var(--card))'} stroke={r.plan ? 'var(--sleep)' : 'none'} strokeWidth="1.5" strokeDasharray={r.plan ? '4 3' : undefined} />}
        <text className={r.on ? 'on' : ''} x={width} y={y + 12} textAnchor="end">{r.text}</text>
      </g> })}
    </>
  }}</Plot>
}

// ------------------------------------------------------------------ whole day
export type Span = { from: number; to: number; kind: 'sleep' | 'sport'; name?: string }
export function DayLine({ values, spans, color, low, high, label, format = num, mark, height = 176 }: { values: (number | null | undefined)[]; spans: Span[]; color: string; low?: number; high?: number; label: string; format?: (v: number) => string; mark?: { t: number; v: number; text: string }[]; height?: number }) {
  const [pick, set] = useState<number>(), id = useId().replace(/\W/g, ''), step = values.length ? 1440 / values.length : 10
  const xs = real(values)
  if (!xs.length) return <p className="muted">{t('Geen verloop voor deze dag.')}</p>
  const bottom = low ?? Math.floor(Math.min(...xs) / 20) * 20, top = high ?? Math.ceil(Math.max(...xs) / 20) * 20, middle = (bottom + top) / 2
  const chosen = pick == null ? undefined : values[pick]
  return <div className="tight">
    <div className="readout">{pick != null ? <><b style={{ color: 'var(--text)' }}>{chosen == null ? '–' : format(chosen)}</b> {t('om {time}', { time: at(pick * step) })}</> : ' '}</div>
    <Plot height={height} label={label} onMove={(x, w) => set(x == null ? undefined : clamp(Math.round(((x - 32) / Math.max(1, w - 40)) * (values.length - 1)), 0, values.length - 1))}>{width => {
      const left = 32, inner = width - left - 8, tall = height - 30, x = (m: number) => left + (m / 1440) * inner, y = (v: number) => 6 + (1 - (clamp(v, bottom, top) - bottom) / (top - bottom)) * tall
      const line = path(values.map((v, i) => (v == null ? undefined : [x(i * step), y(v)])))
      const last = values.findLastIndex(v => v != null), first = values.findIndex(v => v != null)
      return <>
        <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".28" /><stop offset="1" stopColor={color} stopOpacity=".04" /></linearGradient></defs>
        {spans.map((s, i) => <g key={i}><rect x={x(clamp(s.from, 0, 1440))} width={Math.max(3, x(clamp(s.to, 0, 1440)) - x(clamp(s.from, 0, 1440)))} y="6" height={tall} fill={s.kind === 'sleep' ? 'var(--night)' : 'color-mix(in srgb,var(--train) 20%,transparent)'} rx="4" /></g>)}
        {[top, middle, bottom].map(g => <g key={g}><line className="grid" x1={left} x2={width - 8} y1={y(g)} y2={y(g)} /><text x={left - 8} y={y(g) + 4} textAnchor="end">{num(g)}</text></g>)}
        {[0, 6, 12, 18, 24].map(h => <text key={h} x={clamp(x(h * 60), left + 8, width - 20)} y={height - 5} textAnchor="middle">{h} {t('u')}</text>)}
        {!line.slice(1).includes('M') && first >= 0 && <path d={line + `L${x(last * step).toFixed(1)} ${6 + tall}L${x(first * step).toFixed(1)} ${6 + tall}Z`} fill={`url(#${id})`} />}
        <path d={line} fill="none" stroke={color} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
        {mark?.map((m, i) => {
          // The value at waking sits on the rising side of the peak, the newest right of the line.
          const now = i === mark.length - 1 && mark.length > 1, before = !now && x(m.t) > left + 74, right = now && x(m.t) > width - 92
          return <g key={i}><circle cx={x(m.t)} cy={y(m.v)} r="5" fill={now ? color : 'var(--text)'} stroke="var(--card)" strokeWidth="2.5" /><text className="on" x={x(m.t) + (before || right ? -10 : 10)} y={y(m.v) + (before ? 4 : right ? -10 : 5)} textAnchor={before || right ? 'end' : 'start'}>{m.text}</text></g>
        })}
        {pick != null && <><line x1={x(pick * step)} x2={x(pick * step)} y1="6" y2={6 + tall} stroke="var(--sub)" />{chosen != null && <circle cx={x(pick * step)} cy={y(chosen)} r="5" fill={color} stroke="var(--card)" strokeWidth="2.5" />}</>}
      </>
    }}</Plot>
  </div>
}

// ----------------------------------------------------------------------- zones
export const zoneColors = ['var(--z1)', 'var(--z2)', 'var(--z3)', 'var(--z4)', 'var(--z5)']
export function Zones({ seconds, floors }: { seconds: number[]; floors?: number[] }) {
  const all = seconds.reduce((a, b) => a + b, 0)
  if (!all) return null
  return <div className="stack" style={{ gap: 10 }}>
    <div aria-hidden="true" style={{ display: 'flex', gap: 2, height: 16, borderRadius: 8, overflow: 'hidden' }}>{seconds.map((s, i) => (s > 0 ? <i key={i} style={{ flex: s, background: zoneColors[i], minWidth: 3 }} /> : null))}</div>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5,1fr)', gap: 4 }}>{seconds.map((s, i) => <div key={i}><b style={{ fontSize: 14 }}>{s ? span(s / 60) : '–'}</b><small style={{ display: 'flex', alignItems: 'center', gap: 5 }}><i aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 2, background: zoneColors[i] }} />{t('Zone {i}', { i: i + 1 })}</small>{floors && <small style={{ display: 'block' }}>{i < 4 ? floors[i] + '–' + (floors[i + 1] - 1) : floors[4] + '+'}</small>}</div>)}</div>
  </div>
}

// ----------------------------------------------------------- one training, traced
// `least` keeps a steady effort looking steady: a lane never zooms in further.
export type Lane = { key: string; name: string; color: string; values: (number | undefined)[]; format: (v: number) => string; invert?: boolean; area?: boolean; height?: number; least?: number }
export function smooth(values: (number | undefined)[], width: number) {
  if (width < 2) return values
  let sum = 0, n = 0
  const out: (number | undefined)[] = [], half = Math.floor(width / 2)
  for (let i = 0; i < values.length + half; i++) {
    const add = values[i], drop = values[i - 2 * half - 1]
    if (i < values.length && add != null) { sum += add; n++ }
    if (i - 2 * half - 1 >= 0 && drop != null) { sum -= drop; n-- }
    if (i >= half) out.push(values[i - half] == null || !n ? undefined : sum / n)
  }
  return out
}
// Lanes under each other on one distance axis, each with its own scale, never
// two scales in one picture. A finger or the pointer reads all lanes at once.
export function Traces({ lanes: list, axis, axisText, onPick, picked }: { lanes: Lane[]; axis: number[]; axisText: (v: number) => string; onPick?: (i: number | undefined) => void; picked?: number }) {
  const [own, set] = useState<number>(), pick = picked ?? own
  const shown = useMemo(() => list.map(l => {
    const xs = real(l.values), low = quantile(xs, 0.01) ?? 0, high = quantile(xs, 0.99) ?? 1, pad = Math.max((high - low) * 0.12, ((l.least ?? 0) - (high - low)) / 2, 1e-6)
    return { ...l, low: l.area ? low : low - pad, high: high + pad }
  }), [list])
  const total = shown.reduce((s, l) => s + (l.height ?? 78) + 12, 0) + 20, end = axis.at(-1) ?? 1
  const move = (x: number | undefined, w: number) => {
    let i: number | undefined
    if (x != null) {
      const target = clamp((x - 46) / Math.max(1, w - 54), 0, 1) * end
      let a = 0, b = axis.length - 1
      while (a < b) { const m = (a + b) >> 1; if (axis[m] < target) a = m + 1; else b = m }
      i = a
    }
    set(i)
    onPick?.(i)
  }
  const ticks = nice(0, end, 5).filter(v => v <= end + 1e-9)
  return <div className="tight">
    <div className="legend readout">{shown.map(l => <span key={l.key}><i style={{ background: l.color }} />{l.name}{pick != null && l.values[pick] != null ? <b style={{ color: 'var(--text)' }}> {l.format(l.values[pick]!)}</b> : null}</span>)}{pick != null && <span>{axisText(axis[pick])}</span>}</div>
    <Plot height={total} label={shown.map(l => l.name).join(', ')} onMove={move}>{width => {
      const left = 46, inner = width - left - 8, x = (v: number) => left + (v / end) * inner, every = Math.max(1, Math.floor(axis.length / (inner * 1.2)))
      let y0 = 4
      return <>
        {shown.map(l => {
          const tall = l.height ?? 78, base = y0
          y0 += tall + 12
          const y = (v: number) => base + (l.invert ? (clamp(v, l.low, l.high) - l.low) / (l.high - l.low) : 1 - (clamp(v, l.low, l.high) - l.low) / (l.high - l.low)) * tall
          const points = l.values.flatMap((v, i): ([number, number] | undefined)[] => (i % every && i !== l.values.length - 1 ? [] : [v == null ? undefined : [x(axis[i]), y(v)]])), d = path(points)
          const marks = l.area ? [l.high, l.low] : [l.high - (l.high - l.low) * 0.1, (l.high + l.low) / 2, l.low + (l.high - l.low) * 0.1]
          return <g key={l.key}>
            {marks.map((g, i) => <g key={i}><line className="grid" x1={left} x2={width - 8} y1={y(g)} y2={y(g)} /><text x={left - 8} y={y(g) + 4} textAnchor="end">{l.format(g)}</text></g>)}
            {l.area && points.some(Boolean) && <path d={d.replace(/M/g, 'L').replace('L', 'M') + `L${x(end).toFixed(1)} ${base + tall}L${left} ${base + tall}Z`} fill={l.color} opacity=".55" />}
            {!l.area && <path d={d} fill="none" stroke={l.color} strokeWidth="2" strokeLinejoin="round" />}
            {pick != null && l.values[pick] != null && <circle cx={x(axis[pick])} cy={y(l.values[pick]!)} r="4.5" fill={l.color} stroke="var(--card)" strokeWidth="2" />}
          </g>
        })}
        {pick != null && <line x1={x(axis[pick])} x2={x(axis[pick])} y1="4" y2={total - 20} stroke="var(--sub)" />}
        {ticks.map((v, i) => <text key={v} x={clamp(x(v), left + 6, width - 18)} y={total - 4} textAnchor="middle">{i === ticks.length - 1 ? axisText(v) : num(v)}</text>)}
      </>
    }}</Plot>
  </div>
}
export type Hill = { from: number; to: number; name: string }
export function Profile({ points, km, hills, picked, onPick }: { points: Sample[]; km: number[]; hills: Hill[]; picked?: number; onPick?: (i: number) => void }) {
  const data = points.flatMap((p, i) => (p.alt == null ? [] : [[km[i], p.alt] as const]))
  if (data.length < 3) return null
  const low = Math.min(...data.map(d => d[1])), high = Math.max(...data.map(d => d[1])), end = km.at(-1)!, ticks = nice(0, end, 4).filter(v => v <= end)
  return <Plot height={168} label={t('Hoogteprofiel van {low} tot {high} meter', { low: num(low), high: num(high) })}>{width => {
    const x = (v: number) => (v / end) * width, tall = 116, y = (v: number) => 24 + (1 - (v - low) / Math.max(12, high - low)) * tall
    const every = Math.max(1, Math.floor(data.length / width)), some = data.filter((_, i) => i % every === 0 || i === data.length - 1)
    const line = some.map(([k, a], i) => (i ? 'L' : 'M') + x(k).toFixed(1) + ' ' + y(a).toFixed(1)).join('')
    return <>
      <path d={line + `L${width} ${24 + tall}L0 ${24 + tall}Z`} fill="var(--grey)" opacity=".42" />
      <path d={line} fill="none" stroke="var(--muted)" strokeWidth="1.6" />
      {hills.map((h, i) => {
        const part = data.filter(d => d[0] >= h.from && d[0] <= h.to), top = part.reduce((a, b) => (b[1] > a[1] ? b : a), part[0] ?? [h.to, high])
        return <g key={i} onClick={onPick && (() => onPick(i))} style={{ cursor: onPick ? 'pointer' : undefined }}>
          <rect x={x(h.from) - 8} width={x(h.to) - x(h.from) + 16} y="0" height={24 + tall} fill="transparent" />
          <path d={part.map(([k, a], j) => (j ? 'L' : 'M') + x(k).toFixed(1) + ' ' + y(a).toFixed(1)).join('')} fill="none" stroke="var(--train)" strokeWidth={picked === i ? 5 : 3.2} strokeLinecap="round" />
          <text className={picked === i ? 'on' : ''} x={clamp(x(top[0]), 6, width - 6)} y={y(top[1]) - 8} textAnchor="middle">{i + 1}</text>
        </g>
      })}
      {ticks.map((v, i) => <text key={v} x={clamp(x(v), 8, width - 18)} y={24 + tall + 20} textAnchor="middle">{num(v)}{i === ticks.length - 1 ? ' km' : ''}</text>)}
    </>
  }}</Plot>
}
