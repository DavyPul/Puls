/** @jsxImportSource ./i18n */
import {useChoice} from './choice'
import { bandPosition } from './overview'
import { HealthLinks } from './quick-links'
import { useEffect, useState } from 'react'
import { Activity, Fingerprint, FileDown, Thermometer, Wind, RefreshCw, MoonStar } from 'lucide-react'
import { useApp } from './context'
import { daysFor,delta,label,metricLabels,number,shift,show } from './core'
import { fitnessAge,longevity,minutes,vitals } from './guidance'
import { asTime } from './health'
import { Curve, metricIcon } from './visuals'
import { checkPlot } from './battery-plot'
import { Basis } from './evidence'
import { downloadReport } from './report'

function Breath(){
  const [started,start]=useState<number>()
  const [elapsed,tick]=useState(0)
  useEffect(()=>{
    if(started==null)return
    const id=setInterval(()=>{
      const now=Math.min(60,Math.floor((performance.now()-started)/1000))
      tick(now)
      if(now>=60)start(undefined)
    },200)
    const stop=()=>{if(document.hidden){start(undefined);tick(0)}}
    document.addEventListener('visibilitychange',stop)
    return ()=>{clearInterval(id);document.removeEventListener('visibilitychange',stop)}
  },[started])
  const inhale=elapsed%10<4
  const stop=()=>{tick(0);start(started==null?performance.now():undefined)}
  return <section className="box pad stack">
    <h2 className="inline"><Wind size={22} color="var(--teal)" />Een minuut ademruimte</h2>
    <div className="pBreathing">
      <div className={'pAir '+(started==null?'':inhale?'pIn':'pOut')} aria-hidden="true"/>
      <div><b aria-live="polite">{started==null?elapsed===60?'Afgerond':'Rustig ademen':inhale?'Adem in':'Adem uit'}</b>
      <small>{started==null?'4 s in · 6 s uit':(60-elapsed)+' s over'}</small></div>
    </div>
    <button className="btn quiet" onClick={stop}>{started!=null?'Stoppen':elapsed===60?'Nog een minuut':'Start oefening'}</button>
    <p>Ga rustig zitten. Adem comfortabel en forceer niets. Stop als je duizelig wordt of het tempo niet prettig voelt.</p>
    <Basis ids={['pace']}/>
  </section>
}

function Report(){
  const {data,date,demo,toast}=useApp()
  const [span,set]=useChoice<30|180>('monitor.span1',30)
  const from=shift(date,1-span)
  const have=data.days.some(d=>d.date>=from&&d.date<=date)||data.acts.some(a=>a.date>=from&&a.date<=date)
  return <section className="box pad stack">
    <div className="row wrap"><h2 className="inline"><FileDown size={21} color="var(--sky)"/>Gezondheids&shy;rapport</h2>
      <select aria-label="Periode van het rapport" className="period" value={span} onChange={e=>set(+e.target.value as 30|180)}>
        <option value="30">30 dagen</option><option value="180">180 dagen</option>
      </select>
    </div>
    <p>Van {label(from,'full')} tot en met {label(date,'full')}. Je krijgt meetwaarden, trends en een sportoverzicht zonder dagboekteksten of locatiegegevens.</p>
    {have?<button className="btn" onClick={()=>{
      try{downloadReport(data,date,span,demo)}catch{toast('Het rapport kon niet worden gemaakt. Probeer opnieuw.')}
    }}><FileDown size={19}/>{demo?'Voorbeeld als PDF':'PDF downloaden'}</button>:<small>Voeg eerst metingen of activiteiten toe voor deze periode.</small>}
    <small>Het rapport wordt op je toestel gemaakt en bevat privégegevens. Deel het alleen met wie je zelf kiest.</small>
  </section>
}

