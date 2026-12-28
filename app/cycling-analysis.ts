import {speed,type Activity,type Sample} from './core'
import {gps,metres,type Fix} from './route-data'
import {resemblance,windOnRoute} from './ride'

/** Inferred climbs, not official segments. Work only with recorded positions and
 * altitude; no map service, synthetic elevation or extra Garmin request. */
export const climbRules={step:25,minDistance:250,minGain:15,minGrade:3,flatTolerance:125,descentTolerance:8}
const maxGap=120
const finite=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n)
const altitude=(p:Sample):p is Fix&{alt:number}=>gps(p)&&finite(p.alt)&&p.alt>=-500&&p.alt<=9000&&finite(p.sec)
type HeightFix=Fix&{alt:number;distance:number}
export type ProfilePoint={distance:number;alt:number;sec:number;x:number;y:number}
type Field='power'|'hr'|'rpm'
const valid=(f:Field,x:unknown):x is number=>finite(x)&&(f==='hr'?x>=30&&x<=250:f==='power'?x>=0&&x<=2500:x>=0&&x<=250)
type Edge={from:number;to:number;a:Sample;b:Sample;moving:boolean;known:boolean}
function edges(points:Sample[]):Edge[]{
  const out:Edge[]=[]
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i]
    if(!finite(a.sec)||!finite(b.sec)||b.sec<=a.sec)continue
    const from=Math.min(b.sec,Math.max(a.sec,a.pauseUntil??a.sec))
    if(b.sec<=from)continue
    out.push({from,to:b.sec,a,b,moving:!(a.speed===0&&b.speed===0),
      known:!b.gap&&!a.gap&&b.sec-a.sec<=maxGap&&from===a.sec})
  }
  return out
}
function mean(es:Edge[],field:Field,start:number,end:number,minCoverage=.7){
  let total=0,time=0,integral=0
  for(const e of es){
    const from=Math.max(start,e.from),to=Math.min(end,e.to),dt=to-from
    if(dt<=0||!e.moving)continue
    total+=dt
    if(!e.known||!valid(field,e.a[field])||!valid(field,e.b[field]))continue
    const y=e.a[field]!,z=e.b[field]!,span=e.to-e.from
    const v=y+(z-y)*((from+to)/2-e.from)/span
    time+=dt;integral+=v*dt
  }
  return time>=Math.max(3,minCoverage*total)?integral/time:undefined
}

function heightRuns(points:Sample[]){
  const runs:HeightFix[][]=[]
  let run:HeightFix[]=[],prev:HeightFix|undefined
  function finish(){if(run.length>=2)runs.push(run);run=[];prev=undefined}
  for(const p of points){
    if(!altitude(p)){finish();continue}
    if(p.gap)finish()
    if(prev){
      const dt=p.sec-prev.sec,active=p.sec-Math.max(prev.sec,prev.pauseUntil??prev.sec),d=metres(prev,p)
      // No interpolating over lost signal, teleportation or unrealistic slopes.
      if(dt<=0||active>maxGap||d>650||d>Math.max(15,active*25)||d>15&&Math.abs(p.alt-prev.alt)>Math.max(25,d*.5)){
        finish()
      }else if(d<2||p.speed===0&&prev.speed===0&&d<35){
        // Keep the arrival time at a stationary point. The next valid point
        // still carries the actual elapsed time, including any stop.
        continue
      }else{
        prev={...p,distance:prev.distance+d}
        run.push(prev);continue
      }
    }
    prev={...p,distance:0};run.push(prev)
  }
  finish()
  return runs
}
function profile(run:HeightFix[]):ProfilePoint[]{
  const total=run.at(-1)!.distance
  if(total<climbRules.minDistance)return []
  const xs:number[]=[]
  for(let d=0;d<total;d+=climbRules.step)xs.push(d)
  if(total-xs.at(-1)!<1)xs.pop()
  xs.push(total)
  let i=1
  const raw=xs.map(distance=>{
    while(i<run.length-1&&run[i].distance<distance)i++
    const a=run[i-1],b=run[i],f=(distance-a.distance)/(b.distance-a.distance)
    return {distance,alt:a.alt+(b.alt-a.alt)*f,sec:f===0?a.sec:Math.min(b.sec,Math.max(a.sec,a.pauseUntil??a.sec))+(b.sec-Math.min(b.sec,Math.max(a.sec,a.pauseUntil??a.sec)))*f,
      x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f}
  })
  // Median over a 100 m neighbourhood reduces short spikes without assuming
  // a fixed recording rate. Endpoints keep symmetric neighbourhoods.
  return raw.map((p,j)=>{
    const span=Math.min(2,j,raw.length-1-j)
    const heights=raw.slice(j-span,j+span+1).map(z=>z.alt).sort((a,b)=>a-b)
    return {...p,alt:heights[span]}
  })
}
export type Climb={
  start:number;end:number;seconds:number;distance:number;gain:number;grade:number;maxGrade?:number;
  power?:number;hr?:number;rpm?:number;speed:number;profile:ProfilePoint[]
}
export type ClimbAnalysis={climbs:Climb[];status:'missing'|'short'|'available';coveredMeters:number}
const climbCache=new WeakMap<Sample[],ClimbAnalysis>()
export function detectClimbs(points:Sample[]):ClimbAnalysis{
  const cached=climbCache.get(points);if(cached)return cached
  const runs=heightRuns(points),es=edges(points),climbs:Climb[]=[]
  const coveredMeters=runs.reduce((sum,r)=>sum+r.at(-1)!.distance,0)
  for(const run of runs){
    const samples=profile(run)
    let start=-1,peak=-1
    function accept(){
      if(start<0||peak<=start)return
      const first=samples[start],last=samples[peak],distance=last.distance-first.distance,gain=last.alt-first.alt
      const grade=100*gain/distance,seconds=last.sec-first.sec
      if(distance<climbRules.minDistance||gain<climbRules.minGain||grade<climbRules.minGrade||seconds<=0)return
      const segment=samples.slice(start,peak+1).map(p=>({...p,distance:p.distance-first.distance}))
      const grades=segment.slice(4).map((p,j)=>100*(p.alt-segment[j].alt)/(p.distance-segment[j].distance))
      const maxGrade=grades.length?Math.max(...grades):undefined
      climbs.push({start:first.sec,end:last.sec,seconds,distance,gain,grade,maxGrade,speed:3.6*distance/seconds,
        power:mean(es,'power',first.sec,last.sec),hr:mean(es,'hr',first.sec,last.sec),rpm:mean(es,'rpm',first.sec,last.sec),profile:segment})
    }
    for(let i=1;i<samples.length;i++){
      const p=samples[i],before=samples[i-1]
      if(start>=0&& (samples[peak].alt-p.alt>climbRules.descentTolerance||p.distance-samples[peak].distance>climbRules.flatTolerance)){
        accept();start=peak=-1
      }
      if(start<0&&(p.alt-before.alt)/(p.distance-before.distance)>=.015){start=i-1;peak=i}
      if(start>=0&&p.alt>samples[peak].alt+.1)peak=i
    }
    accept()
  }
  const analysis:ClimbAnalysis={climbs,coveredMeters,status:!runs.length?'missing':!runs.some(r=>r.at(-1)!.distance>=climbRules.minDistance)?'short':'available'}
  climbCache.set(points,analysis)
  return analysis
}

