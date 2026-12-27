/** @jsxImportSource ./i18n */
import {useChoice} from './choice'
import { useState } from 'react'
import { ArrowUpRight, BedDouble, BookHeart, Coffee, Dumbbell, MoonStar, Plus, RefreshCw, Sunrise, Thermometer, Timer } from 'lucide-react'
import { daysFor, label, metricLabels, number, shift, show, sites, type Day, type Key } from './core'
import { useApp } from './context'
import { asTime, fitnessReport, sleepReport, summarize } from './health'
import { Basis, SourcesLink } from './evidence'
import { DataLine, Seg } from './analysis'
import { Curve } from './visuals'

export const periods = [7,28,84]
export function Period({index,change}:{index:number;change:(i:number)=>void}) {
  const {date}=useApp()
  return <div className="row wrap periodPick">
    <Seg opts={periods.map(n=>n+' dagen')} value={index} change={change}/>
    <small>{label(shift(date,1-periods[index]))} – {label(date,'full')}</small>
  </div>
}
const skin = (v?:number) => v == null ? '–' : show('temp',v)+' °C'
const reading = (v?:number) => v == null ? '–' : number(v,2)+' °C'
const min = (v?:number) => v==null?'–':number(v)+' min'
const asleep = (v?:number) => show('sleep',v)
const rest = (v?:number) => v==null?'–':number(v,1)+'/5'
const difference = (minutes:number, words:string[]) =>
  Math.abs(minutes)<.5 ? 'evenveel' : number(Math.abs(minutes))+' min '+words[minutes>0?0:1]

export function HealthStrip() {
  const {day,date,data,go}=useApp()
  const count=fitnessReport(data,date,7).sessions.length
  const entries = [
    {name:'Slaap',icon:MoonStar, value:day.sleep ? asleep(day.sleep):'–', sub:'Je nacht', color:'var(--violet)'},
    {name:'Temperatuur',icon:Thermometer, value:day.temp!=null?skin(day.temp):day.thermometer?reading(day.thermometer.celsius):'–', sub:day.temp==null && day.thermometer?'Thermometer':'Huid · verschil', color:'var(--orange)'},
    {name:'Fitness',icon:Dumbbell, value:count===1?'1 sessie':count+' sessies',sub:'Laatste 7 dagen',color:'var(--teal)'}
  ] as const
  return <section className="healthHome">
    <div className="row section"><h2>Gezondheid</h2><SourcesLink/></div>
    <div className="healthStrip">
      {entries.map(t=><button className="box" key={t.name} onClick={()=>go('Herstel',t.name)}>
        <span className="row"><t.icon size={22} color={t.color}/><ArrowUpRight size={16}/></span>
        <span>{t.name}</span><b>{t.value}</b><small>{t.sub}</small>
      </button>)}
    </div>
  </section>
}