export function Monitor(){
  const {data,date,day,open,go}=useApp()
  const rows=vitals(data,day)
  const n=rows.filter(s=>s.flag).length,checked=rows.filter(s=>s.lo!=null&&s.v!=null).length
  const history=daysFor(data,date,28)
  const checks=checkPlot(day,'stress')
  const [period,choose]=useState(day.stressCurve?.some(x=>x!=null)?0:checks?2:1)
  const intraday=day.stressCurve?.some(x=>x!=null)
  return <>
    <div className="columns even healthCols">
      <section className="box pad stack">
        <div><h2>Je dagmetingen</h2><p className="caption">Vergeleken met de vorige 28 dagen</p></div>
        <div className="vitalTable">
          <div className="row vitalHead"><span>Meting</span><span>Eigen bereik</span></div>
          {rows.map(x=>{
            const band=x.v!=null&&x.lo!=null&&x.hi!=null?bandPosition(x.lo,x.hi,x.v):null
            const ink={hrv:'var(--blue)',rest:'var(--rose)',breath:'var(--mint)',ox:'var(--blue)',temp:'var(--orange)',stress:'var(--violet)'}[x.key]
            return <button key={x.key} className="vitalRow" onClick={()=>x.key==='temp'?go('Herstel','Temperatuur'):open('metric',x.key)}>
              <span style={{color:ink}}>{metricIcon(x.key,19)}</span>
              <span><small>{x.key==='ox'?'Zuurstof':metricLabels[x.key][0]}</small><b>{show(x.key,x.v)} {x.v!=null&&metricLabels[x.key][1]}</b></span>
              <span className="vitalScale" style={{color:ink}}>
                {band&&<span className="band" aria-hidden="true">
                  <i style={{left:band.start+'%',width:band.width+'%'}}/><b style={{left:band.marker+'%'}}/>
                </span>}
                <small>{x.lo==null?x.n+' / 14 dagen':show(x.key,x.lo)+' – '+show(x.key,x.hi)+' '+metricLabels[x.key][1]}</small>
                <small className={x.flag?'outside':'srOnly'}>{x.status}</small>
              </span>
            </button>
          })}
        </div>
        <p className="caption">{checked===0?'Je persoonlijke bereik verschijnt per meting na 14 eerdere meetdagen.':n===0?'Alle vergelijkbare metingen vallen binnen je persoonlijke bereik.':
          n+' van de '+checked+' vergelijkbare metingen vallen buiten je gebruikelijke bereik.'}</p>
        <HealthLinks items={['Coach','Slaap','Energie']}/>
        <small>De stip is je dagwaarde. De gekleurde strook omvat het robuuste bereik rond de mediaan van je 28 vorige dagen. Handmatig ingevulde huidtemperatuur blijft apart. Het is geen medische norm. Huidtemperatuur is een verschil ten opzichte van je Garmin-referentie.</small>
        <div className="row wrap">
          <button className="link" onClick={()=>go('Herstel','Temperatuur')}><Thermometer size={17}/>Temperatuur</button>
          <button className="link" onClick={()=>go('Herstel','Leeftijd')}><Fingerprint size={17}/>Fitnessleeftijd</button>
        </div>
        <Basis ids={['self','hrv','wear','wrist']}/>
      </section>
      <div className="stack">
        <section className="box pad stack">
          <div className="row wrap"><h2 className="inline"><Activity size={21} color="var(--orange)"/>Stressverloop</h2>
            <select className="period" value={period} aria-label="Periode voor stress" onChange={e=>choose(+e.target.value)}>
              {intraday&&<option value={0}>Per 10 min</option>}<option value={1}>28 dagen</option>
              {checks&&<option value={2}>Gemiddelde per controle</option>}
            </select>
          </div>
          <div className="pSplit">
            <div><small>Daggemiddelde</small><b>{number(day.stress)} / 100</b></div>
            <div><small>Hoge stress</small><b>{minutes(day.stressHigh)}</b></div>
          </div>
          {period===2&&checks?<><Curve key="checks" tone="stress" domain={[0,100]} list={checks.list}
            ticks={checks.ticks} timeAxis={checks.timeAxis} color="var(--orange)" format={n=>number(n)+' / 100'}/>
            <small>Garmins daggemiddelde bij elke controle. De tijd geeft aan wanneer Puls de waarde ophaalde.</small></>:<>
          <Curve key={period} tone="stress" domain={[0,100]} list={period||!intraday?history.map(d=>d.stress):day.stressCurve!.map(x=>x??undefined)} ticks={period||!intraday?history.map(d=>label(d.date)):day.stressCurve!.map((_,i)=>asTime(10*i))} color="var(--orange)" format={n=>number(n)+' / 100'}/>
          <small>{intraday?'De daglijn toont de aangeleverde meetblokken.':'Voor deze dag heeft Puls geen stressmetingen per tijdstip. De grafiek toont beschikbare daggemiddelden.'} Een lichamelijke stressreactie kan verschillende oorzaken hebben.</small>
          </>}
        </section>
        <Report/>
      </div>
    </div>
    <Breath/>
  </>
}

