/** @jsxImportSource ./i18n */
import {locale} from './locale'
import {useChoice} from './choice'
import { useState } from 'react'
import { StrengthCurve, EffortSummary } from './load-log'
import { ChevronRight, CopyPlus, Dumbbell, Pencil, Plus, Trash2, Activity as Pulse } from 'lucide-react'
import { dur, label, number, shift, sum, values, type Activity, type Lift } from './core'
import { useApp } from './context'
import { exercises, fitnessReport, liftVolume, movementWeek, sessionStats } from './health'
import { Basis } from './evidence'
import { periods, Period } from './night'
import { Curve, Meter } from './visuals'
import { DataLine } from './analysis'

const kg=(v?:number)=>v==null?'–':v.toLocaleString(locale,{maximumFractionDigits:2})+' kg'
const nameOf=(x:Lift)=>x.name==='Onbekend'?'Oefening onbekend':x.name
const setInfo=(x:Lift)=>[x.reps!=null?x.reps+' ×':'– ×',kg(x.kg)].join(' ')

export function LiftLog({a}:{a:Activity}){
  const {edit,demo,toast,syncDetail,busy}=useApp()
  const [state,setState]=useState<{index:number;row?:Lift}>()
  const [confirm,ask]=useState<number>()
  const [message,warn]=useState('')
  const {rows,sets,reps,volume}=sessionStats(a)
  const manual=!!a.lifts?.length
  const suggestions=[...new Set(rows.map(r=>r.name).filter(n=>n!=='Onbekend'))]
  function save(list:Lift[]) {
    if(list.length>2000) return warn('Deze lijst bevat te veel sets.')
    edit({...a,lifts:list.length ? list:undefined})
    setState(undefined)
    ask(undefined)
    warn('')
    toast(list.length?'Sets bewaard.':'Eigen lijst verwijderd.')
  }
  return <section className="inset stack">
    <div className="row wrap"><h3 className="inline"><Dumbbell size={19} color="var(--teal)"/>Sets en gewichten</h3>
      {!demo && <button className="link" onClick={()=>{setState({index:-1});ask(undefined)}}><Plus size={17}/>Set</button>}
    </div>
    <div className="summary">
      <div><small>Sets</small><b>{number(sets)}</b></div>
      <div><small>Herhalingen</small><b>{number(reps)}</b></div>
      <div><small>Volume</small><b>{kg(volume.kg)}</b></div>
    </div>
    {rows.length>0?<div className="healthHistory">
      {rows.map((r,i)=><div className="setRow" key={i}>
        <div className="row wrap">
          <div className="wide"><b>{i+1}. {nameOf(r)}</b><small>{setInfo(r)}</small></div>
          {!demo && <div className="inline">
            <button type="button" className="iconbtn" aria-label={'Set '+(i+1)+' herhalen'} onClick={()=>save([...rows,{...r}])}><CopyPlus size={17}/></button>
            <button type="button" className="iconbtn" aria-label={'Set '+(i+1)+' aanpassen'} onClick={()=>{setState({index:i,row:r});ask(undefined)}}><Pencil size={16}/></button>
            {manual && <button type="button" className="iconbtn" aria-label={'Set '+(i+1)+' verwijderen'} onClick={()=>{ask(i);setState(undefined)}}><Trash2 size={16}/></button>}
          </div>}
        </div>
        {confirm===i && <div className="row wrap">
          <button className="link red" onClick={()=>save(rows.filter((_,j)=>j!==i))}>Set {i+1} verwijderen</button>
          <button className="link" onClick={()=>ask(undefined)}>Annuleren</button>
        </div>}
      </div>)}
    </div>:<small>Geen losse sets beschikbaar. Je kunt oefeningen zelf toevoegen.</small>}
    {a.garminId && !!a.points?.length && !a.fitSets?.length && !demo &&
      <button className="btn quiet" disabled={!!busy} onClick={()=>void syncDetail(a)}>Sets uit FIT ophalen</button>}
    {!demo && <>
      <small>{manual?'Puls gebruikt je eigen lijst. ':rows.length?'Je ziet de actieve sets uit het FIT-bestand. ':''}
        {a.fitSets?.length || a.sets || a.reps?'Na een wijziging vervangt je eigen lijst de geïmporteerde totalen. De oorspronkelijke gegevens blijven bewaard.':''}</small>
      {state && <form className="stack" key={state.index} onSubmit={event=>{
        event.preventDefault()
        const f=new FormData(event.currentTarget)
        const name=String(f.get('name')).trim()
        if(!name) return warn('Vul de oefening in.')
        const row={name,reps:Number(f.get('reps')),kg:f.get('kg')?Number(f.get('kg')):undefined}
        save(state.index<0?[...rows,row]:rows.map((v,i)=>i===state.index?row:v))
      }}>
        <label className="control">Oefening<input list="knownLifts" placeholder="Bijvoorbeeld squat" name="name" required maxLength={90} defaultValue={state.row?.name}/></label>
        <datalist id="knownLifts">{suggestions.map(v=><option key={v}>{v}</option>)}</datalist>
        <div className="pair">
          <label className="control">Herhalingen<input type="number" name="reps" required min={1} max={100000} defaultValue={state.row?.reps}/></label>
          <label className="control">Gewicht (kg)<input type="number" step=".01" inputMode="decimal" name="kg" min={0} max={5000} defaultValue={state.row?.kg}/></label>
        </div>
        <small>Gebruik telkens het totale externe gewicht. Laat het gewicht leeg bij een oefening met alleen je lichaamsgewicht.</small>
        <div className="row wrap">
          <button className="btn">{state.index<0?'Set toevoegen':'Set bewaren'}</button>
          <button type="button" className="link" onClick={()=>setState(undefined)}>Annuleren</button>
        </div>
      </form>}
      {message && <small role="alert">{message}</small>}
      {manual && (!!a.fitSets?.length || a.sets!=null || a.reps!=null) && (confirm===-1?
        <div className="row wrap"><button className="link red" onClick={()=>save([])}>Eigen lijst wissen en herstellen</button>
          <button className="link" onClick={()=>ask(undefined)}>Annuleren</button></div>:
        <button className="link" onClick={()=>ask(-1)}>Originele gegevens herstellen</button>)}
    </>}
    {volume.n>0 && <small>Volume op basis van {volume.n} sets met gewicht en herhalingen.</small>}
  </section>
}