const chartTypes=['sleep','score','awake','hrv','rested'] as const
const chartNames=['Slaapduur','Slaapscore','Wakker','HRV']
export function SleepPanel(){
  const {day,data,date,pref,open}=useApp()
  const [index,change]=useChoice('night.index1',1), n=periods[index]
  const [metric,setMetric]=useChoice('night.metric',0)
  const k=chartTypes[metric]
  const dates=daysFor(data,date,n)
  const r=sleepReport(dates,pref.sleep)
  const prev=sleepReport(daysFor(data,shift(date,-n),n),pref.sleep).duration
  const {duration:d,ends,starts}=r
  const target=ends.n>=3 && ends.center!=null?asTime(ends.center-pref.sleep*60):undefined
  const count=d.n-r.underSeven
  const smallSample=d.n<3
  return <>
    <Period index={index} change={change}/>
    <div className="columns even healthCols">
      <section className="box pad stack">
        <div className="row wrap">
          <h2 className="inline"><MoonStar size={21} color="var(--violet)"/>Je slaap</h2>
        </div>
        <div className="row wrap">
          <div><small>Nacht tot {label(date)}</small>
            <div className="stat">{day.sleep ? asleep(day.sleep):'–'}</div>
            <small>{asTime(day.sleepStart)} – {asTime(day.sleepEnd)}</small>
          </div>
          <div className="healthRight"><small>Gemiddeld · {d.n}/{n} nachten</small>
            <div className="stat">{asleep(d.mean)}</div>
            <small>{r.awake.n ? 'Wakker · '+min(r.awake.mean)+' ('+r.awake.n+')':'Geen waaktijd gemeten'}</small>
          </div>
        </div>
        <div className="row wrap">
          <h3>Verloop</h3>
          <select aria-label="Slaapgrafiek" value={metric} onChange={e=>setMetric(+e.target.value)}>
            {chartNames.map((x,i)=><option key={i} value={i}>{x}</option>)}
          </select>
        </div>
        <Curve key={k+n} list={dates.map(v=>k==='rested'?v.journal?.rested:v[k])}
          ticks={dates.map(v=>label(v.date))} color={k==='rested'?'var(--mint)':metricLabels[k][2]}
          format={v=>k==='rested'?rest(v):show(k,v)+(k==='hrv'?' ms':k==='score'?'/100':'')}/>
        {d.mean!=null && prev.mean!=null && prev.n>=3 && !smallSample ?
          <p>Je sliep gemiddeld <b>{difference(d.mean-prev.mean,['meer','minder'])}</b> vergeleken met de vorige {n} dagen ({asleep(prev.mean)} over {prev.n} nachten).</p>:
          <p className="caption">Vanaf drie gemeten nachten in beide periodes vergelijkt Puls de gemiddelde duur. Ontbrekende metingen tellen nooit als nul.</p>}
        <div>
          <DataLine name="Minstens 7 uur" val={d.n?count+' van '+d.n:'–'}/>
          <DataLine name={'Eigen doel · '+asleep(pref.sleep*60)} val={d.n?r.goalReached+' van '+d.n:'–'}/>
        </div>
        <Basis ids={['sleep','stages','wear']}/>
      </section>
      <section className="box pad stack">
        <h2 className="inline"><Timer size={21} color="var(--sky)"/>Gemiddelde slaaptijden</h2>
        <div className="pair clockPair">
          {[starts,ends].map((s,i)=><div className="inset" key={i}>
            {i?<Sunrise color="var(--orange)" size={22}/>:<BedDouble color="var(--violet)" size={22}/>}
            <small>{i?'Ontwaakt':'Ingeslapen'}</small>
            <b>{asTime(s.center)}</b><small>{s.n} {s.n===1?'meting':'metingen'}</small>
          </div>)}
        </div>
        <div>
          <DataLine name="Variatie inslapen" val={min(starts.spread)}/>
          <DataLine name="Variatie ontwaken" val={min(ends.spread)}/>
          <DataLine name={'Ma t.e.m. vr ('+r.work.n+')'} val={asTime(r.work.center)}/>
          <DataLine name={'Za en zo ('+r.free.n+')'} val={asTime(r.free.center)}/>
        </div>
        {r.weekendDiff!=null && <p>In het weekend werd je gemiddeld <b>{Math.abs(r.weekendDiff)<.5?'rond hetzelfde uur':difference(r.weekendDiff,['later','vroeger'])}</b> wakker dan op weekdagen.</p>}
        <small>De tijden zijn gemiddelden. Variatie is het gemiddelde aantal minuten dat je daarvan afwijkt, vanaf drie metingen. Bij sterk verspreide tijdstippen kan een gemiddelde ontbreken.</small>
        <div className="inset sleepTip">
          <h3>Wat kun je proberen?</h3>
          {smallSample ? <p>Je slaapritme verschijnt vanaf drie gemeten nachten.</p>:
            <>
              {r.underSeven>0 && <p>Je sliep {r.underSeven} van de {d.n} nachten minder dan 7 uur. Voor volwassenen van 18 tot 60 jaar is regelmatig minstens 7 uur het algemene advies.</p>}
              <p>{r.underSeven>=d.n/2?'Probeer meer tijd voor je nachtrust vrij te houden. ':''}Kies een vast uur om op te staan dat ook in het weekend haalbaar is. Kijk na een week hoe uitgerust je wakker wordt.</p>
              {target && <p>Om je eigen doel van {asleep(pref.sleep*60)} te halen bij ontwaken om {asTime(ends.center)}, zou je rond <strong>{target}</strong> al moeten slapen. Voor inslapen en wakker liggen heb je extra tijd nodig.</p>}
            </>}
        </div>
        <Basis ids={['rhythm','review','sleep','diary']}/>
      </section>
    </div>

  </>
}

function SkinGraph({days}:{days:Day[]}) {
  const {choose,date}=useApp()
  const [picked,pick]=useState<number>()
  const i=picked ?? days.findLastIndex(d=>d.temp!=null)
  if(i<0) return <p className="inset">Hier verschijnt je temperatuurverloop zodra je een eerste nachtelijke afwijking bewaart of synchroniseert.</p>
  const current=days[i]
  const max=Math.max(.1,...days.map(d=>Math.abs(d.temp ?? 0)))
  return <div className="skinGraph">
    <div className="row">
      <b>{label(current.date)} · {current.temp!=null ? skin(current.temp):'Geen meting'}</b>
      {current.date!==date && <button className="link" onClick={()=>choose(current.date)}>Open dag</button>}
    </div>
    <div className="tempGraph">
      <div className="tempAxis"><small>+{number(max,2)}</small><small>0 °C</small><small>−{number(max,2)}</small></div>
      <div className="tempRange">
        <div className="tempBars" aria-hidden="true">
          {days.map((d,j)=><span key={j} className={j===i?'current':''}>
            {d.temp!=null && <i style={{
              height:Math.abs(d.temp)/max*50+'%', top:d.temp>0?'auto':'50%',bottom:d.temp>0?'50%':'auto',
              background:d.temp>0?'var(--orange)':d.temp<0?'var(--sky)':'var(--label)'
            }}/>}
          </span>)}
        </div>
        <input aria-label="Nacht op de temperatuurgrafiek" type="range" min={0} max={days.length-1}
          value={i} aria-valuetext={label(current.date)+' '+skin(current.temp)} onChange={e=>pick(+e.target.value)}/>
      </div>
    </div>
    <div className="row"><small>{label(days[0].date)}</small><small>Schuif over de grafiek</small><small>{label(date)}</small></div>
  </div>
}

