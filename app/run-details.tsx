import {useMemo} from 'react'
import {useApp} from './context'
import {type Activity,label,number} from './core'
import {runReport,timeString} from './run-report.js'
import {Curve} from './visuals'
type Best=Record<number,number>
const distances=[1,5,10]
export function RunDetails({a}:{a:Activity}){
  const report=useMemo(()=>runReport(a),[a])
  if(!report)return <section className="lab"><h3>Tussentijden</h3><small>Geen betrouwbare tussentijden uit dit snelheidsspoor. De metingen moeten doorlopen zonder pauzes en aansluiten bij de afstand en tijd van je activiteit.</small></section>
  const {splits,best,drift}=report
  return <section className="lab">
    <h3>Tempo per kilometer</h3>
    <Curve list={splits.map(s=>-s.pace)} ticks={splits.map((_,i)=>String(i+1))} color="var(--green)" format={n=>timeString(-n)+' /km'}/>
    <div className="labRunLine"><small>Afstand</small><small>Min/km</small><small>Hartslag</small></div>
    {splits.map((s,i)=><div className="labRunLine" key={i}>
      <span>{s.km<.99999?'+'+number(s.km,2):String(i+1)} km</span><b>{timeString(s.pace)}</b><span>{s.hr==null?'–':number(s.hr)+' bpm'}</span>
    </div>)}
    <h3>Snelste stukken</h3>
    <div className="cyclingGrid">{distances.map(k=><div key={k} className="cyclingStat"><small>{k} km</small><b>{timeString((best as Best)[k])}</b></div>)}</div>
    <p>{drift==null?'Hartslagdrift vraagt minstens 20 minuten gelijkmatig tempo en voldoende hartslagmetingen.':'Hartslag per afgelegde afstand in de tweede helft · '+(drift>0?'+':'')+number(drift,1)+'% tegenover de eerste helft.'}</p>
    <small>Schatting op basis van de gemeten snelheid en totale afstand. Hoogteverschil, wind en meetfouten kunnen het resultaat beïnvloeden.</small>
  </section>
}
export function RunRecords(){
  const {data,date,open}=useApp()
  const records=useMemo(()=>{
    const best=new Map<number,{a:Activity;time:number}>()
    for(const a of data.acts){
      if(a.date>date||a.sport!=='Hardlopen')continue
      const times=runReport(a)?.best as Best|undefined
      for(const n of distances){
        const time=times?.[n]
        if(time!=null&&time<(best.get(n)?.time??Infinity))best.set(n,{time,a})
      }
    }
    return best
  },[data.acts,date])
  return <section className="lab"><h3>Snelste stukken tot {label(date)}</h3>
    {distances.map(n=>{
      const r=records.get(n)
      return <button key={n} className="row full listline" disabled={!r} onClick={()=>r&&open('activity',undefined,r.a.id)}>
        <span>{n} km</span><small>{r&&label(r.a.date,'full')}</small><strong>{timeString(r?.time)}</strong>
      </button>
    })}
    <small>Alleen geschatte tijden uit doorlopende snelheidsmetingen. Lege waarden blijven open.</small>
  </section>
}
