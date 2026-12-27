/** @jsxImportSource ./i18n */
import {useChoice} from './choice'
import { useState } from 'react'
import { AlarmClock, BedDouble, BookOpenCheck, ChartNoAxesCombined, MoonStar } from 'lucide-react'
import { useApp } from './context'
import { habitKeys,label,number,shift,type Habit } from './core'
import { asTime,readTime } from './health'
import { followUp,habits,habitComparison,minutes,outcomes,outcomeText,sleepPlan,type HabitId,type Outcome } from './guidance'
import { Basis } from './evidence'

export function SleepCoach(){
  const {data,date,day,pref,demo,saveHealth,go}=useApp()
  const plan=sleepPlan(data,date,pref)
  const [wake,setWake]=useState(asTime(plan.rise))
  const [nap,setNap]=useState(day.loggedNap==null?'':String(day.loggedNap))
  const p=sleepPlan(data,date,pref,readTime(wake))
  return <section className="box pad stack pForecast">
    <div className="row wrap"><h2 className="inline"><MoonStar color="var(--violet)" size={22}/>Slaapcoach</h2>
      <small>Nacht naar {label(shift(date,1),'long')}</small></div>
    <div className="pSplit">
      <div><small><BedDouble size={16}/> Naar bed rond</small><b className="pLarge">{p.bed??'–'}</b></div>
      <div><small><AlarmClock size={16}/> Opstaan om</small><b className="pLarge">{asTime(p.rise)}</b></div>
    </div>
    <p>{p.bed?'Mik op '+minutes(p.planned)+' nachtrust. '+(p.awake?'Er is '+minutes(p.awake)+' extra ruimte voor wakker liggen, op basis van je voorbije nachten. ':'')+'Reken zelf ook tijd om in te slapen.':'Controleer of je slaapdoel in je dag past.'}</p>
    <div className="pSplit">
      <div><small>Tekort · {p.n} van 7 nachten gemeten</small><b>{minutes(p.short)}</b></div>
      <div><small>Gemiddeld per nacht</small><b>{minutes(p.avgSleep)}</b></div>
    </div>
    <div className="inset">
      {p.hasCoach?<p>Garmin gaf {minutes(p.base)} als slaapbehoefte. We passen hierop geen tweede inhaalregel toe.</p>:
      <p>Je doel is {minutes(p.target)} per nacht. {p.buffer?'Je sliep gemiddeld korter. Plan eventueel '+p.buffer+' minuten extra in.':
        p.n<3?'Vanaf drie gemeten nachten houden we rekening met je gemiddelde tekort.':'Houd je bedtijd en wektijd zo regelmatig mogelijk.'}</p>}
      {p.afterTraining||p.late?<p>{p.afterTraining?'Je sportte minstens anderhalf uur. ':'Je registreerde een avondtraining. '}Plan ook tijd om tot rust te komen.</p>:null}
      {p.nap!=null&&<p>Dutjes op {label(date)} · {minutes(p.nap)}. Ze blijven apart van je nacht.</p>}
    </div>
    <details className="pMore">
      <summary>Hoe plannen we je nacht?</summary>
      <p>Het tekort is de som van de gemiste minuten tegenover je doel over zeven nachten. Langere nachten en dutjes trekken we daar niet van af. Ontbrekende nachten tellen niet mee.</p>
      <p>Als Garmin geen richttijd geeft, gebruiken we je eigen doel. Bij minstens drie nachten voegen we het verschil met je gemiddelde slaapduur toe, afgerond op vijf minuten, maximaal een halfuur. Voor volwassenen plannen we minstens zeven uur.</p>
      <p>Voor wakker liggen gebruiken we de mediaan van minstens drie gemeten nachten in 28 dagen. Een opgeslagen wektijd blijft 28 dagen bruikbaar. De planning is een vuistregel en berekent geen exacte biologische slaapbehoefte.</p>
    </details>
    <Basis ids={['nightly','naps','sleep','rhythm','wear']}/>
  </section>
}

