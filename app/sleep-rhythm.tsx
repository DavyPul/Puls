/** @jsxImportSource ./i18n */
import {l} from './locale'
import {useChoice} from './choice'
import {useState} from 'react'
import {avg,daysFor,label,metricLabels,type Day} from './core'
import {asTime} from './health'
import {useApp} from './context'
import {shortTime} from './overview'
import {nightWindow,sleepStages,stageMinutes,type SleepStage,type SleepTimeline} from './sleep-timeline'

const stageName={awake:'Wakker',rem:'REM',light:l('Licht','Light','Leicht','Léger'),deep:'Diep'}
const tone=(key:SleepStage)=>metricLabels[key][2]
const percent=(value:number)=>value*100+'%'

export function NightSpark({timeline}:{timeline:SleepTimeline}){
  const {segments}=timeline
  const from=segments[0].start,span=segments.at(-1)!.end-from
  return <svg viewBox="0 0 100 28" className="spark nightSpark" aria-hidden="true" preserveAspectRatio="none">
    {segments.map(p=>p.stage!=='unknown'&&<rect key={p.start} x={100*(p.start-from)/span}
      width={Math.max(1,100*(p.end-p.start)/span)} y={sleepStages.indexOf(p.stage)*7+1} height="5" rx="1.5" fill={tone(p.stage)}/>)}
  </svg>
}

function phases(day:Day) {
  const sums=day.sleepTimeline&&stageMinutes(day.sleepTimeline.segments)
  return sleepStages.map(key=>({key,duration:day[key]??sums?.[key]}))
}

export function SleepRhythm(){
  const {data,date,choose,day:selected}=useApp()
  const days=daysFor(data??{days:[selected],acts:[]},date,7)
  const rows=days.map(day=>{
    const breakdown=phases(day)
    return {day,window:nightWindow(day),breakdown,total:breakdown.reduce((n,p)=>n+(p.duration??0),0)}
  })
  const times=rows.flatMap(r=>r.window?[r.window]:[])
  const hasTotals=rows.some(r=>r.total>0)
  const [mode,change]=useChoice<'time'|'total'|''>('sleep.graph','')
  const preferTimes=!!selected.sleepTimeline||!rows.at(-1)?.total
  const clock=!!times.length&&(!hasTotals||(mode?mode==='time':preferTimes))
  const mean=avg(days.map(d=>d.sleep||undefined))
  const left=clock?Math.floor(Math.min(...times.map(r=>r.from))/60)*60:0
  const right=clock?Math.ceil(Math.max(...times.map(r=>r.to))/60)*60:
    Math.ceil(Math.max(60,...rows.map(r=>r.total||r.day.sleep||0))/60)*60
  const width=Math.max(60,right-left)
  const step=Math.ceil(width/180)*60
  const ticks=[left]
  for(let t=Math.ceil(left/step)*step;t<right;t+=step)
    if(t-left>=width*.22&&right-t>=width*.22)ticks.push(t)
  ticks.push(right)
  const colorVisible=!clock?hasTotals:times.some(w=>w.segments)
  const greyVisible=clock?times.some(w=>!w.segments):rows.some(r=>!r.total&&r.day.sleep)
  const title=clock?'Slaapritme':'Slaapduur'
  return <section className="rhythm" aria-label="Slaapritme van de afgelopen zeven nachten">
    <div className="row wrap"><h2>{title}</h2><small>Gem. {shortTime(mean)}</small></div>
    <div className="row wrap rhythmTop">
      <small>Afgelopen 7 nachten</small>
      {!!times.length&&hasTotals&&<div className="seg">
        <button className={clock?'on':''} aria-pressed={clock} onClick={()=>change('time')}>Tijden</button>
        <button className={!clock?'on':''} aria-pressed={!clock} onClick={()=>change('total')}>Verdeling</button>
      </div>}
    </div>
    <div className="rhythmAxis" aria-hidden="true">
      {ticks.map(t=><span key={t} style={{left:percent((t-left)/width)}}>{clock?asTime(t):t/60+' u'}</span>)}
    </div>
    {rows.map(({day,window:w,breakdown,total})=>{
      const length=shortTime(day.sleep)
      const hours=w?asTime(w.from)+' – '+asTime(w.to):'Geen tijdstippen'
      const summary=breakdown.filter(p=>p.duration!=null).map(p=>stageName[p.key]+' '+shortTime(p.duration)).join(', ')
      const text=label(day.date,'long')+' · '+hours+' · '+length+(summary?' · '+summary:'')
      return <button className="rhythmRow" key={day.date} aria-label={text} title={text}
        aria-current={day.date===date?'date':undefined} onClick={()=>choose(day.date)}>
        <span>{label(day.date,'day')} {Number(day.date.slice(-2))}</span>
        <span className="rhythmTrack" aria-hidden="true">
          {ticks.map(t=><i className="rhythmGrid" key={t} style={{left:percent((t-left)/width)}}/>)}
          {clock?w&&<span className="rhythmWindow" style={{left:percent((w.from-left)/width),width:percent((w.to-w.from)/width)}}>
            {w.segments?.map(p=><i key={p.start} className={p.stage==='unknown'?'unread':''}
              style={{flex:p.end-p.start,backgroundColor:p.stage==='unknown'?undefined:tone(p.stage)}}/>)}
          </span>:!!(total||day.sleep)&&<span className="rhythmWindow" style={{left:0,width:percent((total||day.sleep!)/width)}}>
            {breakdown.map(p=>!!p.duration&&<i key={p.key} style={{flex:p.duration,background:tone(p.key)}}/>)}
          </span>}
        </span>
        <span>{length}</span>
      </button>
    })}
    {colorVisible&&<div className="rhythmKey">
      {sleepStages.map(k=><span key={k}><i style={{background:tone(k)}}/>{stageName[k]}</span>)}
    </div>}
    {!clock&&hasTotals?<small>Per kleur zie je de totale duur. Rechts staat de slaaptijd zonder wakkere momenten.</small>:
      greyVisible?<small>{clock?'Grijs toont het gemeten tijdvak zonder indeling in fasen.':'Grijs toont de totale slaapduur.'}</small>:
      <small>Tik op een nacht voor de details.</small>}
  </section>
}
