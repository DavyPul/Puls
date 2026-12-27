/** @jsxImportSource ./i18n */
import { useState } from 'react'
import { MoonStar, Thermometer } from 'lucide-react'
import { label, sites, type Thermometer as Reading } from './core'
import { useApp, type HealthPatch } from './context'
import { asTime, readTime } from './health'
import { Basis } from './evidence'

function EntryIntro() {
  const {date,demo}=useApp()
  return <div>
    <strong>{label(date,'full')}</strong>
    {demo && <p className="demoNotice">Je vult je eigen gegevens in. Na het bewaren verlaat je de demo.</p>}
  </div>
}

export function SleepEntry() {
  const {date,real,saveHealth}=useApp()
  const day=real.days.find(d=>d.date===date)
  const log=day?.journal
  const [rested,setRested]=useState(log?.rested)
  const [caffeine,setCaffeine]=useState(log?.caffeine)
  const [error,warn]=useState('')
  const m=day?.sleep == null ? undefined : Math.round(day.sleep)
  return <>
    <h2 id="modalHeading" className="inline"><MoonStar color="var(--violet)" size={22}/>Slaapdagboek</h2>
    <form className="stack" onSubmit={e=>{
      e.preventDefault()
      const f=new FormData(e.currentTarget)
      const note=String(f.get('note') ?? '').trim()
      const patch:HealthPatch={journal:rested!=null || caffeine!=null || note ? {rested,caffeine,note}:undefined}
      const start=readTime(String(f.get('start'))), end=readTime(String(f.get('end')))
      if(start!==day?.sleepStart) patch.sleepStart=start
      if(end!==day?.sleepEnd) patch.sleepEnd=end
      const sleep=f.get('hours')||f.get('minutes') ? Number(f.get('hours'))*60+Number(f.get('minutes')) : undefined
      if(sleep!=null && (sleep<=0 || sleep>1440)) return warn('Controleer de slaapduur.')
      if(sleep!==m) patch.sleep=sleep
      if(!day?.journal && !patch.journal && Object.keys(patch).length===1) return warn('Vul een meting of een dagboekantwoord in.')
      saveHealth(patch)
    }}>
      <EntryIntro/>
      <p className="caption">Kies de datum waarop je wakker werd. Noteer bij voorkeur ’s ochtends hoe je je voelt.</p>
      <div className="control">
        Hoe uitgerust werd je wakker?
        <div role="group" aria-label="Uitgerust" className="seg">
          {[1,2,3,4,5].map(x=><button type="button" className={rested===x?'on':''} aria-pressed={rested===x}
            onClick={()=>setRested(rested===x?undefined:x)} key={x}>{x}</button>)}
        </div>
        <div className="row"><small>Uitgeput</small><small>Helemaal fris</small></div>
      </div>
      <div className="control">
        Cafeïne in de 6 uur voor je slaap?
        <div role="group" aria-label="Cafeïne" className="seg">
          {([true,false,undefined] as const).map((v,i)=><button type="button" key={i} className={caffeine===v?'on':''}
            aria-pressed={caffeine===v} onClick={()=>setCaffeine(v)}>{['Ja','Nee','Onbekend'][i]}</button>)}
        </div>
        <small>Zes uur is een vaste vraag voor je dagboek. De invloed hangt af van dosis, tijdstip en persoon.</small>
      </div>
      <label className="control">Notitie
        <textarea name="note" rows={2} defaultValue={log?.note} placeholder="Wat viel je op deze nacht?" maxLength={500}/>
      </label>
      <details className="entryMore" open={day?.sleep==null}>
        <summary>Slaaptijden en duur aanvullen</summary>
        <div className="pair">
          <label className="control">Ingeslapen<input type="time" name="start" defaultValue={day?.sleepStart!=null ? asTime(day.sleepStart):''}/></label>
          <label className="control">Ontwaakt<input type="time" name="end" defaultValue={day?.sleepEnd!=null ? asTime(day.sleepEnd):''}/></label>
          <label className="control">Geslapen uren<input type="number" min={0} max={24} name="hours" defaultValue={m==null?'':Math.floor(m/60)}/></label>
          <label className="control">Extra minuten<input type="number" min={0} max={59} name="minutes" defaultValue={m==null?'':m%60}/></label>
        </div>
        <p>Noteer de tijd die je echt sliep. Als je een waarde wist, verdwijnt die uit Puls. Een synchronisatie kan de tijden en duur opnieuw invullen. Je dagboek blijft bewaard.</p>
      </details>
      {error && <p role="alert" className="red">{error}</p>}
      <button className="btn">Nacht bewaren</button>
      <Basis ids={['diary','caffeine','dose']}/>
    </form>
  </>
}

