/** @jsxImportSource ./i18n */
import {useMemo,useState,type CSSProperties} from 'react'
import {Activity as Pulse,ArrowLeft,ArrowRight,ChartNoAxesCombined,ChevronRight,Scale,CalendarRange} from 'lucide-react'
import {useApp} from './context'
import {avg,dur,label,number,shift,iso,metricLabels as ml,type Scale as Body,type Activity} from './core'
import {cardio,composition,estimate,indexData,patterns,recovery,signals,sunday,weekly,weightAt} from './personal'
import {isHeavy} from './reference'
import {useChoice} from './choice'
import {l} from './locale'

const levels=['In opbouw','Normaal','Aandacht','Verhoogde belasting','Sterke afwijking']
const colors=['var(--sub)','#37dba3','#f5ce54','#ff883d','#ff4c74']
const signed=(v:number,p=0)=>(v>0?'+':'')+number(v,p)
const signalText=(r:ReturnType<typeof signals>['rows'][number])=>ml[r.key][0]+' '+(r.key==='hrv'?signed(100*r.diff/r.mean)+'%':signed(r.diff,['temp','breath'].includes(r.key)?1:0)+' '+ml[r.key][1])
export function CheckPanel(){
  const {data,date,open,day}=useApp()
  const check=useMemo(()=>signals(indexData(data),date),[data,date])
  const text=check.hits.length?check.hits.map(signalText).join(' · '):check.level<0?
    [day.hrv,day.rest,day.score,day.breath,day.temp].filter(x=>x!=null).length<2?
      l('Wacht op de volgende nachtelijke sync.','Waiting for the next overnight sync.','Nächste Nachtsynchronisierung abwarten.','En attente des mesures de la nuit.'):
      l('14 meetdagen per waarde nodig','14 days of data per metric needed','14 Messtage je Wert nötig','14 jours de mesures par indicateur requis'):
    check.rows.map(r=>signalText(r)).slice(0,2).join(' · ')
  return <div className="healthCheck">
    <button className="signalLine" style={{'--signal':colors[check.level+1]} as CSSProperties} onClick={()=>open('patterns')}>
      <Pulse size={22}/><span><b>{levels[check.level+1]}</b><small>{text}</small>
      {check.level>=2&&<small>{l('Neem extra tijd voor herstel en let op klachten.','Allow extra recovery time and watch for symptoms.','Achte auf Beschwerden und plane mehr Erholung ein.','Prévoyez du repos et surveillez vos symptômes.')}</small>}</span><ChevronRight size={17}/>
    </button>
    <div className="checkShortcuts">
      <button onClick={()=>open('weigh')}><Scale/>Weging</button>
      <button onClick={()=>open('patterns')}><ChartNoAxesCombined/>Patronen</button>
      <button onClick={()=>open('weekly')}><CalendarRange/>Weekrapport</button>
    </div>
  </div>
}

