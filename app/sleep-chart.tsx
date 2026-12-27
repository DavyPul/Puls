/** @jsxImportSource ./i18n */
import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import { BedDouble, ChevronLeft, ChevronRight, FileUp, MoonStar, RefreshCw, Sunrise } from 'lucide-react'
import {l} from './locale'
import { label, metricLabels, shift } from './core'
import { useApp } from './context'
import { asTime } from './health'
import { shortTime } from './overview'
import {SleepRhythm} from './sleep-rhythm'
import {
  hasSleepSummary, localStamp, minuteMs, nightTimes, sleepStages, stageMinutes, zoomNight,
  type SleepInterval, type SleepStage, type SleepTimeline,
} from './sleep-timeline'

const names = { awake:'Wakker', rem:'REM', light:l('Licht','Light','Leicht','Léger'), deep:'Diep', unknown:'Geen meting' }
const color = (stage:SleepStage) => metricLabels[stage][2]
const middle = (part:SleepInterval) => (part.start+part.end)/2
function duration(ms:number) {
  const seconds=Math.max(1,Math.round(ms/1000))
  const mins=Math.floor(seconds/60)
  if(!mins)return seconds+' sec'
  if(seconds%60===0)return shortTime(mins)
  return (mins>=60?Math.floor(mins/60)+' u ':'')+(mins%60)+' min '+seconds%60+' sec'
}

const elapsed = (p: SleepInterval) => duration(p.end-p.start)

