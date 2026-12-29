/** @jsxImportSource ./i18n */
import { useId, useState } from 'react'
import {
  Activity as Pulse,
  Bike,
  PersonStanding,
  Footprints,
  Dumbbell,
  Waves,
  Zap,
  HeartPulse,
  MoonStar,
  Wind,
  Flame,
  ChartNoAxesColumn,
  Bed,
  CloudMoon,
  Gauge,
  Thermometer,
  Brain,
  TrendingUp,
  Timer,
} from 'lucide-react'
import {
  type Key,
  type Sport,
  metricLabels as ml,
  number,
  values,
  pct,
} from './core'

export const sportIcons = {
    Fietsen: Bike,
    Hardlopen: Footprints,
    Wandelen: PersonStanding,
    Kracht: Dumbbell,
    Zwemmen: Waves,
    Overig: Pulse,
  }
export const iconFor = (s: Sport) => sportIcons[s]
export const sportColor = (s: Sport) =>
  ({
    Fietsen: 'var(--blue)',
    Hardlopen: 'var(--orange)',
    Wandelen: 'var(--mint)',
    Kracht: 'var(--violet)',
    Zwemmen: 'var(--sky)',
    Overig: 'var(--violet)',
  })[s]
export function metricIcon(k: Key, size = 21) {
  const I =
    k === 'battery'
      ? Zap
      : k === 'sleep'
        ? MoonStar
        : k === 'rest' || k === 'low' || k === 'high'
          ? HeartPulse
          : k === 'hrv'
            ? Pulse
            : k === 'stress'
              ? Brain
              : k === 'steps'
                ? Footprints
                : k === 'score'
                  ? Bed
                  : k === 'cal'
                    ? Flame
                    : k === 'breath'
                      ? Wind
                      : k === 'temp'
                        ? Thermometer
                        : k === 'vo2' || k === 'vo2General'
                          ? Gauge
                          : k === 'ox'
                            ? Waves
                            : k === 'active'
                              ? Timer
                              : ['deep', 'light', 'rem', 'awake'].includes(k)
                                ? CloudMoon
                                : k === 'drained' || k === 'charged'
                                  ? TrendingUp
                                  : ChartNoAxesColumn
  return <I size={size} color={ml[k][2]} strokeWidth={2.1} />
}
export function Arc({
  value,
  max = 100,
  title = 'Body Battery',
}: {
  value?: number
  max?: number
  title?: string
}) {
  const polar = (deg: number, r: number) => [
    92 + r * Math.cos((deg * Math.PI) / 180),
    92 + r * Math.sin((deg * Math.PI) / 180),
  ]
  const path = (deg: number, r: number) => {
    const a = polar(139, r),
      b = polar(139 + deg, r)
    return 'M' + a.join(',') + ' A ' + r + ' ' + r + ' 0 ' + (deg > 180 ? 1 : 0) + ' 1 ' + b.join(',')
  }
  const f = Math.min(1, Math.max(0, (value || 0) / max)),
    end = polar(139 + 262 * f, 78)
  return (
    <svg
      viewBox="0 0 184 161"
      className="arc"
      aria-label={title + ' ' + number(value) + ' van ' + max}
      role="img"
    >
      <defs>
        <linearGradient id="batterycol" x1="0%" x2="95%" y1="75%" y2="10%">
          <stop stopColor="#0ca789" />
          <stop offset=".55" stopColor="#4af3ba" />
          <stop offset="1" stopColor="#b0ff94" />
        </linearGradient>
      </defs>
      <path d={path(262, 78)} fill="none" stroke="#394640" strokeWidth="12" strokeLinecap="round" />
      {f > 0 && (
        <>
          <path
            d={path(262 * f, 78)}
            fill="none"
            stroke="url(#batterycol)"
            strokeWidth="12"
            strokeLinecap="round"
          />
          <circle cx={end[0]} cy={end[1]} r="3.1" fill="#edfff8" />
        </>
      )}
      {Array.from({ length: 45 }, (_, i) => {
        const a = polar(139 + (i * 262) / 44, 66),
          b = polar(139 + (i * 262) / 44, i % 4 ? 62 : 59)
        return (
          <line
            key={i}
            x1={a[0]}
            y1={a[1]}
            x2={b[0]}
            y2={b[1]}
            stroke={i <= 44 * f ? '#93b7ab' : '#58625d'}
            strokeWidth="1.35"
          />
        )
      })}
      <path d="M96 36 83 52h8l-3 11 14-17h-9Z" fill="#65edb1" />
      <text x="92" y="112" textAnchor="middle" fill="#fff" fontSize="55" letterSpacing="-2" fontWeight="730">
        {number(value)}
      </text>
      <text x="92" y="136" fill="#c6d3ce" fontSize="14" fontWeight="500" textAnchor="middle">
        van {max}
      </text>
    </svg>
  )
}