const stamp=(a:Activity)=>a.startMs??Date.parse(a.date+'T'+(a.clock||'00:00'))
export const historyLimit=30
export function priorRides(a:Activity,activities:Activity[]){
  return activities.filter(b=>b.id!==a.id&&b.sport==='Fietsen'&&stamp(b)<stamp(a))
    .sort((x,y)=>stamp(y)-stamp(x)).slice(0,historyLimit)
}
function position(p:ProfilePoint){return {x:p.x,y:p.y,sec:p.sec}}
function closestPoint(c:Climb,f:number){
  const at=c.distance*f
  return c.profile.reduce((best,p)=>Math.abs(p.distance-at)<Math.abs(best.distance-at)?p:best)
}
export function sameClimb(a:Climb,b:Climb){
  if(Math.abs(b.distance/a.distance-1)>.15||Math.abs(b.gain-a.gain)>Math.max(15,a.gain*.3))return false
  const tolerance=Math.min(65,Math.max(30,a.distance*.07))
  // Match direction AND the shape of the ascent, not only its summit.
  return [0,.25,.5,.75,1].every(f=>metres(position(closestPoint(a,f)),position(closestPoint(b,f)))<=tolerance)
}
export type ClimbMatch={activity:Activity;climb:Climb}
export function compareClimb(climb:Climb,previous:Activity[]){
  const matches:ClimbMatch[]=[]
  for(const activity of previous){
    const candidates=activity.points?detectClimbs(activity.points).climbs.filter(b=>sameClimb(climb,b)):[]
    for(const c of candidates.reverse())matches.push({activity,climb:c})
  }
  return {previous:matches[0],best:matches.reduce<ClimbMatch|undefined>((best,x)=>!best||x.climb.seconds<best.climb.seconds?x:best,undefined),count:matches.length}
}