function HabitEntry(){
  const {day,date,saveHealth,demo,open}=useApp()
  const [state,set]=useState<Partial<Record<Habit,boolean>>>(day.habits??{})
  const toggle=(key:Habit,v:boolean)=>{
    const next={...state}
    if(next[key]===v)delete next[key]
    else next[key]=v
    set(next)
  }
  return <section className="box pad stack">
    <h2 className="inline"><BookOpenCheck color="var(--mint)" size={22}/>Mijn dag</h2>
    <p>{label(date,'long')} · Wat deed je deze dag? Je kunt ook gisteren invullen via de datum bovenaan.</p>
    <div>{habitKeys.map(key=><div key={key} className="pHabit">
      <span>{habits[key]}</span>
      <div role="group" aria-label={habits[key]} className="pYes">
        {[true,false].map(v=><button type="button" key={String(v)} aria-pressed={state[key]===v} onClick={()=>toggle(key,v)}>{v?'Ja':'Nee'}</button>)}
      </div>
    </div>)}</div>
    <small>Tik nogmaals om een antwoord te wissen. Een open antwoord telt niet als nee.</small>
    {demo?<small>De demo bewaart geen antwoorden.</small>:<button className="btn" onClick={()=>saveHealth({habits:Object.keys(state).length?state:undefined})}>Antwoorden bewaren</button>}
    <button className="link" onClick={()=>open('sleepLog')}>Cafeïne en slaapdagboek</button>
    <small>Late cafeïne hoort bij de nacht die eindigt op de datum van je slaapdagboek.</small>
  </section>
}
export function HabitsPanel(){
  const {data,date}=useApp()
  const [habit,choose]=useChoice<HabitId>('habit.key','long'),[outcome,target]=useChoice<Outcome>('habit.outcome','sleep')
  const [lag,wait]=useChoice('habit.lag',1),[span,setSpan]=useChoice('habit.span',90)
  const c=habitComparison(data,date,habit,outcome,span,lag)
  const format=(v?:number)=>outcomeText(outcome,v)
  const max=Math.max(1,c.first.mean??0,c.second.mean??0)
  const recoveryKey=outcome==='hrv'||outcome==='legs'?outcome:'wakeBattery'
  const course=(habit==='ride'||habit==='long'||habit==='lateFitness')?followUp(data,date,habit,span,recoveryKey):undefined
  return <div className="columns even healthCols">
    <HabitEntry key={date}/>
    <section className="box pad stack">
      <div className="row wrap">
        <h2 className="inline"><ChartNoAxesCombined size={22} color="var(--sky)"/>Mijn patronen</h2>
        <select className="period" aria-label="Periode van vergelijking" value={span} onChange={e=>setSpan(+e.target.value)}>{[30,90,180,365].map(n=><option key={n} value={n}>{n} dagen</option>)}</select>
      </div>
      <label className="control">Vergelijk dagen met en zonder
        <select value={habit} onChange={e=>choose(e.target.value as HabitId)}>
          {Object.entries(habits).map(([v,k])=><option key={v} value={v}>{k}</option>)}
        </select>
      </label>
      <div className="pair">
        <label className="control">Meting
          <select value={outcome} onChange={e=>target(e.target.value as Outcome)}>
            {Object.entries(outcomes).map(([v,k])=><option key={v} value={v}>{k}</option>)}
          </select>
        </label>
        <label className="control">Wanneer?
          <select value={lag} onChange={e=>wait(+e.target.value)}>{[1,2,3].map(n=><option key={n} value={n}>{n===1?'Dag erna':n+' dagen later'}</option>)}</select>
        </label>
      </div>
      {([c.first,c.second] as const).map((group,i)=>{
        const range=i?c.rangeB:c.rangeA
        return <div className="pPart" key={i}>
          <div className="row"><b>{i?c.no:c.yes}</b><b>{c.enough?format(group.mean):'–'}</b></div>
          {c.enough&&<div className="pRail"><span style={{width:100*(group.mean??0)/max+'%',background:i?'var(--sky)':'var(--mint)'}}/></div>}
          <small>{group.n} gekoppelde dagen{range&&c.enough?' · middelste helft '+format(range[0])+' tot '+format(range[1]):''}</small>
        </div>
      })}
      <div className="inset">
        {c.difference!=null?<p>{outcomes[outcome]} · {Math.abs(c.difference)<(outcome==='sleep'?.5:.05)?'nagenoeg gelijk':
          'gemiddeld '+format(Math.abs(c.difference))+(c.difference>0?' meer':' minder')+' in de eerste groep'}.</p>:
          <p>Vanaf vijf metingen per groep zie je gemiddelden en spreiding. Ontbrekende metingen slaan we over.</p>}
      </div>
      <small>Een verband bewijst geen oorzaak. Ook slaap, werk, andere trainingen en het moment van meten spelen mee. Een ritvergelijking telt alleen fietsdagen met bekende afstand. De krachtvergelijking gebruikt alleen krachtdagen.</small>
      {course&&<div className="inset stack">
        <h3>Tot drie dagen na je training</h3>
        <small>{outcomes[recoveryKey]} · {course.count} volledige reeksen uit {course.total} sportdagen</small>
        {!!course.medians.length&&<div className="pPath">{course.medians.map((v,i)=><div key={i}>
          <small>{i?'Dag '+i:'Start'}</small><b>{number(v,recoveryKey==='legs'?1:0)}</b>
        </div>)}</div>}
        <p>{course.description}</p>
        <small>We vergelijken de mediaan op de dag van je training met de drie volgende dagen. Alleen volledige reeksen tellen mee. Andere trainingen kunnen overlappen. Dit meet geen volledig herstel.</small>
      </div>}
      <Basis ids={['diary','self','caffeine','recovery']}/>
    </section>
  </div>
}
