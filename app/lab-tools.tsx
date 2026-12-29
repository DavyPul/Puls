import {useState} from 'react'
import {useApp} from './context'
import {useScene,seasonFor,seasons,SeasonChoice} from './season'
import {number} from './core'
import {classicRecovery,recovery} from './guidance'
import {selfTest} from './local-records'
import {simulate} from './session.js'
import {ThemeSelector} from './theme'

export function QuickCheck(){
  const {day,saveHealth,demo,open}=useApp()
  const choices=['Erg moe','Moe','Gewoon','Goed','Zeer goed']
  return <details className="pMore">
    <summary>Korte check-in{day.labCheck?' · '+choices[day.labCheck-1]:''}</summary>
    {demo?<button className="link" onClick={()=>open('connect',undefined,'files')}>Open je eigen gegevens om je gevoel te bewaren</button>:<>
      <div className="labChecks">{choices.map((name,i)=><button key={name} title={name} aria-label={name}
        aria-pressed={i+1===day.labCheck} onClick={()=>saveHealth({labCheck:i+1===day.labCheck?undefined:i+1})}>{i+1}</button>)}</div>
      <small>1 · erg moe tot 5 · zeer goed. Tik nogmaals om te wissen.</small>
    </>}
    <button className="link" onClick={()=>open('checkin')}>Uitgebreide check-in</button>
  </details>
}
export function LabTools(){
  const {open,go,data,pref,day,real,today}=useApp()
  const [status,show]=useState(''),[busy,wait]=useState(false)
  const i=seasonFor(today,useScene())
  async function perform(task:()=>Promise<string>){
    wait(true)
    try{show(await task())}catch(e){show(e instanceof Error&&e.message.length<160?e.message:'De controle is mislukt.')}
    finally{wait(false)}
  }
  return <>
    <h2 id="modalHeading">Nieuw in Puls v26</h2>
    <div className="stack">
      <small>29 december 2026 · Sinds v25</small>
      <section className="inset stack">
        <h3>Nieuw</h3>
        <p>Je fietsrit toont namen bij herkende hellingen. Je kunt zelf een naam bewaren. Extra kaartgegevens van OpenStreetMap via OpenFreeMap vragen eerst je toestemming.</p>
        <p>Geef met een korte check-in aan hoe je je voelt. Bekijk ook je nieuwe loopanalyses en de uitleg bij je herstel.</p>
        <p>Vandaag volgt de seizoenen, met aparte foto’s voor het lichte en donkere thema. De oorspronkelijke piste blijft beschikbaar.</p>
      </section>
      <section className="inset stack">
        <h3>Aangepast</h3>
        <p>De conditiegrafiek gebruikt automatisch Garmin-belasting bij minstens 90% dekking en één of meer positieve scores. Anders zie je minuten.</p>
        <p>Puls bewaart dagen, activiteiten en meetpunten apart. Je lokale historiek wordt bij de eerste start omgezet. Back-ups worden in delen verwerkt.</p>
        <p>Garmin-aanvragen hergebruiken tijdelijk een versleuteld toegangsbewijs in dit tabblad. Bij een limiet wacht Puls met nieuwe aanvragen.</p>
      </section>
      <button className="btn quiet" onClick={()=>open('klimtest')}>Vijf Vlaamse hellingen</button>
      <button className="btn quiet" onClick={()=>open('connect',undefined,'files')}>Puls-back-up inlezen</button>
      <section className="inset stack"><h3>Vandaag · {i<0?'Origineel':seasons[i]}</h3>
        <ThemeSelector/><SeasonChoice/>
      </section>
      <section className="inset stack"><h3>Herstel vergelijken</h3>
        <div className="row"><span>Puls v25</span><strong>{number(classicRecovery(data,day,pref).score)}</strong></div>
        <div className="row"><span>Puls v26</span><strong>{number(recovery(data,day,pref).score)}</strong></div>
        <small>De twee schalen verschillen. De nieuwe score is een experimentele indicatie. Een verschil in punten is geen verandering van je gezondheid.</small>
        <button className="link" onClick={()=>go('Herstel','Coach')}>Bekijk de berekening</button>
        <button className="link" onClick={()=>open('sources')}>Wetenschappelijke bronnen</button>
      </section>
      <button className="link" onClick={()=>open('weigh')}>Weging toevoegen</button>
      <button className="link" onClick={()=>open('records')}>Persoonlijke records</button>
      <button className="link" onClick={()=>open('cloud')}>Online opslag</button>
      <section className="inset stack">
        <h3>Lokale gegevens</h3>
        <small>{real.days.length} dagen · {real.acts.length} activiteiten</small>
        <button className="link" disabled={busy} onClick={()=>perform(async()=>[await selfTest(),await simulate()].join(' '))}>Test opslag en gesimuleerde Garmin-aanvragen</button>
        <small role="status">{busy?'Bezig…':status}</small>
      </section>
    </div>
  </>
}