const fields=[
 ['weightKg','Gewicht','kg',600],['fatPercent','Vetpercentage','%',100],['bodyWater','Lichaamswater','%',100],
 ['muscleKg','Spiermassa','kg',600],['boneKg','Botmassa','kg',100],['heightCm','Lengte','cm',260]
] as const
const decimal=(v?:string)=>v?.trim()?Number(v.replace(',','.')):undefined
export function ScaleForm(){
  const {real,add,open,pref,demo}=useApp()
  const [now]=useState(()=>iso(new Date()))
  const [date,select]=useState(now)
  const [unit,change]=useChoice<string>('scale.muscle','kg',['kg','%'])
  function read(d:string){
    const old=real.days.find(row=>row.date===d)?.scale
    const height=real.days.findLast(row=>row.date<=d&&row.scale?.heightCm)?.scale?.heightCm
    return Object.fromEntries(fields.map(([k])=>[k,String((k==='heightCm'?old?.heightCm??height:k==='muscleKg'&&unit==='%'&&old&&old.muscleKg!=null?+(old.muscleKg*100/old.weightKg).toFixed(2):old?.[k])??'')]))
  }
  const [input,set]=useState<Record<string,string>>(()=>read(now))
  const kg=decimal(input.weightKg)
  const metric=(k:keyof Body)=>decimal(input[k])
  const muscle=metric('muscleKg')
  const s:Body={weightKg:kg??0,bodyWater:metric('bodyWater'),fatPercent:metric('fatPercent'),heightCm:metric('heightCm'),boneKg:metric('boneKg'),
    muscleKg:unit==='%'&&muscle!=null?muscle*(kg??0)/100:muscle}
  const c=composition(s)
  s.bmi=c.bmi
  const error=fields.find(([k,,,max])=>{
    const v=metric(k)
    return v!=null&&(!Number.isFinite(v)||v<=0||v>max||(k==='heightCm'&&v<50)||(k==='muscleKg'&&unit==='%'&&v>100)||
      ((k==='muscleKg'||k==='boneKg')&&kg&&s[k]!>kg))
  })
  const last=weightAt(real,shift(date||now,-1))
  const exists=real.days.some(d=>d.date===date&&d.scale)
  const previous=real.days.filter(row=>row.scale).slice(-5).reverse()
  return <>
    <h2 id="modalHeading">Weging</h2>
    <form className="stack" onSubmit={e=>{
      e.preventDefault()
      if(!kg||error||!date||date>now)return
      add({days:[{date,scale:s}],acts:[]})
    }}>
      <label className="control">Datum<input type="date" required min="1900-01-01" max={now} value={date} onChange={e=>{select(e.target.value);set(read(e.target.value))}}/></label>
      <div className="scaleGrid">
        {fields.map(([k,title,u])=><label key={k} className="control">
          {title}{k==='weightKg'?' *':''}
          <span>
            <input inputMode="decimal" autoFocus={k==='weightKg'} required={k==='weightKg'} value={input[k]} autoComplete="off" placeholder="–" aria-invalid={error?.[0]===k}
              onChange={e=>set({...input,[k]:e.target.value})}/>
            {k==='muscleKg'?<select aria-label="Eenheid spiermassa" value={unit} onChange={e=>{
              const v=e.target.value
              set({...input,muscleKg:kg&&muscle!=null?String(+(v==='%'?muscle*100/kg:muscle*kg/100).toFixed(2)):''})
              change(v)
            }}><option>kg</option><option>%</option></select>:<small>{u}</small>}
          </span>
        </label>)}
      </div>
      {error?<span className="red" role="alert">Controleer de waarde · {error[1]}</span>:!!kg&&<div className="scaleStats">
        {([['BMI',c.bmi,''],['Vetmassa',c.fat,'kg'],['Vetvrije massa',c.lean,'kg'],['Lichaamswater',c.water,'kg'],['Spiermassa',c.muscle,'%'],['FTP',pref.ftp&&pref.ftp/kg,'W/kg']] as const).map(([k,v,u])=>v!=null&&<div key={k}><small>{k}</small><b>{number(v,k==='FTP'?2:1)} {u}</b></div>)}
      </div>}
      {last&&!demo&&<button type="button" className="link" onClick={()=>open('metric','weightKg')}>
        {label(last.date,'full')} · {number(last.weightKg,2)} kg {kg&&!error?' · '+signed(kg-last.weightKg!,2)+' kg':''}</button>}
      {demo&&<small>{l('Opslaan schakelt over naar je eigen gegevens.','Saving switches to your own data.','Speichern wechselt zu deinen Daten.','Enregistrer active vos données personnelles.')}</small>}
      <button type="submit" className="btn" disabled={!kg||!!error}>{exists?'Weging bijwerken':'Weging bewaren'}</button>
    </form>
    {!demo&&previous.length>0&&<div className="recentScales">
      {previous.map(d=><button type="button" className="row full listline" key={d.date} onClick={()=>{
        select(d.date);set(read(d.date))
      }}><small>{label(d.date,'full')}</small><b>{number(d.weightKg,2)} kg</b><ChevronRight size={16}/></button>)}
    </div>}
  </>
}
export function RecoveryCard({a}:{a:Activity}){
  const {data,today}=useApp()
  const {r,e}=useMemo(()=>{
    const idx=indexData(data)
    return {r:recovery(idx,a,today),e:estimate(data,idx,a)}
  },[a,data,today])
  if(!isHeavy(data,a))return null
  const status={
    baseline:l('Eerst 14 meetdagen met HRV en rusthartslag in de 28 dagen vóór je training nodig.','Needs 14 days of HRV and resting pulse in the 28 days before training.','14 Tage mit HRV und Ruhepuls in den 28 Tagen vor dem Training nötig.','Il faut 14 jours de VFC et de pouls au repos sur les 28 jours avant la séance.'),
    pending:l('Wachten op de volgende nachtmeting.','Waiting for the next night.','Warten auf die nächste Nachtmessung.','En attente de la prochaine nuit.'),
    interrupted:l('Nieuwe training vóór de bevestiging.','Another session before confirmation.','Neues Training vor der Bestätigung.','Autre séance avant confirmation.'),
    expired:l('Binnen 7 dagen geen bevestiging.','No confirmation within 7 days.','Keine Bestätigung innerhalb von 7 Tagen.','Aucune confirmation en 7 jours.'),
    seen:l('Beide weer binnen je bereik.','Both back in your range.','Beide wieder im Bereich.','Les deux sont revenus dans votre plage.')
  }
  return <section className="lab"><h3>Herstel na de training</h3>
    <div className="scaleStats">
      <div><small>Mediaan · {e.n}×</small><b>{e.median==null?'–':number(e.median,1)+' nachten'}</b></div>
      <div><small>Eerste bevestiging</small><b>{r.status!=='seen'?'–':r.incomplete?label(r.last.date):r.nights+(r.nights===1?' nacht':' nachten')}</b></div>
    </div>
    <small>De eerste gemeten ochtend met beide waarden in je bereik zegt niets over het precieze tijdstip van volledig herstel.</small>
    {r.last&&<p>{label(r.last.date)} · HRV {r.last.hrOk?'✓':'↕'} · {ml.rest[0]} {r.last.restOk?'✓':'↕'}</p>}
    <small>{status[r.status]} {e.median==null&&l('Schatting vanaf 5 vergelijkbare trainingen.','Estimate after 5 similar sessions.','Schätzung ab 5 vergleichbaren Einheiten.','Estimation dès 5 séances comparables.')}</small>
  </section>
}