export type TimeAxis = {
  positions: number[]
  breaks: Set<number>
  labels: string[]
}
type ChartProps = {
  timeAxis?: TimeAxis
  list: (number | undefined)[]
  color: string
  mini?: boolean
  tone?:'pulse'|'stress'|'energy'|'score'|'baseline'
  ticks?: string[]
  format?: (v: number) => string
  baseline?: [number, number]
  domain?: [number, number]
  selected?: number
  onSelect?: (i:number)=>void
}
export function Curve({ list, color, mini = false, ticks, format, baseline, domain, selected, onSelect,tone,timeAxis }: ChartProps) {
  const id = 'fill' + useId().replace(/[^a-z0-9]/gi, ''),
    [local, change] = useState<number>()
  const idx=onSelect?selected:local, setIdx=onSelect??change
  const nums = values(list),
    n = list.length,
    last = list.findLastIndex((x) => x != null)
  if (!nums.length)
    return mini ? (
      <span className="miniempty">Geen metingen</span>
    ) : (
      <div className="absent">Geen metingen in deze periode.</div>
    )
  const max = Math.max(...nums, ...(baseline || []), ...(domain||[])),
    min = Math.min(...nums, ...(baseline || []), ...(domain||[])),
    spread = max - min || 1
  const w = mini ? 240 : 560,
    h = mini ? 56 : 176
  const x = (i: number) => 5 + (w - 10) * (timeAxis?.positions[i] ?? (n === 1 ? .5 : i / (n - 1))),
    y = (v: number) => (max === min ? h / 2 : 8 + ((max - v) * (h - 20)) / spread)
  const segments: number[][] = []
  list.forEach((v, i) => {
    if (v == null) return
    if (!i || list[i - 1] == null || timeAxis?.breaks.has(i)) segments.push([])
    segments.at(-1)!.push(i)
  })
  const palette=tone==='pulse'?['#60a5ff','#13c9cd','#4dd77b','#ffac38','#ff5269']:
    tone==='energy'||tone==='score'?['#fb6a76','#ffbe55','#56dacf','#37d487']:
    tone==='stress'?['#55afff','#ffca78','#ff984b','#fb6b36']:undefined
  const ink=palette?'url(#'+id+'-scale)':color
  const ticksY=max===min?[.5]:[0,.25,.5,.75,1]
  const gridLabel=(v:number)=>number(v,spread<1?2:spread<8?1:0)
  const yy = (i: number) => y(list[i]!)
  const i = idx != null ? Math.min(idx, n - 1) : last
  const pick = (el: HTMLElement, cx: number) => {
    const b = el.getBoundingClientRect()
    if (timeAxis) {
      const target = (cx - b.left) / b.width * w
      let nearest = 0
      for (let j = 1; j < n; j++)
        if (Math.abs(x(j)-target) < Math.abs(x(nearest)-target)) nearest = j
      setIdx(nearest)
      return
    }
    setIdx(Math.min(n - 1, Math.max(0, Math.round(((cx - b.left) / b.width) * (n - 1)))))
  }
  return (
    <div className={mini ? 'spark' : 'chart scaledChart'} style={{ '--ink': color } as React.CSSProperties}>
      {!mini && (
        <div className="row readout">
          <span>{ticks?.[i]}</span>
          <b>{list[i] != null ? (format ? format(list[i]!) : number(list[i])) : 'Geen meting'}</b>
        </div>
      )}
      <div
        className="plot"
        onPointerDown={mini ? undefined : (e) => {
          if (timeAxis) e.currentTarget.setPointerCapture(e.pointerId)
          pick(e.currentTarget, e.clientX)
        }}
        onPointerMove={
          mini
            ? undefined
            : (e) => {
                if (e.pointerType === 'mouse' || e.buttons) pick(e.currentTarget, e.clientX)
              }
        }
      >
        {!mini&&<div className="vertTicks" aria-hidden="true">{ticksY.map(t=>
          <span key={t} style={{top:(y(max-t*(max-min))/h*100)+'%'}}>{gridLabel(max-t*(max-min))}</span>)}</div>}
        <svg viewBox={'0 0 ' + w + ' ' + h} preserveAspectRatio="none" aria-hidden="true">
          <defs>
            {palette&&<linearGradient id={id+'-scale'} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={h-12} y2={8}>
              {palette.map((value,i)=><stop key={i} offset={i/(palette.length-1)} stopColor={value}/>)}
            </linearGradient>}
            <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
              <stop stopColor={color} stopOpacity={mini ? 0.29 : 0.33} />
              <stop offset="1" stopColor={color} stopOpacity=".01" />
            </linearGradient>
          </defs>
          {!mini &&
            ticksY.map(t=>y(max-t*(max-min))/h).map((r) => (
              <line key={r} x1="0" y1={h * r} x2={w} y2={h * r} stroke="var(--grid)" strokeDasharray="4 6" />
            ))}
          {baseline && (
            <rect
              x="0"
              y={y(baseline[1])}
              width={w}
              height={Math.abs(y(baseline[0]) - y(baseline[1]))}
              fill="#55e8b01f"
            />
          )}
          {segments.map((seg, j) => {
            let str = 'M' + x(seg[0]) + ' ' + yy(seg[0])
            for (let m = 1; m < seg.length; m++) {
              const p = seg[m - 1],
                q = seg[m],
                dx = (x(q) - x(p)) * 0.32
              str +=
                ' C' + (x(p) + dx) + ' ' + yy(p) + ' ' + (x(q) - dx) + ' ' + yy(q) + ' ' + x(q) + ' ' + yy(q)
            }
            return (
              <g key={j}>
                <path
                  d={str + ' L' + x(seg.at(-1)!) + ' ' + h + ' L' + x(seg[0]) + ' ' + h + ' Z'}
                  fill={'url(#' + id + ')'}
                />
                <path
                  d={str}
                  stroke={ink}
                  fill="none"
                  strokeWidth={mini ? 2 : 2.5}
                  vectorEffect="non-scaling-stroke"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {seg.length === 1 && <circle cx={x(seg[0])} cy={yy(seg[0])} r="4" fill={color} />}
              </g>
            )
          })}
          {!mini&&n<=35&&list.map((v,j)=>v!=null?<circle key={j} cx={x(j)} cy={y(v)} r="3" fill={color}/>:null)}
          {!mini && (
            <line x1={x(i)} x2={x(i)} y1="2" y2={h} stroke={color} opacity=".57" strokeDasharray="4 4" />
          )}
          {list[i] != null && <circle cx={x(i)} cy={yy(i)} r={mini ? 3.7 : 5} fill={color} />}
        </svg>
        {!mini && (
          <input
            type="range"
            style={timeAxis ? {pointerEvents:'none'} : undefined}
            min={0}
            max={Math.max(n - 1, 0)}
            value={i}
            onChange={(e) => setIdx(+e.target.value)}
            aria-label="Meetpunt kiezen"
            aria-valuetext={[ticks?.[i],list[i]!=null ? format?.(list[i]!)??number(list[i]) : 'Geen meting'].filter(Boolean).join(' · ')}
          />
        )}
      </div>
      {!mini && (
        <div className="axis row">
          {timeAxis ? timeAxis.labels.map((label,j) => <span key={j}>{label}</span>) :
          [...new Set([0, Math.floor((n - 1) / 2), n - 1])].map((j) => (
            <span key={j}>{ticks?.[j]}</span>
          ))}
        </div>
      )}
    </div>
  )
}

export function Meter({ value, max, color }: { value: number; max: number; color: string }) {
  return (
    <div
      className="meter"
      role="progressbar"
      aria-valuenow={Math.min(100, pct(value, max))}
      aria-valuemax={100}
    >
      <div style={{ background: color, width: Math.min(100, pct(value, max)) + '%' }} />
    </div>
  )
}
export function Mark() {
  return (
    <picture style={{display:"contents"}}><source type="image/svg+xml" srcSet="/favicon.svg?v=19"/><img width="38" height="38" src="/cadans-192.png" alt="" aria-hidden/></picture>
  )
}