function ContextTable(){
  const {data,date,day}=useApp()
  const before=daysFor(data,shift(date,-1),28)
  const metrics:Key[]=['temp','sleep','hrv','rest','breath','stress']
  const unit=(k:Key,v?:number)=>v==null?'–':k==='temp'?skin(v):show(k,v)+(k==='hrv'?' ms':k==='rest'?' bpm':k==='breath'?'/min':'')
  return <section className="box pad stack">
    <h2>Je nacht in context</h2>
    <p>Vergelijk de gekozen dag en nacht met de middelste waarde van de 28 dagen ervoor.</p>
    <div className="healthTable">
      <div><small>Meting</small><b>{label(date)}</b><b>Mediaan</b></div>
      {metrics.map(k=>{
        const hist=summarize(before.map(d=>d[k]))
        return <div key={k}>
          <span>{k==='temp'?'Huid Δ':metricLabels[k][0]}</span>
          <b>{unit(k,day[k])}</b>
          <b>{unit(k,hist.n>=7?hist.median:undefined)}<small>{hist.n}/28 dagen</small></b>
        </div>
      })}
    </div>
    <small>De mediaan verschijnt vanaf zeven metingen per rij. De huidwaarden zijn al afwijkingen ten opzichte van Garmins eigen referentie. Rusthartslag en stress zijn dagwaarden.</small>
    <div className="inset sleepTip">
      <h3>Temperatuur aan je pols</h3>
      <p>Ook je omgeving en slaaphouding kunnen de temperatuur aan de pols beïnvloeden. Uit deze cijfers kun je geen koorts of ziekte afleiden.</p>
    </div>
    <Basis ids={['wrist','hrv','wear','device']}/>
  </section>
}


export function TemperaturePanel(){
  const {data,date,day,open,syncNight,connected,demo,busy}=useApp()
  const [index,change]=useChoice('night.index2',1), n=periods[index]
  const days=daysFor(data,date,n)
  const stats=summarize(days.map(d=>d.temp))
  return <>
    <Period index={index} change={change}/>
    <div className="columns even healthCols">
      <section className="box pad stack">
        <div className="row wrap">
          <h2 className="inline"><Thermometer size={21} color="var(--orange)"/>Huidtemperatuur</h2>
        </div>
        <div>
          <small>Nacht tot {label(date)} · verschil met je Garmin-referentie</small>
          <div className="stat">{skin(day.temp)}</div>
          {day.temp!=null?<small>{demo?'Voorbeeld':day.tempManual?'Zelf ingevoerd':'Gesynchroniseerd of geïmporteerd'}</small>:
            <p className="caption">Voor deze nacht is er nog geen afwijking beschikbaar.</p>}
        </div>
        <SkinGraph key={date+n} days={days}/>
        <div className="summary">
          <div><small>Laagste</small><b>{skin(stats.low)}</b></div>
          <div><small>Gemiddeld</small><b>{skin(stats.mean)}</b></div>
          <div><small>Hoogste</small><b>{skin(stats.high)}</b></div>
        </div>
        <small>{stats.n} van {n} nachten gemeten. Oranje ligt boven je Garmin-referentie, blauw eronder. Een lege plek betekent dat de meting ontbreekt.</small>
        <div className="inset sleepTip">
          <h3>Met je Garmin</h3>
          <p>Draag je horloge of band tijdens de slaap en synchroniseer met Garmin Connect. Garmin heeft meerdere nachten nodig voor je referentie. De koppeling deelt soms minder dan je in Connect ziet.</p>
          <p>Na de volgende nacht controleert Puls of Garmin een nieuwe meting deelt.</p>
          {!demo && <button className="btn quiet" disabled={!!busy} onClick={()=>void syncNight()}>
            <RefreshCw size={17}/>{connected?'Nacht ophalen':'Garmin koppelen'}
          </button>}
        </div>
        <Basis ids={['device','band','api','wrist']}/>
      </section>
      <ContextTable/>
    </div>

  </>
}