function ExerciseReport({sessions}:{sessions:Activity[]}){
  const {open}=useApp()
  const [name,choose]=useState('')
  const groups=exercises(sessions)
  const chosen=groups.find(row=>row.name===name) ?? groups[0]
  if(!chosen) return <section className="box pad stack">
    <h2>Per oefening</h2>
    <p>Je volume verschijnt als het Garmin-bestand gewichten en herhalingen bevat.</p>
    <p className="caption">Als Garmin geen details meestuurt, kun je ook het originele FIT-bestand met actieve sets importeren.</p>
    <Basis ids={['weights','api']}/>
  </section>
  const entries=chosen.entries.map(v=>{
    const weights=values(v.rows.map(s=>s.kg))
    const max=weights.length ? Math.max(...weights):undefined
    const reps=v.rows.every(r=>r.reps!=null)?sum(v.rows.map(r=>r.reps)):undefined
    return {...v,max,reps,volume:liftVolume(v.rows)}
  })
  const best=values(entries.map(v=>v.max))
  return <section className="box pad stack">
    <div className="row wrap"><h2>Per oefening</h2>
      <select value={chosen.name} aria-label="Oefening vergelijken" onChange={e=>choose(e.target.value)}>
        {groups.map(x=><option key={x.name}>{x.name}</option>)}
      </select>
    </div>
    <div><small>Hoogste gewicht per set · {entries.length} {entries.length===1?'sessie':'sessies'}</small>
      <div className="stat">{best.length?kg(Math.max(...best)):'–'}</div>
    </div>
    <StrengthCurve entries={entries} name={chosen.name}/>
    {best.length>1 && <Curve key={chosen.name} list={entries.map(v=>v.max).reverse()} color="var(--teal)"
      ticks={entries.map(v=>label(v.activity.date)+' · '+v.activity.clock).reverse()} format={kg}/>}
    <div className="healthHistory">
      {entries.map(({activity:a,rows,reps,max,volume})=><button key={a.id} className="row full listline" onClick={()=>open('activity',undefined,a.id)}>
        <span className="wide"><b>{label(a.date)}</b><small>{rows.length} sets · {number(reps)} herh.</small></span>
        <span className="healthRight"><b>{kg(max)}</b><small>Volume · {kg(volume.kg)}</small></span>
        <ChevronRight size={16}/>
      </button>)}
    </div>
    <p className="caption">Vergelijk dezelfde oefening bij een gelijkaardig aantal herhalingen. Een FIT-bestand kan varianten onder één categorie groeperen. Je kunt de oefennaam aanpassen.</p>
    <Basis ids={['weights']}/>
  </section>
}

