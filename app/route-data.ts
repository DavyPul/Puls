import type {Sample} from './core'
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

export function metres(a:Fix,b:Fix){
  const k=Math.PI/180
  const h=Math.sin((a.y-b.y)*k/2)**2+Math.cos(a.y*k)*Math.cos(b.y*k)*Math.sin((a.x-b.x)*k/2)**2
  return 12742000*Math.asin(Math.min(1,Math.sqrt(h)))
}
