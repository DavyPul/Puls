/** @jsxImportSource ./i18n */
import {useChoice} from './choice'
import { useMemo, useState } from 'react'
import { Activity as Pulse, ChevronLeft, ChevronRight, RefreshCw, TrendingUp, Wind, ChartNoAxesCombined } from 'lucide-react'
import { useApp } from './context'
import { dur, label, number, range, shift } from './core'
import { Basis } from './evidence'
import { matches, options } from './sports'
import { Curve, sportIcons, sportColor } from './visuals'
import { buildup, dose, oxygenData, windows, type Buildup, type Input, type Oxygen, type TrainingPoint } from './condition'
import { ConditionChart } from './condition-chart'

const signed = (n: number) => Math.abs(n)<.05 ? number(0,1) : (n>0?'+':'−')+number(Math.abs(n),1)
const measure = (mode: Input) => mode==='time'?'min':'pt'
const labels = ['4 weken','12 weken','26 weken','1 jaar']

export function ConditionLink() {
  const {data,date,go,demo} = useApp()
  const model = useMemo(()=>buildup(data,date,84,'Alle sporten'),[data,date])
  return <button className="condLink box" onClick={()=>go('Trends')}>
    <span className="condLinkTitle">
      <b className="inline"><ChartNoAxesCombined size={20} color="var(--green)"/>Trainingsopbouw</b>
      <small>{demo?'Demo · ':''}{model.priorMissing?'Onvolledige reeks':model.mode==='load'?'Garmin-belasting':'Sportminuten'}</small>
    </span>
    {model.usable>0 && <Curve mini color="var(--mint)" list={model.points.map(p=>p.slow)}/>}
    <span className="condLinkFigure">{model.usable>0 ? <>
      <b>{number(model.now.slow,1)} <small>{measure(model.mode)}/dag</small></b>
      <small>{model.change==null?'12 weken':signed(model.change)+' in 28 d'}</small>
    </>:<span>Bekijk trend</span>}</span>
    <ChevronRight className="muted" size={18}/>
  </button>
}

function Arrows({index,length,select,what}:{index:number;length:number;select:(i:number)=>void;what:string}){
  return <span className="inline condArrows">
    <button className="iconbtn" aria-label={'Vorige '+what} disabled={!index} onClick={()=>select(index-1)}><ChevronLeft size={17}/></button>
    <button className="iconbtn" aria-label={'Volgende '+what} disabled={index>=length-1} onClick={()=>select(index+1)}><ChevronRight size={17}/></button>
  </span>
}

function SessionList({point,mode}:{point:TrainingPoint;mode:Input}){
  const {open} = useApp()
  return <div className="condDay">
    <div className="row wrap">
      <b>{label(point.date,'full')}</b>
      {point.sessions.length>0 && <span>{point.missed===point.sessions.length?'Geen waarde':
        (point.missed?'Deels · ':'')+number(point.amount,1)+' '+measure(mode)}</span>}
    </div>
    {!point.sessions.length && <small>{point.slow==null?'Vóór je eerste bruikbare training.':'Geen activiteit geregistreerd op deze dag.'}</small>}
    {point.sessions.map(a=>{
      const Icon=sportIcons[a.sport],value=dose(a,mode)
      return <button key={a.id} onClick={()=>open('activity',undefined,a.id)} className="condSession">
        <Icon size={20} color={sportColor(a.sport)}/>
        <span><b translate="no">{a.name}</b><small>{a.clock}{a.sec?' · '+dur(a.sec):''}</small></span>
        {mode==='load' && <b>{value==null?'–':number(value)+' pt'}</b>}
        <ChevronRight size={15}/>
      </button>
    })}
    {point.slow!=null && point.previous!=null && !point.missed &&
      <small>{number(point.previous,1)===number(point.slow,1)?'De groene lijn bleef afgerond op ':<>De groene lijn ging die dag van <b>{number(point.previous,1)}</b> naar </>}<b>{number(point.slow,1)} {measure(mode)}/dag</b>.</small>}
    {!!point.missed && <small className="condCaution">Bij {point.missed} {point.missed===1?'activiteit ontbreekt':'activiteiten ontbreekt'} de {mode==='time'?'duur':'Garmin-belasting'}.</small>}
  </div>
}