export function AgePanel(){
  const {data,date,demo,busy,request,connected,open,go}=useApp()
  const [n,setN]=useChoice('monitor.period',30)
  const days=daysFor(data,date,180)
  const known=days.filter(d=>fitnessAge(d)!=null),last=known.at(-1),first=known[0]
  const current=longevity(data,date,n),previous=longevity(data,shift(date,-n),n)
  const months=last&&first?Math.round((Date.parse(last.date)-Date.parse(first.date))/86400000):0
  return <div className="columns even healthCols">
    <div className="stack">
      <section className="box pad stack pForecast">
        <h2 className="inline"><Fingerprint size={23} color="var(--mint)"/>Fitnessleeftijd</h2>
        {last?<div className="pAgeTop">
          <div className="pAgeCircle"><span><strong>{number(fitnessAge(last),1)}</strong><small>jaar</small></span></div>
          <div><b>{last.fitnessAge!=null?'Garmin':'Zelf overgenomen'}</b><small>{label(last.date,'full')}</small>
            {last.ageGoal!=null&&<small>Garmin-doel · {number(last.ageGoal,1)} jaar</small>}
            {known.length>1&&months>=28&&<p>{delta(fitnessAge(last),fitnessAge(first),1)} jaar in {months} dagen</p>}
          </div>
        </div>:<p>Verschijnt na de eerste sync waarvoor Garmin een fitnessleeftijd deelt.</p>}
        {known.length>1&&<Curve list={days.map(fitnessAge)} ticks={days.map(d=>label(d.date))} color="var(--mint)" format={v=>number(v,1)+' jaar'}/>}
        {last&&<small>{known.length} meetdagen in 180 dagen. De verandering verschijnt vanaf 28 dagen tussen de eerste en laatste meting.</small>}
        <p>Garmin schat hoe je conditie zich verhoudt tot die van leeftijdsgroepen. De waarde is geen biologische leeftijd of voorspelling van je levensduur.</p>
        {!demo&&<button className="btn quiet" disabled={!!busy} onClick={()=>connected?void request():open('connect')}><RefreshCw size={17}/>{connected?'Garmin vernieuwen':'Garmin koppelen'}</button>}
        <Basis ids={['age','oxygen','activity']}/>
      </section>
    </div>
    <section className="box pad stack">
      <div className="row wrap"><h2>Gezondheid op termijn</h2>
        <select className="period" value={n} aria-label="Vergelijking op lange termijn" onChange={e=>setN(+e.target.value)}>
          {[30,90,180].map(v=><option key={v} value={v}>{v} dagen</option>)}
        </select>
      </div>
      <p>Vergelijk {label(shift(date,1-n))} tot {label(date)} met de {n} dagen ervoor. De twee VO₂max-reeksen blijven apart.</p>
      <div>
        <div className="pAgeLine pAgeHeader"><span>Indicator</span><span>Eerder</span><span>Periode</span></div>
        {current.map((r,i)=><div className="pAgeLine" key={r.title}>
          <div><b>{r.title}</b><small>{r.count}</small></div>
          <span>{previous[i].value!=null?r.format(previous[i].value!):'–'}</span>
          <strong>{r.value!=null?r.format(r.value):'–'}</strong>
        </div>)}
      </div>
      <small>Sporttijden zijn opgeteld over de periode. Per slaap-, stappen-, hartslag- en VO₂max-reeks zie je het gemiddelde. Slaapvariatie is de gemiddelde afwijking van je eigen inslaaptijd. Vetvrije massa toont de laatste meting. Ontbrekende registraties kunnen het beeld vertekenen.</small>
      <div className="row wrap"><button className="link" onClick={()=>go('Trends')}>Conditiegrafiek</button>
        <button className="link" onClick={()=>go('Herstel','Slaap')}><MoonStar size={16}/>Slaapritme</button></div>
      <Basis ids={['rhythm','strength','oxygen','age']}/>
    </section>
  </div>
}