type ValueEdge={start:number;end:number;power:number;p0:number;p1:number;hr?:number;h0?:number;h1?:number}
function powerRuns(points:Sample[],heart=false):ValueEdge[][]{
  const runs:ValueEdge[][]=[]
  let current:ValueEdge[]=[]
  for(const e of edges(points)){
    const {a,b}=e
    if(!e.known||e.to-e.from>45||!e.moving||!valid('power',a.power)||!valid('power',b.power)||heart&&(!valid('hr',a.hr)||!valid('hr',b.hr))){
      if(current.length)runs.push(current);current=[];continue
    }
    if(current.length&&current.at(-1)!.end!==e.from){runs.push(current);current=[]}
    current.push({start:e.from,end:e.to,power:(a.power+b.power)/2,p0:a.power,p1:b.power,hr:valid('hr',a.hr)&&valid('hr',b.hr)?(a.hr+b.hr)/2:undefined,h0:a.hr,h1:b.hr})
  }
  if(current.length)runs.push(current)
  return runs
}
function integral(run:ValueEdge[]){
  const prefix=[0]
  for(const e of run)prefix.push(prefix.at(-1)!+(e.end-e.start)*e.power)
  return (t:number)=>{
    if(t<=run[0].start)return 0
    if(t>=run.at(-1)!.end)return prefix.at(-1)!
    let l=0,h=run.length-1
    while(l<h){const m=(l+h)>>1;if(run[m].end<t)l=m+1;else h=m}
    return prefix[l]+(t-run[l].start)*run[l].power
  }
}
const powerCache=new WeakMap<Sample[],number|undefined>()
export function best20(points:Sample[]){
  if(powerCache.has(points))return powerCache.get(points)
  let best:number|undefined
  for(const run of powerRuns(points)){
    const begin=run[0].start,last=run.at(-1)!.end
    if(last-begin<1200)continue
    const area=integral(run)
    for(const e of run)for(const t of [e.start,e.end-1200]){
      if(t<begin||t+1200>last)continue
      const value=(area(t+1200)-area(t))/1200
      if(best==null||value>best)best=value
    }
  }
  powerCache.set(points,best);return best
}
function halfStats(run:ValueEdge[],start:number,end:number){
  let n=0,p=0,h=0,pp=0
  for(const e of run){
    const from=Math.max(start,e.start),to=Math.min(end,e.end),dt=to-from
    if(dt<=0)continue
    const f=(from-e.start)/(e.end-e.start),g=(to-e.start)/(e.end-e.start)
    const lo=e.p0+(e.p1-e.p0)*f,hi=e.p0+(e.p1-e.p0)*g
    const hr=e.h0!+(e.h1!-e.h0!)*(f+g)/2
    n+=dt;p+=dt*(lo+hi)/2;h+=dt*hr
    // Exact second moment of a linear interval; averaging endpoints first
    // would hide alternating high/low power.
    pp+=dt*(lo*lo+lo*hi+hi*hi)/3
  }
  if(n<end-start-1||!p)return
  const power=p/n
  return {power,hr:h/n,cv:Math.sqrt(Math.max(0,pp/n-power**2))/power}
}
/** Conservative 20-minute steady effort after warm-up; do not infer fatigue
 * from inconsistent power, missing heart rate, or pauses. */
export function steadyDrift(points:Sample[]){
  for(const run of powerRuns(points,true)){
    const first=Math.max(600,run[0].start),last=run.at(-1)!.end
    for(let start=first;start+1200<=last;start+=600){
      const one=halfStats(run,start,start+600),two=halfStats(run,start+600,start+1200)
      if(!one||!two||one.power<50||two.power<50||one.cv>.2||two.cv>.2||Math.abs(two.power/one.power-1)>.1)continue
      return {start,end:start+1200,first:one,second:two,percent:(two.hr/two.power/(one.hr/one.power)-1)*100}
    }
  }
}
function compatibleRoute(a:Activity,b:Activity){
  if(!a.points||!b.points||!a.km||!b.km)return false
  const x=a.points.filter(gps),y=b.points.filter(gps)
  if(x.length<6||y.length<6)return false
  // Also compare direction: matching the same roads in reverse is not equivalent.
  const byDistance=(points:Fix[])=>{
    const distance=[0]
    for(let i=1;i<points.length;i++)distance.push(distance[i-1]+metres(points[i-1],points[i]))
    return (f:number)=>points[distance.findIndex(d=>d>=distance.at(-1)!*f)]
  }
  const posX=byDistance(x),posY=byDistance(y)
  if([0,.25,.5,.75,1].some(f=>metres(posX(f),posY(f))>(f===0||f===1?150:Math.max(150,Math.min(1000,a.km!*30)))))return false
  return resemblance(a,b).same===true
}
export function rideReport(a:Activity,previous:Activity[]){
  const es=edges(a.points??[]),start=es[0]?.from??0,end=es.at(-1)?.to??0,third=(end-start)/3
  const first=third>=300?mean(es,'power',start,start+third):undefined,last=third>=300?mean(es,'power',end-third,end):undefined
  const pacing=first!=null&&first>=30&&last!=null?{first,last,percent:100*(last/first-1)}:undefined
  const drift=steadyDrift(a.points??[])
  const comparable=previous.find(b=>compatibleRoute(a,b))
  const peak=best20(a.points??[])
  const priorPeaks=previous.flatMap(b=>{const n=b.points?best20(b.points):undefined;return n!=null?[n]:[]})
  const previousBest=priorPeaks.length?Math.max(...priorPeaks):undefined
  const comparison=comparable?{activity:comparable,speed:speed(a),priorSpeed:speed(comparable),hr:a.hr,priorHr:comparable.hr,power:a.power,priorPower:comparable.power}:undefined
  const wind=a.weather?windOnRoute(a,()=>a.weather):undefined
  return {pacing,drift,comparison,peak,previousBest,peakCount:priorPeaks.length,wind}
}