function LoadPlot({model,quick,toggle}:{model:Buildup;quick:boolean;toggle:(flag:boolean)=>void}) {
  const {open} = useApp()
  const [picked,select]=useState<number>()
  const {points,mode,change} = model
  const i=Math.min(picked??points.length-1,points.length-1)
  const p=points[i], unit=measure(mode)+'/dag'
  if(!model.usable) return <div className="condBlank">
    <Pulse size={32} color="var(--green)"/>
    <h3>Je eerste grafiek</h3>
    <p>Voeg een activiteit met een duur of Garmin-belasting toe. Puls tekent de lijn vanaf je eerste bruikbare training.</p>
    <button className="btn quiet" onClick={()=>open('connect')}>Activiteiten ophalen</button>
  </div>
  const last=i===points.length-1
  const tail = model.last && model.last < shift(model.now.date,-6) ? model.last : undefined
  return <>
    <div className="row condHeadline">
      <div>
        <small>{last?'Opbouw op ':''}{label(p.date,'full')}</small>
        <div className="condBig">{number(p.slow,1)} <small>{unit}</small></div>
      </div>
      {!last ? <button className="link" onClick={()=>select(points.length-1)}>Naar einddatum</button>
       : change!=null ? <div className="condDelta">
        <b>{signed(change)} <small>{unit}</small></b><small>tegenover 28 dagen eerder</small>
      </div> : <small className="condCaption">{model.priorMissing?'Onvolledige reeks':'Eerste weken in beeld'}</small>}
    </div>
    <div className="condLegend">
      <span className="inline"><i/>Opbouw · 42 d</span>
      <button aria-pressed={quick} onClick={()=>toggle(!quick)} className="inline" aria-label="Recente belasting van 7 dagen">
        <i/>{quick?'7 d · '+number(p.fast,1):'Toon 7 d'}
      </button>
    </div>
    <ConditionChart days={points.map(p=>p.date)} series={points.map(p=>({date:p.date,value:p.slow,quick:p.fast,amount:p.amount,missing:!!p.missed}))}
      quick={quick} index={i} select={select} unit={unit}/>
    <div className="row condFoot">
      <span><small className="inline"><i/>Per dag in {measure(mode)} · piek {number(Math.max(...points.map(p=>p.amount)),1)}</small>
        <small>Tik of schuif over de grafiek.</small></span>
      <Arrows index={i} length={points.length} select={select} what="dag"/>
    </div>
    <SessionList point={p} mode={mode}/>
    {tail && <p className="condCaution">Laatste bruikbare activiteit op {label(tail,'full')}. Ontbreekt er iets? Werk je activiteiten bij voor je de daling interpreteert.</p>}
    {model.first && points.some(v=>v.early) && <p className="condCaution">De berekening start bij nul met je gegevens vanaf {label(model.first,'full')}. In de eerste weken kan ze daardoor extra snel stijgen.</p>}
  </>
}

