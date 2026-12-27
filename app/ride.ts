import {type Activity,type Sample,shift} from './core'
import {gps,metres,type Fix,route} from './route-data'

function subset(points:Fix[],n:number){
  return points.length<=n?points:Array.from({length:n},(_,i)=>points[Math.round((points.length-1)*i/(n-1))])
}
function trace(pts:Sample[]){
  const points=pts.filter(gps)
  if(points.length<6)return
  return subset(points,320)
}
function hitRatio(a:Fix[],b:Fix[]){
  const small=subset(a,24)
  // Compare to line segments rather than trackpoints at unrelated sampling rates.
  let count=0
  for(const p of small){
    const lon=111200*Math.cos(p.y*Math.PI/180)
    for(let i=1;i<b.length;i++){
      const u=b[i-1],v=b[i]
      const x=(u.x-p.x)*lon,y=(u.y-p.y)*111200
      const dx=(v.x-u.x)*lon,dy=(v.y-u.y)*111200
      const t=Math.max(0,Math.min(1,-(x*dx+y*dy)/(dx*dx+dy*dy||1)))
      if((x+dx*t)**2+(y+dy*t)**2<100**2){count++;break}
    }
  }
  return count/small.length
}
export function resemblance(a:Activity,b:Activity,known?:Fix[]){
  const delta=a.km&&b.km?Math.abs(b.km/a.km-1):undefined
  const byTime=a.sec&&b.sec?Math.abs(a.sec/b.sec-1):1
  const score=1/(1+(delta??byTime))+(a.date!==b.date?1:0)
  if(delta!=null&&delta>.15)return {score}
  const x=known??trace(a.points??[]),y=trace(b.points??[])
  if(!x||!y)return {score}
  const overlap=Math.min(hitRatio(x,y),hitRatio(y,x))
  const same=overlap>=.8&&(delta==null||delta<=.1)
  return {score:score+(same?3:0)+overlap,overlap,same}
}
export function rank(a:Activity,choices:Activity[]){
  const known=trace(a.points??[])
  return choices.map(b=>({b,...resemblance(a,b,known)})).sort((x,y)=>y.score-x.score).map(row=>row.b)
}

export type Atmos={wind?:number;direction?:number;temp?:number;sun?:number;rain?:number}
export function windOnRoute(a:Activity,at:(sec:number)=>Atmos|undefined){
  const paths=route(a.points??[])?.runs
  let head=0,tail=0,side=0,total=0,effect=0
  if(!paths)return
  for(const run of paths)for(let i=1;i<run.pts.length;i++){
    const p=run.pts[i-1],q=run.pts[i]
    const len=metres(p,q)
    if(len<3||p.speed===0&&q.speed===0)continue
    const w=at((p.sec+q.sec)/2)
    if(w?.direction==null||w.wind==null)continue
    const course=Math.atan2((q.x-p.x)*Math.cos(p.y*Math.PI/180),q.y-p.y)
    const component=w.wind*Math.cos(course-w.direction*Math.PI/180)
    if(component>=3)head+=len
    else if(component<=-3)tail+=len
    else side+=len
    total+=len
    effect+=component*len
  }
  if(!total)return
  return {head:100*head/total,tail:100*tail/total,side:100*side/total,effect:effect/total}
}
type Hourly=Record<string,(number|null)[]>
export function weatherFor(a:Activity,start:number,h:Hourly){
  const span=Math.max(a.sec,a.points?.at(-1)?.sec??0)
  const end=start+span
  const sample=(sec:number)=>{
    const i=h.time.indexOf(Math.floor((start+sec)/3600)*3600)
    if(i<0)return
    return {temp:h.temperature_2m[i]??undefined,wind:h.wind_speed_10m[i]??undefined,direction:h.wind_direction_10m[i]??undefined,
      rain:h.rain[i+1]??undefined,sun:h.sunshine_duration[i+1]??undefined}
  }
  const weights=h.time.flatMap((t,i)=>{
    if(!t||t>=end||t+3600<=start)return []
    const dt=Math.min(t+3600,end)-Math.max(t,start)
    return [{dt,m:sample(Math.max(0,t-start))}]
  })
  const integral=(k:keyof Atmos,divisor:number)=>{
    if(!weights.length||weights.some(x=>x.m?.[k]==null))return
    return weights.reduce((s,x)=>s+x.m![k]!*x.dt,0)/divisor
  }
  const temp=integral('temp',span),wind=integral('wind',span)
  if(temp==null&&wind==null)throw Error('missing')
  return {temp,wind,sun:integral('sun',216000),rain:integral('rain',3600),flow:windOnRoute(a,sample)}
}
const cache=new Map<string,Promise<Hourly>>()
export async function fetchWeather(a:Activity){
  const points=a.points?.filter(gps)
  if(!points?.length)throw Error('missing')
  const mid=points[Math.floor(points.length/2)]
  // Request one rounded area and whole days, never a trace, id, actual start time or measurements.
  const start=Math.floor((a.startMs??Date.parse(a.date+'T'+a.clock))/1000)
  const day=new Date(start*1000).toISOString().slice(0,10)
  const end=shift(day,Math.min(7,Math.ceil(Math.max(a.sec,a.points?.at(-1)?.sec??0)/86400)))
  const recent=Date.now()/1000-start<86400*9
  const service=recent?'https://api.open-meteo.com/v1/forecast':'https://archive-api.open-meteo.com/v1/archive'
  const params=new URLSearchParams({latitude:mid.y.toFixed(1),longitude:mid.x.toFixed(1),start_date:day,end_date:end,
    hourly:'temperature_2m,wind_speed_10m,wind_direction_10m,rain,sunshine_duration',timeformat:'unixtime',timezone:'GMT'})
  const url=service+'?'+params
  if(!cache.has(url)){
    if(cache.size>=64)cache.delete(cache.keys().next().value!)
    cache.set(url,fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(14000)})
      .then(async r=>{if(!r.ok)throw Error('weather');return (await r.json() as {hourly:Hourly}).hourly}))
  }
  try{return weatherFor(a,start,await cache.get(url)!)}
  catch(e){cache.delete(url);throw e}
}
