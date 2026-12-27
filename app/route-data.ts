import type {Sample} from './core'
export const routeColors=['#60a5ff','#13c9cd','#4dd77b','#ffac38','#ff5269','#94a3b8']
export type Fix=Sample & {x:number;y:number}
export function gps(p:Sample):p is Fix{
  return p.x!=null&&p.y!=null&&Math.abs(p.x)<=180&&Math.abs(p.y)<=90&&!!(p.x||p.y)
}
export function effort(points:Sample[],limits?:number[]){
  const rates=points.flatMap(p=>p.hr && p.hr<260?[p.hr]:[])
  const min=rates.length?Math.min(...rates):0,max=rates.length?Math.max(...rates):0
  const exact=limits?.length===4&&limits.every((x,i)=>x>0&&(!i||x>limits[i-1]))
  const bounds=exact?limits:Array.from({length:4},(_,i)=>Math.floor(min+(i+1)*(max-min)/5))
  function zone(hr?:number){
    if(!hr||hr>=260)return 5
    if(!exact && max===min)return 2
    const index=bounds.findIndex(b=>hr<=b)
    return index<0?4:index
  }
  return {zone,min,max,exact,bounds}
}
export function route(points:Sample[],limits?:number[]){
  const scale=effort(points,limits)
  // The receiver can wander a few metres even when the recorded speed is zero.
  // Keep the first stationary fix until motion resumes, leaving signal gaps intact.
  let anchor:Fix|undefined
  points=points.map(p=>{
    if(p.gap||p.speed!==0||!gps(p)){anchor=undefined;return p}
    if(!anchor||metres(anchor,p)>35){anchor=p;return p}
    return {...p,x:anchor.x,y:anchor.y}
  })
  const fixes=points.filter(gps)
  if(fixes.length<2)return
  const runs:{z:number;pts:Fix[]}[]=[]
  let prev:Fix|undefined
  let broken=false
  const intervals=fixes.slice(1).map((p,i)=>p.sec-fixes[i].sec).filter(v=>v>0).sort((a,b)=>a-b)
  const typical=intervals.length>1?intervals[Math.floor((intervals.length-1)/2)]:0
  for(const p of points){
    if(p.gap)broken=true
    if(!gps(p))continue
    if(prev&&!broken&&p.sec-Math.max(prev.sec,prev.pauseUntil??0)<=Math.max(90,typical*4)&&p.sec>=prev.sec){
      const z=scale.zone(p.hr&&prev.hr?(p.hr+prev.hr)/2:undefined)
      const last=runs.at(-1)
      if(last?.z===z&&last.pts.at(-1)===prev)last.pts.push(p)
      else runs.push({z,pts:[prev,p]})
    }
    prev=p;broken=false
  }
  if(!runs.length)return
  const xs=fixes.map(p=>p.x),ys=fixes.map(p=>p.y)
  const west=Math.min(...xs),north=Math.max(...ys),east=Math.max(...xs),south=Math.min(...ys)
  const c=Math.cos((north+south)*Math.PI/360)
  const w=(east-west)*c,h=north-south
  if(w+h===0)return
  const zoom=Math.min(368/(w||1e-8),184/(h||1e-8))
  const project=(p:Fix)=>[200+(p.x-(west+east)/2)*c*zoom,110-(p.y-(north+south)/2)*zoom]
  return {runs,fixes,project,scale}
}
export type RouteModel=NonNullable<ReturnType<typeof route>>
export type LatLon=[number,number]

// Convert from GPS longitude/latitude to the latitude/longitude tuples used by Leaflet.
// Put each fix on the same side of the date line as the preceding one.
export function streetGeometry(model:RouteModel) {
  const positions=new Map<Fix,LatLon>()
  const locations:LatLon[]=[]
  for(const p of model.fixes){
    const previous=locations.at(-1)?.[1]??p.x
    const lng=p.x+360*Math.round((previous-p.x)/360)
    const coord:LatLon=[p.y,lng]
    positions.set(p,coord)
    locations.push(coord)
  }
  // One multipolyline per zone avoids thousands of layers on long rides.
  // Each subpath is a contiguous run, so no line crosses a break in GPS.
  const paths=routeColors.map(()=>[] as LatLon[][])
  for(const {z,pts} of model.runs)paths[z].push(pts.map(p=>positions.get(p)!))
  return {locations,paths}
}