function NightPlot({timeline}:{timeline:SleepTimeline}) {
  const {segments,offsetMinutes,partialStart} = timeline
  const [picked,select] = useState<number>()
  const [focus,zoom]=useState<number>()
  const [pointer,point]=useState<number>()
  const {start,end,canZoom}=zoomNight(timeline,focus)
  const span=end-start
  const position = (time:number) => (time-start)*100/span+'%'
  const clock = (time:number,seconds=false) => localStamp(time,offsetMinutes).slice(11,seconds?19:16)
  const interval = (p:SleepInterval) => {
    const seconds = p.start%minuteMs!==0 || p.end%minuteMs!==0
    return clock(p.start,seconds)+' – '+clock(p.end,seconds)
  }
  const index = Math.min(picked ?? 0, segments.length-1)
  const selected = segments[index]
  const jump=(next:number)=>{
    select(next)
    point(undefined)
    if(focus!=null)zoom(middle(segments[next]))
  }
  function cycle(stage:SleepStage){
    const from=picked==null?-1:index
    let next=segments.findIndex((p,i)=>i>from&&p.stage===stage)
    if(next<0)next=segments.findIndex(p=>p.stage===stage)
    if(next>=0)jump(next)
  }
  const cursor=pointer!=null&&pointer>=selected.start&&pointer<selected.end?pointer:middle(selected)
  const awake = segments.filter(p=>p.stage==='awake')
  const totals = stageMinutes(segments)
  const rows = sleepStages.map((stage,i)=>({stage,center:12.5+25*i}))
  const ticks = [start]
  const edgeClass = (t:number) => {
    const gap = Math.min(t-start,end-t)/span
    return !gap ? '' : gap < .21 ? ' edgeTight' : gap < .3 ? ' edgeNear' : ''
  }
  // Keep the first and last labels readable on a narrow phone. Use elapsed
  // time for grid positions and display local hours, including daylight saving.
  const step = [1,5,10,15,30,60,120,180,240,360,480].find(n=>n*minuteMs>=span*.21)! * minuteMs
  for(let t = Math.ceil(start/step)*step;t<end;t+=step)
    if (t-start >= span*.13 && end-t >= span*.13) ticks.push(t)
  ticks.push(end)
  function pick(e:PointerEvent<HTMLDivElement>){
    const bounds=e.currentTarget.getBoundingClientRect()
    const time=Math.max(start,Math.min(end-1,start+span*(e.clientX-bounds.left)/bounds.width))
    point(time)
    const i=segments.findIndex(p=>time<p.end)
    select(i<0 ? segments.length-1 : i)
  }
  function key(e:KeyboardEvent<HTMLDivElement>){
    const keys:Record<string,number>={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1,Home:-segments.length,End:segments.length}
    if (!Object.hasOwn(keys,e.key)) return
    e.preventDefault()
    jump(Math.min(segments.length-1,Math.max(0,index+keys[e.key])))
  }
  const offsetChange = (t:number) => Date.parse(localStamp(t).replace(' ','T')+'Z') - Math.floor(t/1000)*1000
  const clockChange = offsetMinutes==null ? offsetChange(segments.at(-1)!.end)-offsetChange(segments[0].start) : 0
  const description = names[selected.stage]+' · '+interval(selected)+' · '+elapsed(selected)
  return <>
    {canZoom&&<div className="phaseZoom row wrap">
      <small>{focus==null?'Tik op een fase voor details.':clock(start)+' – '+clock(end)}</small>
      <div className="seg">
        <button aria-pressed={focus==null} className={focus==null?'on':''} onClick={()=>zoom(undefined)}>Hele nacht</button>
        <button aria-pressed={focus!=null} className={focus!=null?'on':''} onClick={()=>{
          if(picked==null){const initial=awake[0]??segments[0];select(segments.indexOf(initial));zoom(middle(initial))}
          else zoom(cursor)
        }}>2 uur</button>
      </div>
    </div>}
    <div className="phaseChart">
      <div className="phaseLabels">
        {rows.map(({stage})=><button key={stage} onClick={()=>cycle(stage)} disabled={!totals[stage]}
          style={{color:color(stage)}} aria-label={'Volgende periode · '+names[stage]}>{names[stage]}</button>)}
      </div>
      <div className="phasePlot" role="slider" aria-label="Slaapfase kiezen"
        tabIndex={0} aria-valuemin={1} aria-valuemax={segments.length} aria-valuenow={index+1}
        aria-valuetext={description} onKeyDown={key} onFocus={e=>{if(e.currentTarget.matches(':focus-visible')) select(index)}}
        onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);pick(e)}}
        onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))pick(e)}}>
        <div className="phaseField" aria-hidden="true">
          {rows.map(({stage,center})=><i key={stage} className="phaseLane" style={{top:center+'%'}}/>)}
          {ticks.map(t=><i key={t} className={'phaseGrid'+edgeClass(t)} style={{left:position(t)}}/>)}
          {segments.map((p,i)=>{
            if(p.end<=start||p.start>=end)return null
            const left=position(Math.max(p.start,start)), width=(Math.min(end,p.end)-Math.max(start,p.start))*100/span+'%'
            if(p.stage==='unknown') return <i key={p.start} className="phaseGap" style={{left,width}}/>
            const center=rows[sleepStages.indexOf(p.stage)].center
            const prior=segments[i-1]?.stage
            const before=prior && prior!=='unknown' ? rows[sleepStages.indexOf(prior)].center : center
            return <span key={p.start}>
              {p.start>=start&&before!==center && <i className="phaseJoin" style={{left,top:Math.min(before,center)+'%',height:Math.abs(before-center)+'%'}}/>}
              <i className={'phaseBlock'+(picked!=null && p===selected?' inspected':'')}
                style={{left,width,top:center+'%',background:color(p.stage)}}/>
            </span>
          })}
          {picked!=null && <i className="phaseCursor" style={{left:position(Math.max(start,Math.min(end,cursor)))}}/>}
        </div>
        <div className="phaseTicks" aria-hidden="true">
          {ticks.map(t=><span key={t} className={edgeClass(t)} style={{left:position(t)}}>{clock(t)}</span>)}
        </div>
      </div>
    </div>
    <div className="phaseControls">
      <button className="iconbtn" aria-label="Vorige fase" disabled={index===0&&picked!=null}
        onClick={()=>jump(picked==null?segments.length-1:Math.max(0,index-1))}><ChevronLeft size={18}/></button>
      <div className="phaseReadout" role="status">
        {picked!=null ? <>
          <strong style={{color:selected.stage==='unknown'?'var(--label)':color(selected.stage)}}>{names[selected.stage]} · {elapsed(selected)}</strong>
          <span>{interval(selected)}</span>
        </> : <span>Veeg over de grafiek</span>}
      </div>
      <button className="iconbtn" aria-label="Volgende fase" disabled={index===segments.length-1&&picked!=null}
        onClick={()=>jump(picked==null?0:Math.min(segments.length-1,index+1))}><ChevronRight size={18}/></button>
    </div>
    {clockChange!==0 && <small className="phaseNote">
      De klok ging een uur {clockChange>0?'vooruit':'achteruit'}. De duur volgt de werkelijk verstreken tijd.
    </small>}
    {(totals.unknown>0 || partialStart) && <small className="phaseNote">
      {partialStart && 'Het begin van de nacht ontbreekt. '}
      {totals.unknown>0 && <>Gearceerd · {shortTime(totals.unknown)} zonder meting.</>}
    </small>}
    {awake.length>0 && <div className="wakeList">
      <div className="row wrap">
        <h3>Wakkere momenten</h3>
        <span>{awake.length} keer · {duration(totals.awake*minuteMs)}</span>
      </div>
      <div>
        {awake.map(p=><button key={p.start} aria-pressed={picked!=null && selected===p}
          aria-label={'Wakker van '+interval(p)+', '+elapsed(p)} onClick={()=>jump(segments.indexOf(p))}>
          {interval(p)} <span>{elapsed(p)}</span>
        </button>)}
      </div>
    </div>}
    {!awake.length && !totals.unknown && !partialStart && <small>Geen wakkere momenten geregistreerd.</small>}
    <details className="phaseList">
      <summary>Alle fasen op volgorde</summary>
      {segments.map((p,i)=><button key={p.start} aria-pressed={picked===i} onClick={()=>jump(i)}>
        <span>{interval(p)}</span>
        <span style={{color:p.stage==='unknown'?'var(--label)':color(p.stage)}}>{names[p.stage]}</span>
        <b>{elapsed(p)}</b>
      </button>)}
    </details>
  </>
}

