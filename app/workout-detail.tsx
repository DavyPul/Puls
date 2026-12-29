/** @jsxImportSource ./i18n */
import {useEffect,useId,useMemo,useState,type CSSProperties,type PointerEvent} from 'react'
import {Sun,Wind,CloudRain,Thermometer} from 'lucide-react'
import {avg,dur,label,number,speed,values,type Activity,type Sample} from './core'
import {useApp} from './context'
import {l} from './locale'
import {gps} from './route-data'
import {fetchWeather,resemblance,windOnRoute} from './ride'
import {weightAt} from './personal'

const channels=[
  ['hr','Hartslag','bpm','var(--rose)'],['power','Vermogen','W','var(--violet)'],
  ['speed','Snelheid','km/u','var(--blue)'],['alt','Hoogte','m','var(--teal)'],['rpm','Cadans','rpm','var(--orange)']
] as const
type Field=typeof channels[number][0]

function draw(points:Sample[],field:Field,lo:number,hi:number){
  const first=points[0].sec,span=points.at(-1)!.sec-first
  const toX=(p:Sample,i:number)=>span?640*(p.sec-first)/span:640*i/(points.length-1)
  const toY=(n:number)=>144-(n-lo)*136/(hi-lo)
  const segments:string[]=[]
  const fill:string[]=[]
  let part='',start=0,prev=0
  function finish(){
    if(part){segments.push(part);fill.push(part+'L'+prev+',152L'+start+',152Z');part=''}
  }
  for(const [i,p] of points.entries()){
    if(p.gap||i>0&&p.sec-points[i-1].sec>Math.max(90,5*span/points.length))finish()
    const n=p[field]
    if(n==null){finish();continue}
    const x=+toX(p,i).toFixed(2),y=+toY(n).toFixed(2)
    if(!part)start=x
    part+=(part?'L':'M')+x+','+y
    prev=x
    if(field==='speed'&&p.pauseUntil!=null&&span>0){
      prev=Math.min(640,640*(p.pauseUntil-first)/span)
      part+='L'+prev+','+toY(0)
    }
  }
  finish()
  return {line:segments.join(''),area:fill.join(''),first,span,toX,toY}
}

function Graph({pts,def,other,focus,move}:{pts:Sample[];def:typeof channels[number];other?:Sample[];focus:number;move:(n:number)=>void}){
  const [field,title,unit,color]=def
  const id=useId().replaceAll(':','')
  const digits=field==='speed'?1:0
  const plot=useMemo(()=>{
    const list=values(pts.map(p=>p[field]))
    if(list.length<2)return
    const both=list.concat(values(other?.map(p=>p[field])??[]))
    const low=Math.min(...list),high=Math.max(...list),lo=Math.min(...both),hi=Math.max(lo+1,Math.max(...both))
    return {...draw(pts,field,lo,hi),b:other?.length?draw(other,field,lo,hi):undefined,low,high,lo,hi,mean:avg(list)}
  },[pts,field,other])
  if(!plot)return null
  const x=plot.toX(pts[focus],focus),n=pts[focus][field]
  function inspect(e:PointerEvent<HTMLDivElement>){
    const rect=e.currentTarget.getBoundingClientRect()
    const px=640*(e.clientX-rect.left)/rect.width
    let index=0,d=Infinity
    pts.forEach((v,i)=>{const a=Math.abs(plot!.toX(v,i)-px);if(a<d){index=i;d=a}})
    move(index)
  }
  return <section className="lab fineGraph" style={{'--series':color} as CSSProperties}>
    <div className="row wrap"><h3>{title}</h3>
      <b>{number(n,digits)} {unit} · {dur(pts[focus].sec,true)}</b>
    </div>
    <div className="graphCanvas" onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);inspect(e)}}
      onPointerMove={e=>{if(e.pointerType==='mouse'||e.currentTarget.hasPointerCapture(e.pointerId))inspect(e)}}>
      <svg viewBox="0 0 640 152" preserveAspectRatio="none" aria-hidden>
        <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop stopColor={color} stopOpacity=".4"/><stop offset="1" stopColor={color} stopOpacity=".025"/>
        </linearGradient></defs>
        {[8,42,76,110,144].map(y=><path key={y} d={'M0 '+y+'H640'} stroke="var(--line)" strokeDasharray="4 5"/>)}
        <path d={plot.area} fill={'url(#'+id+')'}/>
        {plot.b&&<path d={plot.b.line} fill="none" stroke="var(--sub)" strokeWidth="1.25" opacity=".8" vectorEffect="non-scaling-stroke"/>}
        <path d={plot.line} fill="none" stroke={color} strokeLinejoin="round" strokeWidth="1.55" vectorEffect="non-scaling-stroke"/>
        <path d={'M'+x+' 0V152'} stroke="var(--white)" opacity=".6" strokeDasharray="4 3"/>
      </svg>
      <small>{number(plot.hi,digits)}</small><small>{number(plot.lo,digits)}</small>
      {n!=null&&<i style={{left:x/6.4+'%',top:plot.toY(n)*100/152+'%'}}/>}
    </div>
    <div className="row">{[0,.5,1].map(f=><small key={f}>{dur(plot.first+plot.span*f,true)}</small>)}</div>
    <input type="range" min="0" max={pts.length-1} aria-label={title} value={focus} onChange={e=>move(+e.target.value)}/>
    <div className="row"><small>Min {number(plot.low,digits)}</small><small>Ø {number(plot.mean,1)} {unit}</small><small>Max {number(plot.high,digits)}</small></div>
  </section>
}
export function Series({pts,other}:{pts:Sample[];other?:Sample[]}){
  const [i,move]=useState(0)
  if(pts.length<2)return null
  const focus=Math.min(i,pts.length-1)
  return <>
    {other&&<small>{l('Kleur = eerste sessie · grijs = tweede · uitgelijnd op % van de tijd.','Colour = first · grey = second · aligned by elapsed %.','Farbe = erste · Grau = zweite · nach Zeitanteil ausgerichtet.','Couleur = première · gris = deuxième · alignement en % du temps.')}</small>}
    {channels.map(def=><Graph key={def[0]} def={def} pts={pts} other={other} focus={focus} move={move}/>)}
  </>
}

