/** @jsxImportSource ./i18n */
import {useChoice} from './choice'
import { useState } from 'react'
import { Sparkles, CalendarCheck, MoonStar, HeartPulse, Fingerprint, HeartHandshake, Timer, MessageCircle, Footprints, Zap, BicepsFlexed, Activity } from 'lucide-react'
import { HealthLinks } from './quick-links'
import { shortTime } from './overview'
import { useApp } from './context'
import { daysFor, dur, label, number, sports, type Sport } from './core'
import { adaptiveWeek, minutes, recovery, sleepPlan, trainingPlan } from './guidance'
import { ask } from './ask-puls'
import { Curve, Meter } from './visuals'
import { Basis } from './evidence'

export function DailyCoach() {
  const {data,date,pref,day,open,go,today}=useApp()
  const r=recovery(data,day,pref)
  const [preferred,saveSport]=useChoice<Sport|''>('coach.sport','')
  const sport=preferred||undefined, change=(v?:Sport)=>saveSport(v??'')
  const plan=trainingPlan(data,date,r.mode,sport)
  const color=r.mode==='rest'?'var(--orange)':r.mode==='easy'?'var(--sky)':r.mode==='unknown'?'var(--muted)':'var(--mint)'
  const signals = {
    sleep:['Slaapduur',MoonStar,shortTime(day.sleep),'var(--violet)'],
    wakeBattery:['Bij opstaan',Zap,number(day.wakeBattery)+' / 100','var(--mint)'],
    hrv:['HRV',Activity,number(day.hrv)+' ms','var(--blue)'],
    rest:['Rusthartslag',HeartPulse,number(day.rest)+' bpm','var(--rose)'],
    feeling:['Eigen gevoel',BicepsFlexed,'','var(--orange)']
  } as const
  const heading = r.mode==='usual' ? 'Goed hersteld' : r.title
  const short = r.mode==='usual' && day.sleep && day.wakeBattery!=null ?
    'Je sliep '+shortTime(day.sleep)+'. Je Body Battery stond bij het opstaan op '+number(day.wakeBattery)+' van 100.' : r.text
  return <>
    <div className="recoverySummary">
      <div className="recoveryIntro">
        <div className="box pad scoreCard">
          <span className="pScore" style={{background:'conic-gradient('+color+' '+(r.score??0)+'%, var(--track) 0)'}}>
            <span><b>{number(r.score)}</b><small>{r.score==null?r.parts.length+' / 3':'van 100'}</small></span>
          </span>
          <div><h2>{heading}</h2><p>{short}</p></div>
        </div>
        <div className="row wrap">
          <button className="link" onClick={()=>document.getElementById('puls-vraag')?.scrollIntoView()}><MessageCircle size={17}/>Vraag Puls</button>
        </div>
      </div>
      <div className="scoreTable">
        <div className="row"><h2>Je score uitgelegd</h2><small>{r.parts.length} van 5 signalen</small></div>
        {!!r.parts.length&&<div className="box">
          {r.parts.map(part=>{
            const [title,Icon,value,ink]=signals[part.key]
            return <div key={part.name} className="scoreLine">
              <span><Icon size={17} color={ink}/>{title}</span>
              <span>{part.key==='feeling'?number(part.score/10,part.score%10?1:0)+' / 10':value}</span>
              <Meter max={100} value={part.score} color={ink}/>
              <b>{part.score}</b>
            </div>
          })}
        </div>}
        <small>{r.score==null?'Voor een schatting zijn drie signalen nodig. HRV en rusthartslag tellen mee vanaf 14 eerdere meetdagen.':
          'Puls neemt het gemiddelde van de beschikbare deelscores. Dit is een persoonlijke schatting van je herstel.'}</small>
      </div>
    </div>
    <HealthLinks items={['Energie','Slaap','Monitor']}/>
    <div className="columns even healthCols">
      <section className="box pad stack pForecast">
        <div className="row wrap"><h2 className="inline"><Sparkles color="var(--green)" size={22}/>Puls Coach</h2>
          <small>{date===today?'Vandaag':label(date)}</small></div>
        {r.mode==='usual'&&<p>{r.text}</p>}
        {r.reminders.slice(1).map(t=><p key={t}>{t}</p>)}
        {r.score==null&&<small>Voor de indicatie zijn minstens drie van de vijf signalen nodig. Je hebt er nu {r.parts.length}.</small>}
        {day.readiness!=null&&<b>Trainingsgereedheid van Garmin · {number(day.readiness)}/100</b>}
        <details className="pMore">
          <summary>Hoe komt de score tot stand?</summary>
          {r.parts.map(x=><div className="pPart" key={x.name}>
            <div className="row"><b>{x.name}</b><b>{x.score}</b></div>
            <Meter max={100} value={x.score} color={color}/><small>{x.detail}</small>
          </div>)}
          <p>Alle beschikbare deelscores tellen even zwaar en gaan tot 100. Slaap is het percentage van je doel of de richttijd van Garmin, met zeven uur als ondergrens. We gebruiken je Body Battery bij opstaan en het gemiddelde van energie, kracht en benen × 10.</p>
          <p>Na 14 meetdagen vergelijken we met je mediaan uit de voorbije 28 dagen. HRV delen we door de mediaan, bij rusthartslag delen we de mediaan door de dagwaarde. We begrenzen beide op 100%.</p>
          <p>Onder 60 punten, bij twee aandachtspunten of bij een zelfscore tot 3 krijgt rust voorrang. Onder 80 of bij één aandachtspunt adviseren we rustig bewegen. Een korte nacht (45 minuten onder doel), ochtendenergie tot 50, een zelfscore tot 4 of een ongunstige uitschieter in HRV of rusthartslag telt mee.</p>
          <small>Eigen vuistregels voor planning. Geen klinisch gevalideerde test of meting van je prestatievermogen. Dezelfde score kan op andere signalen steunen.</small>
        </details>
        <Basis ids={['guide','self','recovery']}/>
      </section>
      <section className="box pad stack">
        <h2 className="inline"><Timer size={22} color="var(--sky)"/>Dagplanning</h2>
        <label className="control">Vergelijk met je sportdagen
          <select value={sport??''} onChange={e=>change((e.target.value||undefined) as Sport|undefined)}>
            <option value="">Alle sporten</option>{sports.map(x=><option key={x}>{x}</option>)}
          </select>
        </label>
        <div className="pSplit">
          <div><small>Al gesport</small><b>{minutes(plan.done)}</b></div>
          <div><small>Richttijd hele dag</small><b>{minutes(plan.aim)}</b></div>
        </div>
        {plan.aim!=null&&<Meter max={plan.aim} value={plan.done} color="var(--sky)"/>}
        <p>{r.mode==='rest'?'Kies voor herstel. Een vrije dag of een rustige wandeling kan prima passen.':
          r.mode==='unknown'?'Zonder voldoende signalen krijg je geen trainingsdoel. Laat je gevoel en je planning meewegen.':
          plan.left==null?'Voor een persoonlijke richttijd zijn minstens vijf eerdere sportdagen in acht weken nodig.':
          plan.left===0?'Je hebt de richttijd bereikt. Er zijn geen extra minuten nodig.':
          'Nog ongeveer '+minutes(plan.left)+' binnen je richttijd. '+(r.mode==='easy'?'Kies een rustig tempo.':'Houd rekening met de zwaarte van je vorige sessies.')}</p>
        <small>{plan.sample} vergelijkbare dagen · {r.mode==='easy'?'onderste kwartiel':'mediaan'} van de duur in de vorige acht weken. Alle sporten van de gekozen dag tellen mee voor je voortgang. De tijd is een planningshulp, geen veilige bovengrens.</small>
        {plan.count>0&&<b>Ervaren belasting · {number(plan.effort)} pt uit {plan.count} van {plan.today.length} sessies</b>}
        <div className="row wrap"><button className="link" onClick={()=>go('Herstel','Training')}>Trainingsbelasting</button>
          <button className="link" onClick={()=>go('Doelen')}>Weekplan</button></div>
      </section>
    </div>
    <AskPuls/>
  </>
}
function AskPuls(){
  const {data,date,pref,go}=useApp()
  const [input,type]=useState(''),[question,askNow]=useState(''),[n,span]=useChoice('coach.period',28)
  const result=question?ask(data,date,pref,question,n):undefined
  const suggestions=['Hoe evolueert mijn HRV?','Kan ik gaan fietsen?','Hoe slaap ik na late fitness?','Wat valt op?']
  function send(q:string){
    q=q.trim()
    if(!q)return
    const m=q.match(/\b(7|28|30|90|180)\s*(?:dagen|days|tage\w*|jours)/i)
    if(m)span(+m[1])
    else if(/150 ?km|late fitness|na (een )?lange|koffie|cafeïne|alcohol|werkdruk/i.test(q)&&n<90)span(90)
    else if(/afgelopen week|deze week|laatste week|last week|this week|letzte woche|diese woche|semaine/i.test(q))span(7)
    else if(/drie maanden|kwartaal/i.test(q))span(90)
    else if(/halfjaar|zes maanden/i.test(q))span(180)
    else if(/maand/i.test(q))span(30)
    askNow(q);type('')
  }
  return <section className="box pad stack" id="puls-vraag">
    <div className="row wrap"><h2 className="inline"><MessageCircle color="var(--sky)" size={21}/>Vraag Puls</h2>
      <select aria-label="Periode van de vraag" className="period" value={n} onChange={e=>span(+e.target.value)}>
        {[7,28,30,90,180].map(d=><option key={d} value={d}>{d} dagen</option>)}
      </select>
    </div>
    <small>Antwoorden uit je eigen metingen.</small>
    <div className="pChips">{suggestions.map(x=><button key={x} onClick={()=>send(x)}>{x}</button>)}</div>
    <form className="pAsk" onSubmit={e=>{e.preventDefault();send(input)}}>
      <input type="text" maxLength={240} value={input} onChange={e=>type(e.target.value)} aria-label="Je vraag aan Puls" placeholder="Hoe sliep ik de laatste 7 dagen?"/>
      <button className="btn" disabled={!input.trim()}>Vraag</button>
    </form>
    {result&&<div className="inset stack" aria-live="polite">
      <h3>{question}</h3>
      <p>{result.text}</p>
      {result.series&&<Curve key={question+n} list={result.series} ticks={result.ticks} format={result.format} color="var(--sky)"/>}
      <small>{result.ticks?.length?'Van '+result.ticks[0]+' tot '+result.ticks.at(-1)+'. ':''}Controleer of Puls je vraag goed begreep.</small>
    </div>}
    <div className="row wrap">
      <button className="link" onClick={()=>go('Herstel','Monitor')}>Gezondheidsrapport</button></div>
  </section>
}
export function WeekPlan(){
  const {data,date,pref,go}=useApp()
  const {current,prev,focus,sample,target,sessionTarget}=adaptiveWeek(data,date,pref)
  const [showPrevious,toggle]=useState(false)
  const weekly=showPrevious?prev:current
  const sleep=sleepPlan(data,date,pref)
  const coach=recovery(data,daysFor(data,date,1)[0],pref)
  return <section className="box pad stack pForecast">
    <div className="row wrap"><h2 className="inline"><CalendarCheck size={22} color="var(--green)"/>Persoonlijk weekplan</h2>
      <button className="btn quiet" onClick={()=>toggle(!showPrevious)}>{showPrevious?'Deze week':'Vorige week bekijken'}</button>
    </div>
    <div className="pSplit">
      <div><small>{label(weekly.from)} – {label(weekly.to)} · sporttijd</small>
        <b>{minutes(weekly.minutes)}{!showPrevious&&' / '+minutes(target)}</b>
        {!showPrevious&&<Meter value={weekly.minutes} max={target} color="var(--mint)"/>}
      </div>
      <div><small>Trainingssessies</small><b>{weekly.count}{!showPrevious&&' / '+sessionTarget}</b>
        {!showPrevious&&<Meter value={weekly.count} max={sessionTarget} color="var(--sky)"/>}</div>
      <div><small>Slaapdoel gehaald</small><b>{weekly.nights?weekly.met+' / '+weekly.nights+' nachten':'Geen nachten'}</b></div>
      <div><small>Krachttraining</small><b>{weekly.strength} {weekly.strength===1?'dag':'dagen'}</b></div>
    </div>
    {showPrevious?<p>Je registreerde {prev.count} trainingen. {prev.minutes>=pref.mins?'Je haalde je eigen tijdsdoel.':'Je bleef '+dur((pref.mins-prev.minutes)*60)+' onder je ingestelde tijdsdoel.'} Ontbrekende trainingen tellen niet mee.</p>:
      <><h3>Weekfocus · {focus}</h3>
      <p>{focus==='Slaapritme'?'Vorige week haalde je je slaapdoel op minder dan de helft van de gemeten nachten. '+(sleep.bed?'Plan je avond rond '+sleep.bed+'.':'Plan voldoende tijd voor je nacht.'):
        focus==='Kracht verdelen'?'Vorige week registreerde je minder dan twee krachtdagen. Bekijk waar je ruimte hebt voor spierversterkende oefeningen.':'Behoud een haalbare verdeling van inspanning en rust.'}
        {coach.mode==='rest'?' Hou vandaag ruimte voor herstel.':''}</p>
      <small>{sample>=3?'De richtwaarden volgen de mediaan van '+sample+' actieve weken van de voorbije vier weken, begrensd door je eigen doelen.':'Met minder dan drie actieve weken gebruiken we je eigen doelen.'} De planning past zich elke maandag aan. Je eigen instellingen blijven behouden.</small></>}
    <div className="row wrap"><button className="link" onClick={()=>go('Herstel','Coach')}><Footprints size={18}/>Mijn dagplan</button><button className="link" onClick={()=>go('Herstel','Slaap')}><MoonStar size={18}/>Slaapcoach</button></div>
    <Basis ids={['activity','recovery','nightly']}/>
  </section>
}