const patternNames=[
 l('HRV na ritten van meer dan 100 km vs. kortere ritten','HRV after rides over 100 km vs shorter rides','HRV nach Fahrten über 100 km vs. kürzeren Fahrten','VFC après plus de 100 km à vélo vs trajets plus courts'),
 l('Nachtelijke lading vóór 23 u naar bed vs. later','Overnight charge, bedtime before 11 pm vs later','Nächtliche Ladung, vor 23 Uhr im Bett vs. später','Recharge nocturne, coucher avant 23 h ou plus tard'),
 l('Herstel na twee zware dagen vs. één','Recovery after two hard days vs one','Erholung nach zwei harten Tagen vs. einem','Récupération après deux jours intenses ou un seul'),
 l('Slaapscore na 4.000–8.000 stappen vs. minder','Sleep score after 4,000–8,000 steps vs fewer','Schlafwert nach 4.000–8.000 Schritten vs. weniger','Score de sommeil après 4 000 à 8 000 pas ou moins')
]
export function PatternPanel(){
  const {data,date}=useApp()
  const {s,c,p}=useMemo(()=>{
    const idx=indexData(data)
    return {s:signals(idx,date),c:cardio(data,date),p:patterns(data,idx,date)}
  },[data,date])
  return <><h2 id="modalHeading">Mijn patronen</h2>
    <div className="stack">
      <section className="lab"><h3><span style={{color:colors[s.level+1]}}>● </span>{levels[s.level+1]} · {label(date)}</h3>
        <div className="compare"><div><span>Meting</span><b>{label(date)}</b><b>28 d</b></div>
          {s.rows.map(r=><div key={r.key}><span>{ml[r.key][0]}</span><b>{number(r.value,1)}</b><b>{number(r.mean,1)}</b></div>)}
        </div>
        {s.hits.map(r=><p key={r.key}>{signalText(r)}</p>)}
        <small>{l('Minstens 14 eerdere meetdagen per waarde. Signaal vanaf 1,5 keer de robuuste spreiding rond de mediaan. Dit is geen diagnose.','At least 14 previous days per metric. Signals start at 1.5 standard deviations with a minimum difference. No diagnosis.','Mindestens 14 frühere Messtage pro Wert. Signal ab 1,5 Standardabweichungen mit Mindestabstand. Keine Diagnose.','Au moins 14 jours précédents par mesure. Signal à partir de 1,5 écart-type avec un seuil minimal. Aucun diagnostic.')}</small>
      </section>
      <section className="lab"><h3>Persoonlijke patronen · 365 d</h3>
        {p.map((row,i)=><div className="finding" key={i}>
          <b>{patternNames[i]}</b>
          {row.supported&&row.diff!=null?<strong>{signed(row.diff,1)} {['%','pt','h','pt'][i]} <small>{number(row.x,1)} / {number(row.y,1)}</small></strong>:
            <span>{row.supported===false?'Geen duidelijk verschil':'Nog te weinig data'}</span>}
          <small>n = {row.n} / {row.m}</small>
        </div>)}
        <small>{l('Vanaf 8 per groep. Zwaar = hoogste kwart van de dagbelasting. Een verband bewijst geen oorzaak.','At least 8 per group. Hard = top quarter of daily loads. Association does not prove a cause.','Ab 8 je Gruppe. Hart = oberes Viertel der Tageslast. Ein Zusammenhang beweist keine Ursache.','Dès 8 par groupe. Intense = quart supérieur de charge quotidienne. Une association ne prouve pas une cause.')}</small>
      </section>
      <section className="lab"><h3>Cardiovasculaire vooruitgang</h3>
        {c?<><strong>{c.watts} W ± 5% · {signed(c.now.hr!-c.old.hr!,1)} bpm</strong>
          <div className="compare">
            <div><span>Fietsen</span><b>60–119 d</b><b>0–27 d</b></div>
            {([['Hartslag','hr','bpm'],['Cadans','rpm','rpm'],['Hartslagdrift','drift','%'],['Dagen','n','']] as const).map(([k,f,u])=><div key={f}><span>{k}</span><b>{number(c.old[f],f==='drift'?1:0)} {u}</b><b>{number(c.now[f],f==='drift'?1:0)} {u}</b></div>)}
          </div>
          <small>{l('Drift vergelijkt hartslag per watt in beide rithelften. Warmte en vermoeidheid kunnen meespelen.','Drift compares heart rate per watt across ride halves. Heat and fatigue can affect it.','Drift vergleicht den Puls pro Watt in beiden Hälften. Hitze und Müdigkeit können mitwirken.','La dérive compare le pouls par watt entre les deux moitiés. Chaleur et fatigue peuvent influer.')}</small></>:
          <p>{l('Nodig in de laatste 28 dagen én 60–119 dagen geleden: drie fietsdagen met hartslag bij hetzelfde vermogen in beide rithelften.','Needs three cycling days with heart rate at comparable watts in both ride halves in each period, last 28 days and 60–119 days ago.','Je drei Radtage mit Puls bei ähnlicher Leistung in beiden Hälften, in den letzten 28 Tagen und vor 60–119 Tagen.','Il faut trois jours de vélo avec pouls à puissance comparable dans les deux moitiés, sur 28 jours et il y a 60 à 119 jours.')}</p>}
      </section>
    </div>
  </>
}
export function WeekPanel(){
  const {data,today,open,pref}=useApp()
  const [offset,set]=useState(0)
  const end=shift(sunday(today),-7*offset)
  const w=useMemo(()=>weekly(data,end),[data,end])
  const max=Math.max(1,...w.current.map(p=>p.amount))
  const unit=w.mode==='time'?'min':'pt'
  const sleep=avg(w.nights),score=avg(w.scores)
  const flags=w.flags.filter(f=>f.level>0)
  const first=[data.days[0]?.date,data.acts.at(-1)?.date].filter(Boolean).sort()[0]
  const advice=flags.some(f=>f.level>=2)||flags.length>2?
    l('Plan ruimte voor herstel en volg je volgende ochtendmetingen.','Allow time for recovery and check your next readings.','Plane Erholung ein und beobachte deine Morgenwerte.','Prévoyez du repos et suivez les mesures du matin.'):
    sleep!=null&&sleep<pref.sleep*60?
    l('Plan je bedtijd rond je slaapdoel.','Plan bedtime around your sleep goal.','Richte die Schlafenszeit am Schlafziel aus.','Adaptez votre coucher à votre objectif de sommeil.'):
    w.before&&w.amount>w.before*1.25?
    l('De belasting steeg. Wissel zware dagen af met rustige dagen.','Load increased. Alternate hard days with easy ones.','Belastung gestiegen. Wechsle harte und leichte Tage ab.','Charge en hausse. Alternez journées intenses et légères.'):
    w.acts.length?l('Hou je ritme aan en vergelijk je volgende training op dezelfde route.','Keep your rhythm and compare your next session on the same route.','Bleib im Rhythmus und vergleiche die nächste Einheit auf derselben Strecke.','Gardez le rythme et comparez la prochaine séance sur le même trajet.'):
    l('Synchroniseer je activiteiten voor een persoonlijk voorstel.','Sync activities for a personal suggestion.','Synchronisiere Aktivitäten für einen persönlichen Vorschlag.','Synchronisez vos activités pour un conseil personnalisé.')
  return <><h2 id="modalHeading">Weekrapport</h2>
    <div className="stack">
      <div className="row">
        <button className="iconbtn" aria-label="Vorige week" disabled={!first||first>=w.dates[0]} onClick={()=>set(offset+1)}><ArrowLeft/></button>
        <b>{label(w.dates[0])} – {label(end,'full')}</b>
        <button className="iconbtn" aria-label="Volgende week" disabled={!offset} onClick={()=>set(offset-1)}><ArrowRight/></button>
      </div>
      <section className="lab"><div className="row wrap"><h3>{w.mode==='time'?'Sporttijd':'Trainingsbelasting'}</h3><strong>{number(w.amount)} {unit}</strong></div>
        <div className="weeklyPlot">{w.current.map((p,i)=><div key={p.date}>
          <small>{number(p.amount)}</small><div><i style={{height:(100*p.amount/max)+'%'}}/></div>
          <b>{label(p.date,'day')}</b><span style={{color:colors[w.flags[i].level+1]}} aria-label={levels[w.flags[i].level+1]}>●</span>
        </div>)}</div>
        <small>Vorige week · {number(w.before)} {unit} {w.before>0?' · '+signed(100*(w.amount/w.before-1))+'%':''}</small>
        {!!w.missed&&<p>Onvolledige gegevens</p>}
      </section>
      <div className="scaleStats">
        <div><small>Conditietrend · 42 d</small><b>{w.delta==null?'–':signed(w.delta,1)+' '+unit+'/d'}</b></div>
        <div><small>Herstel bevestigd</small><b>{w.returned} / {w.acts.length}</b></div>
        <div><small>Slaapscore</small><b>{number(score)} / 100</b></div>
        <div><small>Slaapduur</small><b>{sleep==null?'–':dur(sleep*60)}</b></div>
      </div>
      <section className="lab"><h3>Persoonlijke records</h3>
        {!w.records.length?<small>Geen nieuwe records</small>:w.records.map(({key,sport,best})=><button className="link" key={sport+key} onClick={()=>open('activity',undefined,best.id)}>{sport} · {({km:'Afstand',sec:'Duur',climb:'Stijging',power:'Gem. vermogen'})[key]} · {key==='sec'?dur(best.sec):number(best[key],key==='km'?1:0)+' '+({km:'km',climb:'m',power:'W'})[key]}</button>)}
      </section>
      <section className="lab"><h3>Opvallende metingen</h3>
        {flags.length?flags.map(f=><p key={f.date}><b>{label(f.date)} </b>{f.hits.map(signalText).join(' · ')}</p>):<small>{w.flags.some(f=>f.level===0)?'Geen afwijkingen bij de beschikbare metingen':'Nog te weinig data'}</small>}
      </section>
      <section className="lab tipNext"><h3>Volgende week</h3><p>{advice}</p></section>
    </div>
  </>
}

export function ReportPreview(){
  const {data,today,open}=useApp()
  const end=sunday(today)
  const w=useMemo(()=>weekly(data,end),[data,end])
  const max=Math.max(1,...w.current.map(p=>p.amount))
  if(!w.acts.length&&!w.scores.some(v=>v!=null)&&!w.nights.some(v=>v!=null))return null
  return <button className="weekPreview" onClick={()=>open('weekly')}>
    <span className="row"><b><CalendarRange size={18}/>Weekrapport</b><span>{label(w.dates[0])} – {label(end)} <ChevronRight size={17}/></span></span>
    <span className="weekTotals">
      <span><strong>{w.acts.length}</strong><small>Trainingen</small></span>
      <span><strong>{w.mode==='time'?dur(w.amount*60):number(w.amount)+' pt'}</strong><small>{w.mode==='time'?'Sporttijd':'Belasting'}</small></span>
      <span className="weekColumns" aria-hidden>{w.current.map(p=><i key={p.date} style={{height:Math.max(4,p.amount*100/max)+'%'}}/>)}</span>
    </span>
  </button>
}