type Conditions=Awaited<ReturnType<typeof fetchWeather>>
export function Weather({a,b,onFlow}:{a:Activity;b?:Activity;onFlow?:(result:{id:string;flow?:NonNullable<ReturnType<typeof windOnRoute>>})=>void}){
  const [enabled,set]=useState(()=>{try{return localStorage.getItem('puls.meteo')==='yes'}catch{return false}})
  const [loaded,store]=useState<Record<string,{activity:Activity;result:Conditions|null;retry:number}>>({})
  const [retry,reload]=useState(0)
  const activities=b?[a,b]:[a]
  const weather=(activity:Activity)=>{
    const row=loaded[activity.id]
    return enabled&&row?.activity===activity&&row.retry===retry?row.result:undefined
  }
  const hasTrack=activities.some(z=>z.points?.some(gps))
  useEffect(()=>{
    let live=true
    if(enabled)for(const z of b?[a,b]:[a]){
      if(!z.points?.some(gps))continue
      fetchWeather(z).catch(()=>null).then(m=>{if(live)store(prev=>({...prev,[z.id]:{activity:z,result:m,retry}}))})
    }
    return ()=>{live=false}
  },[a,b,enabled,retry])
  const flow=weather(a)?.flow
  useEffect(()=>{onFlow?.({id:a.id,flow})},[onFlow,a.id,flow])
  function toggle(){
    store({})
    set(!enabled)
    try{localStorage.setItem('puls.meteo',enabled?'no':'yes')}catch{}
  }
  if(!hasTrack&&!a.weather&&!b?.weather)return <small>Weer vereist gps of Garmin-weergegevens.</small>
  return <section className="lab weather">
    <div className="row wrap"><h3>Weer onderweg</h3>{enabled&&hasTrack&&<button className="link" onClick={toggle}>Uitschakelen</button>}</div>
    <div className={b?'twoWeather':''}>
      {activities.map(z=>{
        const m=weather(z)
        const flow=m?.flow??(z.weather?windOnRoute(z,()=>z.weather):undefined)
        const wind=m?.wind??z.weather?.wind,temp=m?.temp??z.weather?.temp
        return <div key={z.id}>
          {b&&<b>{label(z.date)}</b>}
          {z.weather&&<small>Garmin · {number(z.weather.temp)} °C · {number(z.weather.wind)} km/u · {z.weather.condition}</small>}
          {enabled&&z.points?.some(gps)&&m===undefined&&<p>Weer ophalen…</p>}
          {m===null&&<button className="link" onClick={()=>reload(retry+1)}>Weer niet beschikbaar · Opnieuw</button>}
          {(m||z.weather)&&<div className="weatherGrid">
            <span><Thermometer/>{number(temp,1)} °C</span><span><Wind/>{number(wind,1)} km/u</span>
            {m&&<><span><CloudRain/>{number(m.rain,1)} mm</span><span><Sun/>{number(m.sun)} min</span></>}
          </div>}
          {m&&m.rain!=null&&m.rain>=.1&&<p>{l('Neerslag kan het wegdek gladder maken.','Rain may have made the surface slippery.','Regen kann den Belag rutschiger machen.','La pluie peut rendre la chaussée glissante.')}</p>}
          {flow&&<>
            <div className="flow"><i style={{width:flow.head+'%'}}/><i style={{width:flow.side+'%'}}/><i style={{width:flow.tail+'%'}}/></div>
            <div className="flowText"><span>Tegenwind {number(flow.head)}%</span><span>Dwars / zwak {number(flow.side)}%</span><span>Rugwind {number(flow.tail)}%</span></div>
            {flow.head>=35&&flow.tail>=35&&<small>{l('De wind werkte in beide richtingen.','Headwind and tailwind affected different sections.','Gegen- und Rückenwind auf verschiedenen Abschnitten.','Vent de face et de dos selon les tronçons.')}</small>}
            <b>{Math.abs(flow.effect)<1?'Wisselende of zwakke wind':flow.effect>0?'Netto tegenwind':'Netto rugwind'} · {number(Math.abs(flow.effect),1)} km/u</b>
          </>}
        </div>
      })}
    </div>
    {hasTrack&&!enabled?<><small>{l('Deel de datum en een afgeronde locatie (0,1°) met Open-Meteo voor deze en volgende routes. Je track blijft privé.','Share the date and rounded area (0.1°) with Open-Meteo for this and future routes. Your track stays private.','Datum und gerundeten Ort (0,1°) für diese und weitere Strecken mit Open-Meteo teilen. Deine Spur bleibt privat.','Partagez la date et une zone arrondie (0,1°) avec Open-Meteo pour ce trajet et les suivants. La trace reste privée.')}</small>
      <button className="btn quiet" onClick={toggle}>Weer inschakelen</button></>:
      <small>{l('Wind per afstand, vanaf 3 km/u langs je koers. Weer is een schatting, tijdverlies is niet meetbaar.','Wind by distance, from 3 km/h along your course. Weather estimates cannot measure time lost.','Wind nach Strecke, ab 3 km/h entlang des Kurses. Wetter geschätzt, Zeitverlust nicht messbar.','Vent selon la distance dès 3 km/h dans l’axe du trajet. Météo estimée, perte de temps non mesurable.')} {enabled&&<a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>}</small>}
  </section>
}
export function Comparison({a,b}:{a:Activity;b:Activity}){
  const {data,pref}=useApp()
  const match=useMemo(()=>resemblance(a,b),[a,b])
  const v=speed(a),base=speed(b)
  const perKg=(x:Activity)=>{
    const kg=weightAt(data,x.date)?.weightKg??pref.weight
    return kg&&x.power?number(x.power/kg,2):'–'
  }
  return <>
    <section className="lab">
      <h3>{match.same?'Vergelijkbare route':'Zelfde sport'} {match.overlap!=null?' · '+number(match.overlap*100)+'% gps-overlap':''}</h3>
      {v&&base?<strong>{number(Math.abs(v/base-1)*100,1)}% {v>base?'sneller':v<base?'trager':'gelijk'} · {label(a.date)}</strong>:null}
      {a.hr&&b.hr?<p>Δ {l('hartslag','heart rate','Puls','fréquence cardiaque')} {(a.hr>b.hr?'+':'')+number(a.hr-b.hr)} bpm</p>:null}
      <small>{l('Eerste activiteit ten opzichte van de tweede.','First session relative to the second.','Erste Einheit im Vergleich zur zweiten.','Première séance par rapport à la seconde.')}</small>
      {(a.power||b.power)?<div className="compare"><div><span>W/kg</span><b>{perKg(a)}</b><b>{perKg(b)}</b></div></div>:null}
    </section>
    <Weather a={a} b={b}/>
  </>
}
