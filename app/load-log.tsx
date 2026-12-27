/** @jsxImportSource ./i18n */
import { useState } from 'react'
import { Dumbbell, Gauge } from 'lucide-react'
import { useApp } from './context'
import { actsFor, label, shift, sum, number, values, type Activity, type Lift } from './core'
import { strengthEstimate,sessionEffort } from './guidance'
import { Basis } from './evidence'
import { Curve } from './visuals'
import { strengthSession } from './health'

export function EffortLog({a}:{a:Activity}){
  const {edit,demo,toast}=useApp()
  const [whole,setWhole]=useState(a.rpe),[muscle,setMuscle]=useState(a.muscleRpe)
  const score=sessionEffort({...a,rpe:whole})
  const picker=(name:string,value:number|undefined,set:(x?:number)=>void)=>
    <label className="control">{name}
      <select value={value??''} onChange={e=>set(e.target.value===''?undefined:+e.target.value)} disabled={demo}>
        <option value="">Onbekend</option>
        {['Geen','Heel licht','Licht','Matig','Redelijk zwaar','Zwaar','Zwaar','Zeer zwaar','Zeer zwaar','Bijna maximaal','Maximaal'].map((t,i)=><option key={i} value={i}>{i} · {t}</option>)}
      </select>
    </label>
  return <details className="pMore inset">
    <summary><Gauge size={18}/>Inspanning {a.rpe!=null?'· '+a.rpe+'/10':'invullen'}</summary>
    <div className="stack">
      <p>Hoe zwaar voelde de hele sessie? Geef ook je spieren apart een score, bijvoorbeeld na het tillen.</p>
      <div className="pair">{picker('Hele sessie',whole,setWhole)}{picker('Spieren',muscle,setMuscle)}</div>
      {score!=null&&<p>Sessiebelasting <b>{number(score)} pt</b> · {number(a.sec/60,1)} min × {whole}.</p>}
      {!demo?<button className="btn quiet" onClick={()=>{edit({...a,rpe:whole,muscleRpe:muscle});toast('Inspanning bewaard.')}}>Bewaren</button>:<small>Je bekijkt een voorbeeld.</small>}
      <Basis ids={['effort']}/>
    </div>
  </details>
}
export function EffortSummary({n}:{n:number}){
  const {data,date,go}=useApp()
  const all=actsFor(data,shift(date,1-n),date)
  const load=values(all.map(a=>sessionEffort(a)))
  const muscular=all.filter(a=>a.muscleRpe!=null)
  const gym=muscular.filter(strengthSession)
  return <section className="box pad stack">
    <h2 className="inline"><Gauge size={21} color="var(--teal)"/>Ervaren belasting</h2>
    <div className="pSplit">
      <div><small>Sessies · {load.length} / {all.length}</small><b>{load.length?number(sum(load))+' pt':'–'}</b></div>
      <div><small>Spieren · {muscular.length} scores</small><b>{muscular.length?number(sum(muscular.map(a=>a.muscleRpe))/muscular.length,1)+'/10':'–'}</b></div>
    </div>
    <p>{gym.length?'Bij krachttraining was je gemiddelde spierinspanning '+number(sum(gym.map(a=>a.muscleRpe))/gym.length,1)+'/10. ':''}Open een activiteit en kies Inspanning om je score in te vullen.</p>
    <button className="link" onClick={()=>go('Activiteiten')}>Mijn activiteiten</button>
    <Basis ids={['effort']}/>
  </section>
}
export function StrengthCurve({entries,name}:{entries:{activity:Activity;rows:Lift[]}[];name:string}){
  const series=entries.map(e=>strengthEstimate(e.rows)).reverse()
  if(!values(series).length||name==='Onbekend')return null
  return <details className="pMore inset">
    <summary><Dumbbell size={18}/>Geschatte 1RM · {number(series.findLast(x=>x!=null),1)} kg</summary>
    <div className="stack">
      <small>Hoogste schatting per sessie voor {name}. Alleen sets met gewicht en 1 tot 10 herhalingen tellen mee.</small>
      <Curve list={series} color="var(--violet)" ticks={entries.map(e=>label(e.activity.date)).reverse()} format={v=>number(v,1)+' kg'}/>
      <p>Brzycki schat je maximum voor één herhaling als gewicht × 36 / (37 − herhalingen). Lichte sets kunnen het onderschatten. Gebruik de trend en probeer dit gewicht niet op basis van de schatting.</p>
      <Basis ids={['max','weights']}/>
    </div>
  </details>
}
