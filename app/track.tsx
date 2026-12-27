/** @jsxImportSource ./i18n */
'use client'
import {useEffect,useEffectEvent,useMemo,useRef,useState,type CSSProperties} from 'react'
import {MapPinned,Maximize2,X,Play,Pause,RefreshCw} from 'lucide-react'
import {dur,number,type Activity,type Sample} from './core'
import {useChoice} from './choice'
import {StreetMap} from './street-map'
import {routeReplay,route,routeColors} from './route-data'
import {useApp} from './context'

type Model=NonNullable<ReturnType<typeof route>>
export function Outline({model,index,fraction=0,animate=false}:{model:Model;index?:number;fraction?:number;animate?:boolean}){
  const {runs,fixes,project}=model
  const lines=useMemo(()=>runs.map((r,i)=><polyline fill="none" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" key={i}
    points={r.pts.map(p=>project(p).join(',')).join(' ')} stroke={routeColors[r.z]}/>),[runs,project])
  return <svg viewBox="0 0 400 220" role="img" aria-label="Gps-spoor met inspanningskleuren">
    {lines}
    {[0,fixes.length-1,...(index!=null?[index]:[])].map((j,i)=>{
      let [x,y]=project(fixes[j]??fixes[0])
      if(i===2 && fraction && fixes[j+1]){
        const [nx,ny]=project(fixes[j+1])
        x+=(nx-x)*fraction
        y+=(ny-y)*fraction
      }
      return <circle key={i} cx={x} cy={y} r={i===2?6:4.5} stroke="white" strokeWidth="2" fill={['#019875','#d83854','#142639'][i]}/>
    })}
    {animate&&runs.length>0&&<circle r="6" fill="white" className="runner"><animateMotion dur="8s" repeatCount="indefinite"
      path={runs.map(r=>'M'+r.pts.map(p=>project(p).join(',')).join(' L')).join(' ')}/></circle>}
  </svg>
}
type PlayerProps={model:Model;timed:boolean;name?:string}
type Replay=ReturnType<typeof routeReplay>
function RouteControls({model,replay,progress,playing,toggle,seek,rate,setRate,large=false}:{
  rate:number;setRate:(v:number)=>void;model:Model;replay:Replay;progress:number;playing:boolean;toggle:()=>void;seek:(n:number)=>void;large?:boolean
}){
  const {scale,fixes}=model
  const {i,fraction,gap,km,seconds,point,speed,estimated,stopped}=replay.position(progress)
  const time=seconds==null?Math.round(progress*100)+'%':(seconds<36000?'0':'')+dur(seconds,true)
  const hr=point?.hr && point.hr<260?point.hr:undefined
  const info=useMemo(()=>({
    speed:fixes.some(p=>p.speed!=null),alt:fixes.some(p=>p.alt!=null),
    missing:model.runs.some(run=>run.z===5)
  }),[model,fixes])
  return <>
    <StreetMap model={model} index={i} fraction={fraction} gap={gap} select={index=>seek(replay.steps[index])}>
      <Outline model={model} index={gap?undefined:i} fraction={fraction}/>
    </StreetMap>
    <div className="routeDeck">
      <div className="routeScrub">
        <button type="button" className="iconbtn" aria-label={playing?'Pauzeren':'Route afspelen'} onClick={toggle}>
          {playing?<Pause size={18} fill="currentColor"/>:<Play size={18} fill="currentColor"/>}
        </button>
        <input aria-label="Positie op route" type="range" min="0" max="1" step="any"
          value={progress} aria-valuetext={time} onChange={e=>seek(+e.target.value)}
          style={{'--played':progress*100+'%'} as CSSProperties}/>
        <b>{time}</b>
      </div>
      {(scale.min>0||replay.clock)&&<div className="routeNumbers">
        {replay.clock&&<span>Gps-afstand<b>{number(km,2)} km</b></span>}
        {scale.min>0&&<span>Hartslag<b><i style={{background:routeColors[scale.zone(hr)]}}/>{hr?number(hr)+' bpm':'–'}</b></span>}
        {(replay.clock||info.speed)&&<span>Snelheid<b>{speed==null?'–':(estimated?'≈ ':'')+number(speed,1)+' km/u'}</b></span>}
        {large&&info.alt&&<span>Hoogte<b>{point?.alt==null?'–':number(point.alt)+' m'}</b></span>}
      </div>}
      {replay.clock&&<div className="row routeRate">
        <small>{gap?'Geen gps-signaal':stopped?'Stilstand':estimated?'Gps-schatting':'Verstreken tijd'} · {dur(replay.span,true)}</small>
        <select className="period" aria-label="Afspeelsnelheid" value={rate} onChange={e=>setRate(+e.target.value)}>
          {[1,5,20,60,120,300].map(v=><option key={v} value={v}>{v}×</option>)}
        </select>
      </div>}
      {scale.min>0?<div className="routeKey">
        <div className="routeHeading"><small>{scale.exact?'Garmin-zones':'Hartslag op de route'}</small>
          <small>{gap?'Geen gps-signaal':info.missing?'Grijs · geen meting':''}</small></div>
        {scale.min!==scale.max&&<div className="routeLegend">{routeColors.slice(0,5).map((color,j)=>
          <span key={j} style={{borderColor:color}}>{scale.exact?'Z'+(j+1):j===0?scale.min+' bpm':j===4?scale.max+' bpm':''}</span>)}</div>}
      </div>:<small>{gap?'Geen gps-signaal.':'Grijs · geen hartslag bij de gps-punten.'}</small>}
    </div>
  </>
}