function Training({model,sport,setSport,source,setSource,sports}:{
  model:Buildup; sport:string; setSport:(s:string)=>void; source?:Input; setSource:(s?:Input)=>void; sports:string[]
}){
  const {archive,demo,loadingArchive,go}=useApp()
  const [quick,toggle]=useChoice('condition.quick',false)
  const {mode,points,priorMissing,sampleSize}=model
  const gaps=model.included<model.count || !!priorMissing
  return <section className="box pad condBlock">
    <h2 className="inline"><TrendingUp size={23} color="var(--green)"/>Trainingsopbouw</h2>
    <div className="condFilters">
      <select aria-label="Sport voor trainingsopbouw" value={sport} onChange={e=>{setSport(e.target.value);setSource(undefined)}}>
        {['Alle sporten',...sports].map(s=><option key={s}>{s}</option>)}
      </select>
      <select aria-label="Berekening trainingsopbouw" value={source??'auto'} onChange={e=>setSource(e.target.value==='auto'?undefined:e.target.value as Input)}>
        <option value="auto">{source?'Automatisch':mode==='load'?'Auto · belasting':'Auto · minuten'}</option>
        <option value="load" disabled={!model.anyLoad}>Garmin-belasting</option>
        <option value="time" disabled={!model.anyTime}>Trainingsduur</option>
      </select>
    </div>
    <LoadPlot model={model} quick={quick} toggle={toggle} key={sport+points.length+mode}/>
    {model.usable>0 && <>
      <div className="condExplain">
        <b>{model.count ? model.included+' van '+model.count+(model.count===1?' activiteit':' activiteiten')+' meegeteld' : 'Geen activiteiten in deze periode'}</b>
        <p>{mode==='time'?'Elke minuut telt even zwaar. Je lijn stijgt als je op een dag langer traint dan je gewogen gemiddelde.':
          'Puls telt de Garmin-punten van je trainingen op. Een dag met meer punten dan je gewogen gemiddelde trekt de lijn omhoog.'}</p>
        {!source && !!sampleSize && <p>Automatisch kiest Garmin-punten vanaf 90% dekking en minstens één positieve score. Dit is een weergavekeuze van Puls. Ontbrekende punten blijven onbekend.</p>}
        {!source && mode==='time' && !!sampleSize && <p>Garmin-belasting beschikbaar bij {model.loadCount} van {sampleSize} {sampleSize===1?'activiteit':'activiteiten'} die Puls voor de bronkeuze bekijkt. Je kunt bovenaan zelf kiezen.</p>}
        {gaps && <p className="condCaution">Activiteiten zonder {mode==='time'?'duur':'belastingsscore'} zijn weggelaten. De lijn kan te laag liggen. Een oranje stip markeert zo’n dag.</p>}
        {!demo && (loadingArchive || archive?.next!=null) && <button className="link" onClick={()=>go('Activiteiten')}>Bekijk de onvolledige historiek <ChevronRight size={15}/></button>}
      </div>
      <details className="entryMore condMethod">
        <summary>Hoe berekent Puls deze lijn?</summary>
        <p>Puls telt je trainingen per kalenderdag op en berekent een gewogen gemiddelde. Een dag boven je vorige gemiddelde trekt de lijn omhoog. Na lichtere dagen zakt ze geleidelijk. Je conditie kan intussen verbeteren door herstel.</p>
        <p>De groene lijn heeft een tijdconstante van 42 dagen. Een training telt na 42 dagen nog voor ongeveer 37% van haar eerste bijdrage mee. De paarse lijn reageert sneller, met 7 dagen als tijdconstante. Beide lijnen tonen trainingsbelasting.</p>
        <p>De rekenregel is <b>nieuw = vorig + (dagtotaal − vorig) × (1 − exp(−1/τ))</b>. De waarden voor τ zijn vaste keuzes van Puls. Je ziet een beschrijving van je trainingen, geen voorspelling van je prestatie of vermoeidheid.</p>
        <p>Puls rekent vanaf je eerste bruikbare activiteit, met nul als beginwaarde. Ook oudere trainingen buiten het zichtbare venster tellen mee. Een dag zonder registratie voegt niets toe. Pauzes en ontbrekende synchronisaties zien er daardoor hetzelfde uit.</p>
        <p>Automatisch kiest de bron met de meeste beschikbare waarden over 126 dagen, of de hele historiek als die periode leeg is. Bij gelijke dekking krijgt Garmin voorrang als er een positieve score is. De gekozen eenheid geldt voor de hele lijn.</p>
        <p>De vergelijking met 28 dagen geleden verschijnt zodra ook die dag buiten de eerste 42 dagen valt en er in de 154 dagen tot de einddatum geen ontbrekende waarden in de gekozen bron zijn. Dit zijn weergavekeuzes van Puls.</p>
      </details>
      <Basis ids={['responses','constants','limits','recovery','garminDose']}/>
    </>}
  </section>
}

function OxygenPlot({stats,days}:{stats:ReturnType<typeof oxygenData>;days:string[]}){
  const [picked,select]=useState<number>()
  const i=Math.min(picked??stats.points.length-1,stats.points.length-1)
  const {points,latest,current,prior,difference}=stats
  const p=points[i]
  const unit='ml/kg/min'
  if(!p) return <div className="condExplain">
    <b>Geen schatting in deze periode</b>
    <p>{latest?'De laatste waarde was '+number(latest.value,1)+' op '+label(latest.date,'full')+'. Kies een langere periode of een vroegere einddatum.':
      'Garmin geeft alleen een schatting door als je toestel en je activiteit daarvoor in aanmerking komen.'}</p>
  </div>
  return <>
    <div className="row condHeadline">
      <div>
        <small>{i===points.length-1?'Laatste · ':''}{label(p.date,'full')}</small>
        <div className="condBig">{number(p.value,1)} <small>{unit}</small></div>
      </div>
      <Arrows index={i} length={points.length} select={select} what="schatting"/>
    </div>
    <ConditionChart days={days} series={points} index={i} select={select} oxygen unit={unit}/>
    <small>{points.length} {points.length===1?'schatting':'schattingen'} in beeld. Alleen de stippen zijn geregistreerde waarden.</small>
    <div className="condCompare">
      <span><small>Vorige 28 dagen</small><b>{number(prior.value,1)}</b><small>{prior.count} {prior.count===1?'waarde':'waarden'}</small></span>
      <span><small>Laatste 28 dagen</small><b>{number(current.value,1)}</b><small>{current.count} {current.count===1?'waarde':'waarden'}</small></span>
    </div>
    {difference!=null ? <p>Je middelste waarde (mediaan) {Math.abs(difference)<.05?'bleef nagenoeg gelijk.':<>lag <b>{number(Math.abs(difference),1)} {unit} {difference>0?'hoger':'lager'}</b> dan in de 28 dagen ervoor.</>} Kleine verschillen kunnen meetruis zijn.</p>:
      <p>Puls vergelijkt de mediaan van twee periodes van 28 dagen zodra beide minstens drie waarden bevatten. Dat helpt om de invloed van één uitschieter te beperken.</p>}
  </>
}