export function nearestFix(locations:LatLon[],lat:number,lng:number) {
  let best=-1,smallest=Infinity
  const factor=Math.cos(lat*Math.PI/180)
  for(let i=0;i<locations.length;i++){
    const [y,x]=locations[i]
    const score=(lat-y)**2+((lng-x)*factor)**2
    if(score<smallest){smallest=score;best=i}
  }
  return best
}

export function metres(a:Fix,b:Fix){
  const k=Math.PI/180
  const h=Math.sin((a.y-b.y)*k/2)**2+Math.cos(a.y*k)*Math.cos(b.y*k)*Math.sin((a.x-b.x)*k/2)**2
  return 12742000*Math.asin(Math.min(1,Math.sqrt(h)))
}

// A stable time axis independent of the sampling rate and of the width of the clock.
// A track shared without times only has point order, so its scale is a percentage.
export function routeReplay(model:RouteModel,timed:boolean) {
  const {fixes,runs}=model
  const last=fixes.length-1,firstSec=fixes[0].sec
  const span=fixes[last].sec-firstSec
  const clock=timed && span>0 && fixes.every((p,i)=>Number.isFinite(p.sec)&&(!i||p.sec>=fixes[i-1].sec))
  const steps=fixes.map((p,i)=>clock?(p.sec-firstSec)/span:i/last)
  const connected=new Set<Fix>()
  for(const path of runs)for(let i=1;i<path.pts.length;i++)connected.add(path.pts[i])
  const stationary=(a:Fix,b:Fix)=>clock&&a.speed===0&&b.speed===0&&metres(a,b)<35
  const distance=[0]
  for(let i=1;i<=last;i++)distance.push(distance[i-1]+(connected.has(fixes[i])&&!stationary(fixes[i-1],fixes[i])?metres(fixes[i-1],fixes[i]):0))
  function position(progress:number){
    const t=Math.max(0,Math.min(1,progress))
    let i=0,hi=last
    while(i<hi){
      const mid=Math.ceil((i+hi)/2)
      if(steps[mid]<=t)i=mid
      else hi=mid-1
    }
    if(t===0)i=0
    const next=i<last?i+1:i
    const moving=next>i&&steps[next]>steps[i]&&t>steps[i]
    const a=fixes[i],b=fixes[next]
    const resume=clock?Math.min(b.sec,Math.max(a.sec,a.pauseUntil??0)):0
    const absolute=firstSec+t*span
    const frozen=clock&&absolute<resume
    const gap=moving&&!frozen&&!connected.has(b)
    const stopped=clock&&!gap&&(frozen||stationary(a,b)||a.speed===0&&t===steps[i])
    const fraction=moving&&!gap&&!stopped?(resume>a.sec&&b.sec>resume?(absolute-resume)/(b.sec-resume):(t-steps[i])/(steps[next]-steps[i])):0
    const km=(distance[i]+fraction*(distance[next]-distance[i]))/1000
    const seconds=clock?Math.floor(firstSec+t*span+1e-7):undefined
    const point=gap?undefined:fixes[fraction<.5?i:next]
    const measured=!gap&&fraction>0&&a.speed!=null&&b.speed!=null?a.speed+(b.speed-a.speed)*fraction:point?.speed
    const inferred=clock&&!gap&&connected.has(b)&&b.sec>resume?3.6*(distance[next]-distance[i])/(b.sec-resume):undefined
    const speed=stopped?0:measured??inferred
    return {i,fraction,gap,km,seconds,point,speed,estimated:measured==null&&!stopped,stopped}
  }
  return {steps,position,clock,span}
}