function RoutePlayer({model,timed,name}:PlayerProps){
  const replay=useMemo(()=>routeReplay(model,timed),[model,timed])
  const [progress,setProgress]=useState(0)
  const [rate,setRate]=useChoice('route.rate',1,[1,5,20,60,120,300])
  const [playing,play]=useState(false)
  const [expandedAt,expand]=useState<number>()
  const modal=useRef<HTMLDialogElement>(null)
  const expanded=expandedAt!=null
  useEffect(()=>{
    if(!expanded)return
    const dialog=modal.current!
    dialog.showModal()
    return ()=>dialog.close()
  },[expanded])

  // Follow elapsed time instead of advancing by one sample per timer tick.
  const readProgress=useEffectEvent(()=>progress)
  useEffect(()=>{
    if(!playing)return
    const start=performance.now(),from=readProgress()
    let frame=0
    const tick=(now:number)=>{
      const next=Math.min(1,from+Math.max(0,now-start)/(replay.clock?replay.span*1000/rate:24000))
      setProgress(next)
      if(next<1)frame=requestAnimationFrame(tick)
      else play(false)
    }
    const hide=()=>{if(document.hidden)play(false)}
    document.addEventListener('visibilitychange',hide)
    frame=requestAnimationFrame(tick)
    return ()=>{cancelAnimationFrame(frame);document.removeEventListener('visibilitychange',hide)}
  },[playing,rate,replay])
  function toggle(){
    if(!playing && progress>=1)setProgress(0)
    play(active=>!active)
  }
  function seek(t:number){
    play(false)
    setProgress(t)
  }
  const controls={model,replay,playing,toggle,seek,rate,setRate}
  const close=()=>expand(undefined)
  return <section className="routeCard">
    <div className="row wrap"><h3 className="inline"><MapPinned size={18}/>Route</h3>
      <button type="button" className="link openRoute" aria-label="Volledige route op OpenStreetMap openen"
        aria-haspopup="dialog" aria-expanded={expanded} onClick={()=>expand(progress)}>
        OpenStreetMap <Maximize2 size={16}/>
      </button>
    </div>
    <RouteControls {...controls} progress={expandedAt??progress}/>
    {expanded&&<dialog ref={modal} className="routeFull" aria-label="Volledige route op OpenStreetMap"
      onCancel={e=>{e.preventDefault();e.stopPropagation();close()}}>
      <div className="routeTop">
        <MapPinned size={21}/><div><h3>{name||'Route'}</h3><small>OpenStreetMap</small></div>
        <button type="button" className="iconbtn" aria-label="Grote kaart sluiten" onClick={close}><X size={21}/></button>
      </div>
      <RouteControls {...controls} progress={progress} large/>
    </dialog>}
  </section>
}

export function Track({points,limits,timed=true}:{points:Sample[],limits?:number[];timed?:boolean}){
  const model=useMemo(()=>route(points,limits),[points,limits])
  return model?<RoutePlayer model={model} timed={timed}/>:null
}
export function ActivityRoute({a}:{a:Activity}){
  const {pending,connected,busy,syncDetail,demo}=useApp()
  const model=useMemo(()=>route(a.points??[],a.hrLimits),[a.points,a.hrLimits])
  if(model)return <>
    <RoutePlayer key={a.id} model={model} name={a.name} timed/>
    {!demo&&connected&&a.garminId&&!a.startMs&&
      <button className="link" disabled={!!pending||!!busy} onClick={()=>syncDetail(a)}>
        <RefreshCw size={15}/>Tijdstempels en pauzes vernieuwen
      </button>}
  </>
  const status=pending===a.id?'Gps en meetpunten ophalen…':a.detailState==='no-gps'||a.detailState==='done'||a.recorded?
    'Geen bruikbaar gps-spoor opgenomen.':a.detailState==='unavailable'?'Geen bruikbaar origineel van Garmin. Puls probeert het na 7 dagen opnieuw bij gebruik.':
    a.detailState==='failed'?'Ophalen mislukt. Puls probeert het na een uur opnieuw.':
    a.fitSets?.length?'Garmin leverde sets zonder gps-spoor.':
    !a.garminId?'Deze activiteit bevat geen gps-spoor.':!connected?'Koppel Garmin om je route automatisch op te halen.':'De route wordt automatisch opgehaald zodra Puls online is.'
  return <div className="inset row wrap"><small>{status}</small>
    {!demo&&a.garminId&&pending!==a.id&&<button className="link" disabled={!!pending||!!busy} onClick={()=>syncDetail(a)}><RefreshCw size={15}/>{connected?'Opnieuw proberen':'Koppel Garmin'}</button>}</div>
}