export function TemperatureEntry() {
  const {date,real,saveHealth}=useApp()
  const day=real.days.find(d=>d.date===date)
  const t=day?.thermometer
  const [error,warn]=useState('')
  const [sign,setSign]=useState((day?.temp ?? 0)<0?-1:1)
  const initial=day?.temp==null?'':String(+Math.abs(day.temp).toFixed(2))
  return <>
    <h2 id="modalHeading" className="inline"><Thermometer size={22} color="var(--orange)"/>Temperatuur</h2>
    <form className="stack" onSubmit={e=>{
      e.preventDefault()
      const f=new FormData(e.currentTarget)
      const raw=String(f.get('delta')), thermometer=String(f.get('absolute'))
      const time=String(f.get('time'))
      if(thermometer && readTime(time)==null) return warn('Vul het tijdstip van de thermometermeting in.')
      if(!raw && !thermometer && day?.temp==null && !t) return warn('Vul minstens één temperatuur in.')
      const patch:HealthPatch={}
      if((raw==='')!==(initial==='') || Number(raw)!==Number(initial) || (raw && Math.sign(day?.temp || sign)!==sign)){
        patch.temp=raw ? sign*Number(raw) : undefined
        patch.tempManual=raw ? true : undefined
      }
      patch.thermometer=thermometer ? {time,site:String(f.get('site')) as Reading['site'], celsius:Number(thermometer)}:undefined
      saveHealth(patch)
    }}>
      <EntryIntro/>
      <section className="inset stack">
        <h3>Huid tijdens de slaap</h3>
        <p className="caption">Neem alleen het verschil in °C over uit Garmin Connect bij Slaap. Kies zelf het teken.</p>
        <div role="group" aria-label="Richting huidtemperatuur" className="seg">
          {[-1,1].map(n=><button key={n} type="button" className={sign===n?'on':''}
            onClick={()=>setSign(n)} aria-pressed={sign===n}>{n<0?'− Lager':'+ Hoger'}</button>)}
        </div>
        <label className="control">Afwijking (°C)<input name="delta" type="number" inputMode="decimal" step=".01" min={0} max={10} placeholder="bv. 0,3" defaultValue={initial}/></label>
      </section>
      <section className="inset stack">
        <h3>Eigen thermometer</h3>
        <label className="control">Lichaamstemperatuur (°C)<input name="absolute" type="number" step=".01" min={20} max={50} inputMode="decimal" placeholder="bv. 36,7" defaultValue={t?.celsius}/></label>
        <div className="pair">
          <label className="control">Tijdstip<input type="time" name="time" defaultValue={t?.time}/></label>
          <label className="control">Plaats<select name="site" defaultValue={t?.site}>{sites.map(s=><option key={s}>{s}</option>)}</select></label>
        </div>
        <small>Je kunt één thermometerwaarde per dag bewaren.</small>
      </section>
      <small>Een veld leegmaken verwijdert die meting uit Puls. Garmin kan de huidafwijking bij een volgende sync bijwerken.</small>
      {error && <p role="alert" className="red">{error}</p>}
      <button className="btn">Temperatuur bewaren</button>
      <Basis ids={['wrist','thermometer','device']}/>
    </form>
  </>
}
