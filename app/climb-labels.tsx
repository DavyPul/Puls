import {useEffect,useMemo,useState} from 'react'
import {Mountain} from 'lucide-react'
import {useApp} from './context'
import {dur,number,type Activity,type ClimbLabel} from './core'
import {type Climb} from './cycling-analysis'
import {ClimbChart} from './cycling-detail'
import {examples,lookup,nearby,plane} from './matching.js'
import {remembered,localRecord,resultLabel} from './climb-names.js'
import {makeTiles,tileKeys} from './openmap.js'

const tiles=makeTiles()
let follow=false
export function clearClimbConsent(){follow=false;tiles.clear()}
const types:Record<string,string>={own:'Eigen naam',saved:'Herhaald traject',reference:'Traject en rijrichting',alias:'Straat en regio',landmark:'Top of pas',road:'Straatnaam',pair:'Straatnamen',near:'Top in de buurt',place:'Plaats in de buurt'}
type Point={x:number;y:number}
type Area={roads:{name:string;path:Point[]}[];peaks:Point[];places:Point[];missing:number}
type Match={name:string;source:string;verified?:boolean;road?:string;place?:string;mappedRoad?:string;metres?:number}
type MapState={climbs:Climb[];areas?:Area[];message:string;pending?:boolean}
export function useClimbMap(climbs:Climb[],demo:boolean,practice:boolean){
  const [auto,choose]=useState(follow)
  const [stamp,request]=useState(0)
  const [loaded,set]=useState<MapState>()
  const local=demo&&!practice
  const active=!local&&!!(practice||stamp||auto)&&!!climbs.length
  const keys=useMemo(()=>active?[...new Set(climbs.flatMap(c=>tileKeys(c.profile)))]:[],[active,climbs])
  useEffect(()=>{
    if(!keys.length)return
    const stop=new AbortController()
    void tiles.get(keys,stop.signal,(i:number,n:number)=>{
      if(!stop.signal.aborted)set({climbs,pending:true,message:'Kaartvakken ophalen · '+i+' / '+n})
    }).then(({ok,missing})=>{
      if(stop.signal.aborted)return
      const areas=climbs.map(c=>nearby(c,ok)) as Area[]
      const count=climbs.filter((c,i)=>{
        const x=lookup(c,areas[i]) as Match|undefined
        return x&&(x.source!=='reference'||x.verified)
      }).length
      set({climbs,areas,message:missing?missing+' kaartvakken niet bereikbaar. Lokale herkenning blijft werken.':
        'OpenStreetMap · '+count+' van '+climbs.length+' met aanvullende kaartinformatie.'})
    }).catch(()=>{if(!stop.signal.aborted)set({climbs,message:'De kaart is niet bereikbaar. Lokale herkenning blijft werken.'})})
    return ()=>stop.abort()
  },[climbs,keys,stamp])
  const state:MapState|undefined=loaded?.climbs===climbs?loaded:!active?undefined:
    keys.length?{climbs,pending:true,message:'Kaart laden…'}:{climbs,message:'Geen bruikbare GPS-punten voor de kaart.'}
  return {state,practice,auto,
    search:()=>{set(undefined);request(v=>v+1)},toggle:(v:boolean)=>{follow=v;choose(v);request(0);if(!v)set(old=>old?.pending?undefined:old)}}
}
type Maps=ReturnType<typeof useClimbMap>
export function MapOptions({maps,demo}:{maps:Maps;demo:boolean}){
  const {open}=useApp()
  if(demo&&!maps.practice)return <div><small>Deze demorit heeft een fictief spoor. </small><button className="link" onClick={()=>open('klimtest')}>Bekijk de Vlaamse klassiekers</button></div>
  return <div className="stack climbMapOptions">
    {!maps.practice&&<small>De kaart is gratis. OpenFreeMap ontvangt je IP-adres en de kaartvakken rond de hellingen. Je volledige GPS-spoor en sportcijfers blijven buiten de kaartaanvraag.</small>}
    <button className="btn quiet" onClick={maps.search} disabled={maps.state?.pending}>{maps.state?'Kaart opnieuw controleren':'Zoek op de kaart'}</button>
    {!maps.practice&&<label className="inline"><input type="checkbox" checked={maps.auto} onChange={e=>maps.toggle(e.target.checked)}/> Automatisch bij volgende ritten in dit tabblad</label>}
    <small role="status">{maps.state?.message}</small>
  </div>
}
export function MapCredit(){
  return <small className="mapCredit"><a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap</a> · <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">© OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap-bijdragers</a> · ODbL</small>
}
function Sketch({c,area}:{c:Climb;area?:Area}){
  const to=plane(c.profile[0]),trace=c.profile.map(to)
  const xs=trace.map(p=>p.x),ys=trace.map(p=>p.y)
  const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys)
  const scale=Math.min(292/Math.max(1,x1-x0),120/Math.max(1,y1-y0))
  const xy=(p:Point)=>[170+scale*(p.x-(x0+x1)/2),84-scale*(p.y-(y0+y1)/2)]
  const path=(ps:Point[])=>'M'+ps.map(p=>xy(p).map(n=>n.toFixed(1)).join(',')).join('L')
  const a=xy(trace[0]),b=xy(trace.at(-1)!)
  const lines=area?.roads.map(r=>r.path.map(to)).filter(ps=>ps.some(p=>{const [x,y]=xy(p);return x>-60&&x<400&&y>-50&&y<220})).slice(0,200).map(path).join('')||''
  return <svg className="ascentMap" viewBox="0 0 340 166" aria-label="Klimtraject met een bolletje aan de voet en een vlag op de top" role="img">
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={lines} stroke="var(--sub)" opacity=".42" strokeWidth="1.7"/>
      <path d={path(trace)} stroke="var(--orange)" strokeWidth="4.3"/>
    </g>
    <circle cx={a[0]} cy={a[1]} r="6" fill="var(--green)" stroke="#fff" strokeWidth="2"/>
    <path d={'M'+b[0]+' '+b[1]+'v-17l12 4-12 5'} fill="currentColor" stroke="currentColor" strokeWidth="2"/>
    <text x="12" y="20" fontSize="12" fill="currentColor">N</text>
  </svg>
}
function demoNames(id:string):Record<string,ClimbLabel>{
  try{return JSON.parse(localStorage.getItem('puls.demo.climbs.'+id)??'{}')??{}}catch{return {}}
}
export function ClimbName({climb:c,i,maps,activity:a}:{climb:Climb;i:number;maps:Maps;activity?:Activity}){
  const {data,edit,demo,toast}=useApp()
  const [manual,setName]=useState<string>()
  const [sample,saveSample]=useState(()=>demo&&a?demoNames(a.id):{})
  const area=maps.state?.areas?.[i]
  const found=useMemo(()=>{
    const saved=a?remembered(c,demo?[{...a,labClimbs:sample}]:data.acts,a.id,i):undefined
    return (saved||((maps.practice||!demo)&&lookup(c,area))||undefined) as Match|undefined
  },[a,demo,sample,data.acts,c,i,area,maps.practice])
  const name=resultLabel(found,i,demo&&!maps.practice)
  function change(value?:string){
    if(!a)return
    const labClimbs={...(demo?sample:a.labClimbs)}
    if(value)labClimbs[i]=localRecord(c,value)
    else delete labClimbs[i]
    if(demo){
      saveSample(labClimbs)
      try{localStorage.setItem('puls.demo.climbs.'+a.id,JSON.stringify(labClimbs))}catch{toast('Alleen in dit venster bewaard.')}
    }else edit({...a,labClimbs})
    setName(undefined)
  }
  return <>
    <div className="row wrap"><h4 translate="no">{name}</h4><small>{maps.practice?'Testklim '+(i+1):'Vanaf '+dur(c.start,true)}</small></div>
    <small>{found?[found.road===name?null:found.road,found.place,found.verified?'Ook op de kaart':types[found.source]].filter(Boolean).join(' · '):
      demo?'Fictief spoor':area?'Naam onbekend':'Geen lokale match'}</small>
    <details className="pMore" open={maps.practice&&i===0||undefined}>
      <summary>Traject en klimnaam</summary>
      <Sketch c={c} area={area}/>
      {found?.mappedRoad&&<p>Voornaamste straat volgens OpenStreetMap · {found.mappedRoad}</p>}
      {found?.metres!=null&&<p>De plaats of top ligt op ongeveer {found.metres} m van het eindpunt. De klimnaam is onzeker.</p>}
      {found&&['road','pair'].includes(found.source)&&<p>Dit zijn de weggegevens. De wielernaam is onbekend.</p>}
      {a&&(manual===undefined?<div className="row wrap"><button className="link" onClick={()=>setName(found?.name??'')}>{found?'Naam wijzigen':'Naam geven'}</button>
        {found?.source==='own'&&<button className="link" onClick={()=>change()}>Eigen naam wissen</button>}</div>:
        <form className="stack" onSubmit={e=>{e.preventDefault();if(manual.trim())change(manual.trim())}}>
          <label className="control">Naam van de helling<input value={manual} maxLength={85} onChange={e=>setName(e.target.value)} required/></label>
          <small>{demo?'Alleen voor dit demotraject.':'Puls herkent de naam bij een volgende passage op hetzelfde traject in dezelfde richting. Bij online opslag gaat de naam mee met de rit.'}</small>
          <div className="row"><button className="btn" disabled={!manual.trim()}>Bewaar in Puls</button><button type="button" className="link" onClick={()=>setName(undefined)}>Annuleer</button></div>
        </form>)}
    </details>
  </>
}
export function ClimbTest(){
  const climbs=useMemo(()=>examples() as Climb[],[])
  const maps=useClimbMap(climbs,false,true)
  return <>
    <h2 className="inline" id="modalHeading"><Mountain size={22}/>Vlaamse klassiekers</h2>
    <section className="lab cyclingClimbs">
      <p>Vijf openbare wegen met fictieve sportmetingen. Puls vergelijkt het traject en de rijrichting met vijf opgeslagen referenties. De kaart vult straatnamen aan. Bij andere hellingen kan de wielernaam ontbreken.</p>
      <MapOptions maps={maps} demo={false}/>
      {climbs.map((c,i)=><article className="climbCard" key={i}>
        <ClimbName climb={c} i={i} maps={maps}/>
        <div className="climbHeadline"><b>{number(c.distance/1000,2)} km</b><span>{number(c.grade,1)}%</span><span>+{number(c.gain)} m</span></div>
        <ClimbChart climb={c}/>
        <small>{dur(c.seconds,true)} · {number(c.power)} W · {number(c.hr)} bpm · {number(c.rpm)} rpm</small>
      </article>)}
      <MapCredit/>
    </section>
  </>
}