function Endurance({span,preferred}:{span:number;preferred?:Oxygen}) {
  const {data,date,demo,connected,syncOxygen,busy}=useApp()
  const [selection,set]=useChoice<Oxygen|''>('condition.oxygen','',['','vo2','vo2General'])
  const bike=oxygenData(data.days,date,span,'vo2'), general=oxygenData(data.days,date,span,'vo2General')
  const fallback=bike.points.length>=general.points.length?'vo2':'vo2General'
  const chosen=selection || preferred || fallback
  const stats=chosen==='vo2'?bike:general
  return <section className="box pad condBlock">
    <h2 className="inline"><Wind size={22} color="var(--sky)"/>Uithoudingsvermogen</h2>
    <p>Je geschatte VO₂max geeft aan hoeveel zuurstof je bij maximale inspanning per kilogram per minuut kunt gebruiken.</p>
    <div className="seg condTypes" role="group" aria-label="VO₂max-reeks">
      <button className={chosen==='vo2'?'on':''} aria-pressed={chosen==='vo2'} onClick={()=>set('vo2')}>Fietsen</button>
      <button className={chosen==='vo2General'?'on':''} aria-pressed={chosen==='vo2General'} onClick={()=>set('vo2General')}>Algemeen</button>
    </div>
    <OxygenPlot key={chosen+span} stats={stats} days={range(date,span)}/>
    <p className="condSubtle">{chosen==='vo2General'?'Algemeen omvat onder meer lopen en wandelen.':'Dit is de afzonderlijke fietsreeks.'} Vergelijk telkens dezelfde reeks onder vergelijkbare omstandigheden.</p>
    {!demo && <div className="row wrap">
      <button className="link" disabled={!!busy} onClick={()=>void syncOxygen(span)}>
        <RefreshCw size={16}/>{connected?'VO₂max ophalen · '+labels[windows.findIndex(n=>n===span)]:'Garmin koppelen'}
      </button>
    </div>}
    <Basis ids={['oxygen','vo2Garmin']}/>
  </section>
}

export function ConditionPanel() {
  const {date,data,demo,go,open,real,switchDemo}=useApp()
  const [period,choose]=useChoice('condition-panel.period1',1)
  const [sport,filter]=useChoice('condition-panel.sport1','Alle sporten')
  const [stored,saveSource]=useChoice<Input|'auto'>('condition.source','auto',['auto','load','time'])
  const source=stored==='auto'?undefined:stored
  const set=(v?:Input)=>saveSource(v??'auto')
  const span=windows[period]
  const sports=useMemo(()=>options(data.acts.filter(a=>a.date<=date)),[data,date])
  const active=sports.includes(sport)?sport:'Alle sporten'
  const model=useMemo(()=>buildup(data,date,span,active,source),[data,date,span,active,source])
  const discipline=active==='Alle sporten' ? undefined : data.acts.find(a=>a.date<=date && matches(a,active))?.sport
  const preferred=discipline==='Fietsen'?'vo2':discipline==='Hardlopen'||discipline==='Wandelen'?'vo2General':undefined
  return <div className="stack condPage">
    <div className="row wrap condPeriod">
      <div className="seg" role="group" aria-label="Periode van de grafieken">
        {labels.map((label,i)=><button key={i} className={period===i?'on':''} aria-pressed={period===i} onClick={()=>choose(i)}>{label}</button>)}
      </div>
      <small>{label(model.points[0].date,'full')} – {label(date,'full')}</small>
    </div>
    {demo && <div className="row wrap demoNotice">
      <span>Demo met fictieve gegevens</span>
      {real.acts.length || real.days.length ? <button className="link" onClick={()=>switchDemo(false)}>Mijn gegevens</button>:
        <button className="link" onClick={()=>open('connect')}>Garmin koppelen</button>}
    </div>}
    <div className="condGrid">
      <Training model={model} sport={active} setSport={filter} source={source} setSource={set} sports={sports}/>
      <div className="stack">
        <Endurance key={active} preferred={preferred} span={span}/>
        <section className="box pad condNote">
          <h3>Word ik fitter?</h3>
          <p>De groene lijn laat zien hoeveel je hebt getraind. Een stijging alleen bewijst nog geen conditiewinst. Kijk over meerdere weken of je VO₂max ook stijgt. Je kunt op een rustdag herstellen terwijl de groene lijn iets daalt.</p>
          <p>Voor krachttraining zijn je gewichten en herhalingen nuttiger om vooruitgang te volgen.</p>
          <div className="row wrap">
            <button className="link" onClick={()=>go('Herstel','Energie')}>Herstel <ChevronRight size={16}/></button>
            <button className="link" onClick={()=>go('Herstel','Fitness')}>Krachttraining <ChevronRight size={16}/></button>
          </div>
        </section>
      </div>
    </div>
  </div>
}