export function NightView() {
  const {date,today,choose,day,demo,connected,busy,syncNight,open} = useApp()
  const {sleepTimeline:timeline,awakeCount} = day
  const {sleepStart,sleepEnd} = nightTimes(day)
  const hasSummary = hasSleepSummary(day)
  return <section className="box pad sleepNight" aria-label="Nachtgrafiek">
    <div className="nightNav">
      <button onClick={()=>choose(shift(date,-1))} aria-label="Vorige nacht">Vorige</button>
      <button className="nightDate" onClick={()=>open('calendar')}>
        <MoonStar size={18} color="var(--violet)"/>Nacht tot {label(date)}
      </button>
      <button onClick={()=>choose(shift(date,1))} disabled={date>=today} aria-label="Volgende nacht">Volgende</button>
    </div>
    <div className="nightFigures">
      <div><small>Geslapen</small><b>{shortTime(day.sleep)}</b></div>
      <div><small><BedDouble size={16}/>Ingeslapen</small><b>{asTime(sleepStart)}</b></div>
      <div><small><Sunrise size={16}/>Ontwaakt</small><b>{asTime(sleepEnd)}</b></div>
    </div>
    {timeline ? <>
      <div className="row wrap phaseTitle"><h2>Slaapfasen</h2>
        <small>{demo?'Voorbeeld':timeline.source==='fit'?'Garmin FIT':'Garmin'} · schatting</small>
      </div>
      <NightPlot key={timeline.segments[0].start+'-'+timeline.segments.at(-1)!.end} timeline={timeline}/>
    </> : <div className="nightMissing">
      <SleepRhythm/>
      <div className="phaseSummary">
        <h3>{hasSummary?'Slaapfasen':'Nog geen slaapgegevens'}</h3>
        {awakeCount!=null && <b>{awakeCount} keer wakker{day.awake!=null?' · '+shortTime(day.awake):''}</b>}
        <p>{hasSummary?'Garmin gaf geen tijdstippen per fase door.':'Voor deze ochtend is nog geen nacht bewaard.'}
          {!demo && (connected===false?' Koppel Garmin voor je nachtgegevens.':' Puls controleert de nacht automatisch. De tijdlijn verschijnt zodra Garmin de fasen met tijdstippen deelt.')}</p>
        {!demo && <div className="row wrap">
          <button className="link" disabled={!!busy} onClick={()=>void syncNight()}>
            <RefreshCw size={16}/>{connected?'Nacht ophalen':'Garmin koppelen'}
          </button>
          <button className="link" onClick={()=>open('connect',undefined,'sleep-files')}><FileUp size={16}/>Fasen uit Garmin-zip</button>
        </div>}
      </div>
    </div>}
  </section>
}

export function StageTotals() {
  const {day,open,pref} = useApp()
  const timeline = day.sleepTimeline
  const measured = timeline && stageMinutes(timeline.segments)
  const partial = !!(measured?.unknown || timeline?.partialStart)
  const values = sleepStages.map(stage=>day[stage] ?? (partial&&!measured?.[stage] ? undefined : measured?.[stage]))
  const total = values.reduce<number>((sum,v)=>sum+(v??0),0)
  const shares=total>0&&values.every(v=>v!=null)&&!partial
  return <div className="box pad nightTotals">
    <div className="row wrap"><h2>Tijd per fase</h2><small>Doel · {shortTime(pref.sleep*60)}</small></div>
    {values.some(v=>v!=null) ? <>
      {sleepStages.map((stage,i)=><button key={stage} className={shares?"nightTotal withShare":"nightTotal"} onClick={()=>open('metric',stage)}
        aria-label={metricLabels[stage][0]+', '+shortTime(values[i])+'. Bekijk de trend'}>
        <span style={{color:color(stage)}}>{names[stage]}</span>
        <span className="nightRail"><i style={{width:total?(values[i]??0)*100/total+'%':0,background:color(stage)}}/></span>
        <b>{shortTime(values[i])}</b>
        {shares&&<small>{Math.round(values[i]!*100/total)}%</small>}
      </button>)}
      {partial && <small>Bij ontbrekende nachttotalen zie je alleen de gemeten delen.</small>}
    </> : <p>Hier zie je de duur van elke gemeten slaapfase.</p>}
  </div>
}