function Movement(){
  const {data,date}=useApp()
  const week=movementWeek(data,date)
  return <section className="box pad stack">
    <h2 className="inline"><Pulse size={21} color="var(--mint)"/>Alle sporten · 7 dagen</h2>
    <div>
      <DataLine name="Sportactiviteiten" val={number(week.sessions)}/>
      <DataLine name="Geregistreerde tijd" val={week.sessions?dur(week.duration):'–'}/>
      <DataLine name="Dagen met krachttraining" val={number(week.days)}/>
      <DataLine name="Intensiteitsminuten" val={number(week.minutes)}/>
    </div>
    <small>Intensiteitsminuten uit {week.recorded} van de 7 dagoverzichten. De totale sportduur zegt op zichzelf niets over de intensiteit.</small>
    <div className="inset sleepTip">
      <h3>Wat adviseert de WHO?</h3>
      <p>Voor volwassenen geldt per week 150 tot 300 minuten matig intensieve aerobe beweging of 75 tot 150 minuten intensieve beweging, of een gelijkwaardige combinatie.</p>
      <p>Daarnaast adviseert de WHO op minstens twee dagen spierversterkende oefeningen voor alle grote spiergroepen, op minstens matige intensiteit.</p>
      <p>Je ziet hier {week.days} {week.days===1?'krachttrainingsdag':'krachttrainingsdagen'}. Controleer zelf welke spiergroepen je trainde. Puls kan de intensiteit en volledigheid niet verifiëren.</p>
    </div>
    <Basis ids={['activity','strength']}/>
  </section>
}

export function FitnessPanel(){
  const {date,data,open}=useApp()
  const [index,change]=useChoice('fitness.index1',1), n=periods[index]
  const r=fitnessReport(data,date,n)
  const blocks=Array.from({length:n/7},(_,i)=>{
    const end=shift(date,-i*7)
    return {end,...fitnessReport(data,end,7)}
  })
  const max=Math.max(1,...blocks.map(w=>w.duration))
  const count=r.sessions.length
  return <>
    <Period index={index} change={change}/>
    <div className="columns even healthCols">
      <section className="box pad stack">
        <div className="row wrap">
          <h2 className="inline"><Dumbbell size={21} color="var(--teal)"/>Fitness</h2>
        </div>
        <div className="row wrap">
          <div><small>Fitnesstijd · {count} {count===1?'sessie':'sessies'}</small><div className="stat">{count?dur(r.duration):'–'}</div></div>
          <div className="healthRight"><small>Krachtdagen</small><div className="stat">{r.days}</div></div>
        </div>
        <div className="summary">
          <div><small>Sets</small><b>{number(r.sets)}</b></div>
          <div><small>Herhalingen</small><b>{number(r.reps)}</b></div>
          <div><small>Volume</small><b>{kg(r.volume.kg)}</b></div>
        </div>
        {count>0 && <small>Sets bekend voor {r.setCount}/{count} sessies, herhalingen voor {r.repCount}/{count}. Volume telt gewicht × herhalingen op voor {r.volume.n} sets met beide waarden.</small>}
        <p>Fitness omvat ook cardio, HIIT en de crosstrainer. Bij krachtdagen telt elke datum met een herkenbare krachttraining slechts één keer.</p>
        <div className="inset sleepTip">
          <h3>Je trainingen bijhouden</h3>
          <p>Synchroniseer je toestel via Garmin Connect. Open hieronder een training om sets uit het FIT-bestand op te halen of ze zelf toe te voegen.</p>
          <p>Houd gewicht en herhalingen per oefening bij. Samen geven die meer context dan alleen het totaal verplaatste gewicht.</p>
        </div>
        <Basis ids={['weights','band','api']}/>
      </section>
      <section className="box pad stack">
        <h2>Je fitnessactiviteiten</h2>
        {count===0?<p>Geen fitnessactiviteiten in deze periode. Nieuwe trainingen verschijnen na de Garmin-sync.</p>:<div className="healthHistory">
          {r.sessions.map(a=>{
            const s=sessionStats(a)
            return <button key={a.id} className="row full listline" onClick={()=>open('activity',undefined,a.id)}>
              <span className="wide"><b translate="no">{a.name}</b><small>{label(a.date)} · {a.clock} · {dur(a.sec)}</small></span>
              <span>{s.sets!=null?s.sets+' sets':'Details'}</span><ChevronRight size={17}/>
            </button>
          })}
        </div>}
        <h3>Fitnesstijd per 7 dagen</h3>
        <div className="healthHistory">
          {blocks.map(w=><div className="weekLift" key={w.end}>
            <div className="row"><small>{label(shift(w.end,-6))} – {label(w.end)}</small>
              <b>{w.sessions.length?dur(w.duration):'–'} · {w.days}× kracht</b>
            </div>
            <Meter color="var(--teal)" value={w.duration} max={max}/>
          </div>)}
        </div>
        <small>Per blok zie je de totale fitnesstijd en het aantal dagen met krachttraining. Lege blokken hebben geen geregistreerde sessies.</small>
      </section>
    </div>
    <div className="columns even healthCols">
      <ExerciseReport key={n} sessions={r.sessions}/>
      <div className="stack"><EffortSummary n={n}/><Movement/></div>
    </div>
  </>
}
