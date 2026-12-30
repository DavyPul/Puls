/** @jsxImportSource ./i18n */
import { useState } from 'react'
import { Sunrise, Check, RefreshCw } from 'lucide-react'
import { l } from './locale'
import { useApp } from './context'
import { avg, label, number, pct, sum } from './core'
import { asTime } from './health'
import {clockTime} from './device'
import { level } from './insights'
import { shortTime, sessionWeek } from './overview'
import { fromSummary } from './body-battery'
import { batteryPlot, checkPlot } from './battery-plot'
import { BatterySource, overviewLabel } from './battery-source'
import { energyPoints } from './energy-orb'
import { CoachLink } from './dashboard'
import { Curve, Meter } from './visuals'
import { NightView, StageTotals } from './sleep-chart'
import {SleepRhythm} from './sleep-rhythm'
import { HealthLinks } from './quick-links'

export function Trio({rows}:{rows:string[][]}) {
  return <div className="trio">{rows.map(([name,value])=>
    <div key={name}><small>{name}</small><b>{value}</b></div>)}</div>
}

export function EnergyToday(){
  const {day,go,open,data,connected,demo,busy,syncBattery,batteryReport}=useApp()
  const {list,ticks,readings:timed,timeAxis,caption}=batteryPlot(day)
  const checks=checkPlot(day,'battery')
  const [view,setView]=useState<{date:string;checks:boolean}>()
  const showChecks=checks&&(view?.date===day.date?view.checks:checks.list.length>list.length)
  const {moments,readings}=energyPoints(day,data.acts,timed)
  const current=level(day)
  const [selection,select]=useState<number>()
  // Keep the selected instant fixed while an older fragment is inserted.
  const index=timed?.findIndex(p=>p.at===selection) ?? selection
  const picked=index!=null && index>=0 ? index : undefined
  const pick=(i:number)=>select(timed?.[i]?.at ?? i)
  const last=readings.at(-1)
  const compare=day.wakeBattery!=null && current!=null
  const change=compare?current!-day.wakeBattery!:undefined
  const text=change==null?'Bekijk de duur en de fasen van je laatste nacht.':change===0?'Je batterij staat even hoog als bij het opstaan.':
    'Sinds je opstond, '+(change>0?'steeg':'daalde')+' je batterij van '+number(day.wakeBattery)+' naar '+number(current)+'. Bekijk je nacht in detail.'
  return <section className="detailGrid">
    <div className="detailPrimary">
      <div className="row detailNumber">
        <b>{number(current)}<small> / 100</small></b>
        {current!=null?<span>Laatste waarde<strong>{fromSummary(day)?overviewLabel():day.batteryAt?clockTime(day.batteryAt):last&&last.v===current&&day.battery==null?'Rond '+asTime(last.t):label(day.date)}</strong></span>:
          <button className="link" onClick={()=>open('connect')}>Garmin Connect</button>}
      </div>
      <div className="box pad energyChart">
        <h3>Je energie sinds middernacht</h3>
        <BatterySource day={day}/>
        {checks&&list.length>0&&<div className="momentChoices">
          <button aria-pressed={!showChecks} onClick={()=>setView({date:day.date,checks:false})}>Meetpunten</button>
          <button aria-pressed={!!showChecks} onClick={()=>setView({date:day.date,checks:true})}>Opgehaald door Puls</button>
        </div>}
        {checks&&showChecks?<>
          <Curve key="checks" list={checks.list} ticks={checks.ticks} timeAxis={checks.timeAxis}
            color="var(--mint)" tone="energy" domain={[0,100]} format={v=>number(v)+' / 100'}/>
          <small>{checks.caption}</small>
          <small>De laatste waarde die Garmin Connect bij elke controle doorgaf. De tijd op de grafiek is het ophaalmoment. Je CIRQA kan die waarde eerder gemeten hebben.</small>
        </>:list.length?<Curve list={list} color="var(--mint)" tone="energy" domain={[0,100]} ticks={ticks} timeAxis={timeAxis}
          format={v=>number(v)+' / 100'} selected={picked} onSelect={pick}/>:<>
          <p>Voor deze dag heeft Garmin nog geen meetpunten per tijdstip gedeeld.</p>
          {demo&&<button className="link" onClick={()=>open('connect')}>Garmin en data</button>}
        </>}
        {day.wakeBattery!=null&&<div className="inline wakeTime"><Sunrise size={18} color="var(--orange)"/>
          {day.sleepEnd!=null?asTime(day.sleepEnd)+' · ':''}Opgestaan met {number(day.wakeBattery)}
        </div>}
        {!showChecks&&list.length>0&&<small>{caption}</small>}
        {!demo && batteryReport && <small className="batterySource" role="status">
          <span>{l('Laatste aanvraag','Last request','Letzte Abfrage','Dernière requête')} · {batteryReport.chunks
            ? batteryReport.chunks+' '+l('tijdvakken','intervals','Intervalle','intervalles')
            : l('standaardrapport','default report','Standardbericht','rapport standard')}</span>
          <span>Garmin · {batteryReport.received} {l('ontvangen','received','erhalten','reçus')} · {batteryReport.usable} {l('unieke meetpunten','distinct samples','eindeutige Messwerte','mesures distinctes')}</span>
        </small>}
        {!demo && <button className="link inline" disabled={!!busy}
          onClick={()=>connected ? void syncBattery() : open('connect')}>
          <RefreshCw size={15}/>{connected ? l('Tijdlijn vernieuwen','Refresh timeline','Zeitverlauf aktualisieren','Actualiser la chronologie') :
            l('Garmin koppelen','Connect Garmin','Garmin verbinden','Connecter Garmin')}
        </button>}
        {!showChecks&&moments.some(m=>m.name!=='Opstaan'&&m.name!=='Laatste')&&
          <div className="momentChoices">
            {moments.filter(m=>m.when!=null && m.name!=='Opstaan').map(m=>{
              const i=timed?.findLastIndex(p=>p.t===m.when && p.v===m.value) ?? m.when!/10
              return <button key={m.name} onClick={()=>pick(i)} aria-pressed={(picked??list.length-1)===i}>
                {m.name} · {number(m.value)}
              </button>})}
          </div>}
      </div>
    </div>
    <div className="stack">
      <Trio rows={[
        ['Opgeladen',day.charged==null?'–':'+'+number(day.charged)],
        ['Verbruikt',day.drained==null?'–':'−'+number(day.drained)],
        ['Bij opstaan',number(day.wakeBattery)]
      ]}/>
      <CoachLink title="Je nacht" text={text} onClick={()=>go('Herstel','Slaap')}/>
    </div>
  </section>
}

