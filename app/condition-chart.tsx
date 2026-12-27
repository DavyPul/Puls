/** @jsxImportSource ./i18n */
import { useId, type PointerEvent, type KeyboardEvent } from 'react'
import { label, number } from './core'

type Dot = {
  date: string
  value?: number
  quick?: number
  amount?: number
  missing?: boolean
}
type Chart = {
  series: Dot[]
  days: string[]
  index: number
  select: (i: number) => void
  compact?: boolean
  oxygen?: boolean
  quick?: boolean
  unit: string
}

const width = 660, height = 190
const round = (v: number) => Number(v.toFixed(2))
function ordinate(values: number[], oxygen: boolean) {
  const low = Math.min(...values), high = Math.max(...values)
  // Allow room for the markers. Small differences should not fill the whole chart.
  const pad = Math.max((high - low) / 8, oxygen ? 1.5 : high * 0.045, 0.15)
  const bottom = Math.max(0, Math.floor((low - pad) * 10) / 10)
  const step = Math.ceil((high + pad - bottom) / 4 * 10) / 10
  return {bottom, step, y: (v: number) => round(height * (1 - (v - bottom) / (4 * step)))}
}

// HTML axis labels stay at normal text size while the plot fills the width of the phone.
export function ConditionChart({series, days, index, select, oxygen, quick, compact, unit}: Chart) {
  const id = 'build' + useId().replace(/[^a-z0-9]/gi, '')
  const dates = new Map(days.map((day,i) => [day,i]))
  const x = (item: Dot) => round(width * (dates.get(item.date) ?? 0) / (days.length - 1))
  const valid = series.filter((p): p is Dot & {value:number} => p.value != null)
  if (!valid.length) return null
  const point = series[index]
  const {bottom,step,y} = ordinate(valid.flatMap(p => quick && p.quick != null ? [p.value,p.quick] : [p.value]), !!oxygen)
  const ticks = [0,1,2,3,4], last = days.length-1
  const peak = Math.max(0, ...series.map(p => p.amount ?? 0))
  const color = oxygen ? 'var(--sky)' : 'var(--mint)'
  const path = valid.map((p,i) => {
    const gap = i && oxygen && dates.get(p.date)! - dates.get(valid[i-1].date)! > 14
    return (i && !gap ? 'L' : 'M') + x(p) + ' ' + y(p.value)
  }).join(' ')
  const line = quick ? valid.map((p,i) => (i ? 'L' : 'M') + x(p) + ' ' + y(p.quick!)).join(' ') : ''
  const first = x(valid[0]), end = x(valid.at(-1)!)
  const barBase = compact ? height : height + 49
  const description = label(point.date,'full') + ' · ' + (point.value == null ? 'Geen historiek' : number(point.value,1)+' '+unit)
  const selectedX = x(point), selectedY = point.value == null ? undefined : y(point.value)
  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const bounds = e.currentTarget.getBoundingClientRect()
    const pos = (e.clientX - bounds.left) / bounds.width * width
    let best = 0
    series.forEach((v,i) => {
      if (Math.abs(x(v) - pos) < Math.abs(x(series[best]) - pos)) best = i
    })
    select(best)
  }
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const delta:Record<string,number> = {ArrowLeft:-1, ArrowDown:-1, ArrowRight:1, ArrowUp:1, PageUp:7, PageDown:-7,
      Home:-series.length, End:series.length}
    if (!Object.hasOwn(delta,e.key)) return
    e.preventDefault()
    select(Math.min(series.length - 1, Math.max(0, index + delta[e.key])))
  }
  return <div className={'condGraph'+(oxygen||compact?' oxygenGraph':'')}>
    <div className="condTicks" aria-hidden="true">
      {ticks.map(i => <span key={i} style={{top:(4-i)*25+'%'}}>{number(bottom + i*step, Number.isInteger(round(bottom+i*step))?0:1)}</span>)}
    </div>
    <div role="slider" tabIndex={0} aria-label={oxygen?'VO₂max-meting kiezen':'Dag op de trainingsgrafiek kiezen'}
      aria-valuemin={1} aria-valuemax={series.length} aria-valuenow={index+1} aria-valuetext={description}
      className="condPlot" onKeyDown={key} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);pick(e)}}
      onPointerMove={e=>{if(e.buttons===1 || e.currentTarget.hasPointerCapture(e.pointerId)) pick(e)}}>
      <svg viewBox={'0 0 '+width+' '+(oxygen?height:barBase)} preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
            <stop stopColor={color} stopOpacity=".29"/>
            <stop offset="1" stopColor={color} stopOpacity=".01"/>
          </linearGradient>
        </defs>
        {ticks.map(i=><path key={i} d={'M0 '+i*height/4+' H'+width} stroke="var(--grid)" strokeDasharray={i===4?'':'4 5'} vectorEffect="non-scaling-stroke"/>)}
        {!oxygen && <>
          <path d={path+' L'+end+' '+height+' H'+first+'Z'} fill={'url(#'+id+')'}/>
          {peak>0 && series.map(p => {
            if(!p.amount) return null
            const w = Math.max(1.2, width / days.length * .69)
            const h = Math.max(1.5, 37 * p.amount / peak)
            return <rect key={p.date} x={x(p)-w/2} y={barBase-h} width={w} height={h}
              rx={Math.min(w/2,2)} fill={p===point?'var(--mint)':'var(--blue)'} opacity={p===point?1:.6}/>
          })}
          {series.filter(p=>p.missing).map(p=>
            <path key={p.date} d={'M'+x(p)+' '+(barBase-2)+' h0.01'} stroke="var(--orange)"
              strokeWidth="5" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>)}
        </>}
        {quick && <path d={line} className="condStroke" stroke="var(--violet)" strokeWidth="1.8" strokeDasharray="5 4"/>}
        <path d={path} className="condStroke" stroke={color} strokeWidth={oxygen?1.4:2.7}
          strokeDasharray={oxygen?'3 4':undefined} opacity={oxygen ? .67 : 1}/>
        {(oxygen || valid.length===1) && valid.map(p=>
          <path key={p.date} d={'M'+x(p)+' '+y(p.value)+' h0.01'} stroke={color}
            strokeWidth={valid.length>100?3.5:6.5} strokeLinecap="round" vectorEffect="non-scaling-stroke"/>)}
        <path d={'M'+selectedX+' 0 V'+(oxygen?height:barBase)} stroke="var(--label)" opacity=".64" strokeDasharray="3 4" vectorEffect="non-scaling-stroke"/>
        {selectedY!=null && <path d={'M'+selectedX+' '+selectedY+' h0.01'} stroke={color}
          strokeWidth="16" strokeOpacity=".21" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>}
        {selectedY!=null && <path d={'M'+selectedX+' '+selectedY+' h0.01'} stroke={color}
          strokeWidth="9" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>}
      </svg>
    </div>
    <div className="condDates" aria-hidden="true">
      {[0,Math.floor(last/2),last].map(i=><span key={i}>{label(days[i])}</span>)}
    </div>
  </div>
}