export function TrendsSummary({details}:{details:()=>void}) {
  const {data,date,open}=useApp()
  const [picked,select]=useState<number>()
  const model=useMemo(()=>buildup(data,date,84,'Alle sporten'),[data,date])
  const index=picked??model.points.length-1, point=model.points[index]
  return <section className="detailGrid trendSummary">
    <div className="box pad stack">
      <div className="row wrap">
        <h3 className="inline"><TrendingUp size={19} color="var(--green)"/>Trainingsopbouw</h3>
        <small>12 weken</small>
      </div>
      {model.usable?<><div className="row wrap">
        <b className="condBig">{number(point.slow,1)} <small>{measure(model.mode)}/dag</small></b>
        {index!==model.points.length-1?<button className="link" onClick={()=>select(undefined)}>Naar {label(date)}</button>:
          model.change!=null&&<span className="trendChange">{signed(model.change)} in 4 weken</span>}
      </div>
      <p className="caption">{model.mode==='time'?'De trainingsduur van recente sessies':'Recente Garmin-belasting'} weegt het zwaarst mee.</p>
      <ConditionChart days={model.points.map(p=>p.date)} series={model.points.map(p=>({date:p.date,value:p.slow}))}
        index={index} select={select} unit={measure(model.mode)+"/dag"} compact/>
      <div className="row wrap">
        <small>{label(point.date,'full')} · {point.slow==null?'Geen historiek':point.missed?'Onvolledige dag':number(point.amount)+' '+measure(model.mode)}</small>
        <button className="link" onClick={details}>Analyse</button>
      </div>
      {model.priorMissing>0&&<small>Bij sommige trainingen ontbreekt de {model.mode==='time'?'duur':'Garmin-belasting'}. De curve kan daardoor te laag uitvallen.</small>}
      {model.last&&model.last<shift(date,-6)&&<small>Laatste bruikbare activiteit op {label(model.last,'full')}. Controleer of alle trainingen zijn ingelezen.</small>}
      </>:<><p>Voeg een training met duur of Garmin-belasting toe.</p><button className="link" onClick={()=>open('connect')}>Activiteiten ophalen</button></>}
    </div>
    <div className="stack">
      <div className="row wrap"><h2>VO₂max</h2><small>Afgelopen 4 weken</small></div>
      <div className="box oxygenRows">
        {(['vo2','vo2General'] as const).map(key=>{
          const {points}=oxygenData(data.days,date,28,key)
          const difference=points.length>=2?points.at(-1)!.value-points[0].value:undefined
          const cycling=key==='vo2', Icon=sportIcons[cycling?'Fietsen':'Hardlopen'], color=cycling?'var(--blue)':'var(--orange)'
          return <button key={key} onClick={()=>open('metric',key)}>
            <Icon color={color} size={20}/><span>{cycling?'Fietsen':'Algemeen'}</span>
            <b>{number(points.at(-1)?.value,1)}</b>
            {points.length?<Curve mini color={color} list={points.map(p=>p.value)}/>:<small>Geen meting</small>}
            <strong style={{color}}>{difference==null?'–':signed(difference)}</strong>
          </button>
        })}
      </div>
      <small>Laatste meting in ml/kg/min. Het verschil loopt van het eerste tot het laatste punt op de lijn. De vergelijking van twee medianen staat in het detailvenster.</small>
      <p className="caption">De groene lijn toont je trainingsduur als een gewogen gemiddelde met een tijdconstante van 42 dagen. Een stijging alleen bewijst nog geen conditiewinst. Volg ook de evolutie van je VO₂max.</p>
      <button className="link" onClick={details}>Sport, belasting en VO₂max vergelijken</button>
    </div>
  </section>
}