export function SleepToday(){
  const {day,date,open}=useApp()
  return (
    <section className="detailGrid sleepView">
      <NightView key={date}/>
      <div className="stack">
        <StageTotals/>
        {day.sleepTimeline&&<div className="box pad"><SleepRhythm/></div>}
        <div className="row wrap">
          <button className="link" onClick={()=>open('metric','sleep')}>Slaaptrend</button>
        </div>
        <HealthLinks items={['Coach','Energie','Monitor']}/>
      </div>
    </section>
  )
}

export function WeekGoals() {
  const {data,date,pref,choose,go}=useApp()
  const {start,end,rows,minutes,dates,missing}=sessionWeek(data.acts,date)
  const percent=minutes==null?undefined:pct(minutes,pref.mins)
  const left=minutes==null?undefined:Math.max(0,pref.mins-Math.round(minutes))
  const days=data.days.filter(d=>d.date>=start&&d.date<=date)
  const sleep=avg(days.map(d=>d.sleep||undefined))
  const rides=rows.filter(a=>a.sport==='Fietsen')
  const km=rides.length&&!rides.some(a=>a.km!=null)?undefined:sum(rides.map(a=>a.km))
  const bars=[
    ['Trainingen', rows.length, pref.times,rows.length+' van '+pref.times,'var(--blue)'],
    ['Fietsafstand',km,pref.km,km==null?'–':number(km,1)+' van '+number(pref.km)+' km','var(--orange)'],
    ['Slaap per nacht',sleep,pref.sleep*60,sleep==null?'Geen metingen':shortTime(sleep)+' van '+shortTime(pref.sleep*60),'var(--violet)']
  ] as const
  const trained = new Set(rows.map(a=>a.date))
  const count=trained.size
  return <section className="detailGrid weekOverview">
    <div className="detailPrimary">
      <small>Maandag {label(start)} t/m zondag {label(end)}</small>
      <div className="box pad">
        <div className="scoreCard">
          <span className="pScore" style={{background:'conic-gradient(var(--mint) '+Math.min(percent??0,100)+'%, var(--track) 0)'}}>
            <span><b>{shortTime(minutes)}</b><small>van {shortTime(pref.mins)}</small></span>
          </span>
          <div><h3>Sporttijd</h3><strong className="percent">{percent==null?'–':percent+'%'}</strong>
            <p>{left==null?'Duur ontbreekt':left===0?'Weekdoel bereikt':'Nog '+shortTime(left)+' tot je weekdoel.'}</p>
          </div>
        </div>
        <div className="goalDays">{dates.map(d=>
          <button key={d} disabled={d>date} onClick={()=>choose(d)}
            aria-current={d===date?'date':undefined} aria-label={label(d,'long')+(trained.has(d)?' · gesport':'')}>
            <span className={trained.has(d)?'done':''}>{trained.has(d)?<Check size={17}/>:label(d,'day')}</span>
          </button>)}</div>
        {missing>0&&<small>Bij {missing} {missing===1?'sessie ontbreekt':'sessies ontbreekt'} de duur.</small>}
      </div>
    </div>
    <div className="stack">
      <div className="row wrap"><h2>Deze week</h2><button className="link" onClick={()=>go('Activiteiten')}>Activiteiten</button></div>
      <div className="box pad goalBars">
        {bars.map(([name,value,max,caption,color])=><div key={name}>
          <div className="row"><span>{name}</span><b>{caption}</b></div>
          {value!=null&&<Meter value={value} max={max} color={color}/>}
        </div>)}
      </div>
      <CoachLink onClick={()=>go('Herstel')} text={(count?'Je sportte deze week op '+count+(count===1?' dag.':' dagen.'):'Deze week zijn er nog geen trainingen geregistreerd.')+' Bekijk je herstel en dagplan.'}/>
    </div>
  </section>
}
