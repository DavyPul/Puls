import {sum} from './core'
export const timeString=sec=>{
  if(!Number.isFinite(sec))return '–'
  const n=Math.round(sec)
  return (n>=3600?Math.floor(n/3600)+':':'')+String(Math.floor(n/60)%60).padStart(n>=3600?2:1,'0')+':'+String(n%60).padStart(2,'0')
}
// v25 stores speed in km/h and does not preserve cumulative FIT distance.
// Integrate time-weighted speed only for continuous runs, check against the
// total, then interpolate distance crossings. All splits remain estimates.
export function runReport(a){
  const p=a.points
  if(!p||p.length<3||!(a.km>0&&a.km<=300&&a.sec>0))return
  const total=a.km, segs=[]
  let distance=0
  if(p[0].sec>5||Math.abs(p.at(-1).sec-a.sec)>Math.max(10,a.sec*.01))return
  for(let i=1;i<p.length;i++){
    const l=p[i-1],r=p[i],dt=r.sec-l.sec
    if(dt<=0||dt>45||l.gap||r.gap||l.pauseUntil>l.sec||![l.speed,r.speed].every(x=>x>0&&x<40))return
    const km=dt*(l.speed+r.speed)/7200
    segs.push({from:distance,to:distance+km,dt,t:l.sec,hr:[l.hr,r.hr].every(x=>x>=30&&x<=250)?(l.hr+r.hr)/2:undefined,speed:(l.speed+r.speed)/2})
    distance+=km
  }
  if(Math.abs(distance/total-1)>.05)return
  const scale=total/distance
  for(const s of segs){s.from*=scale;s.to*=scale}
  const elapsed=x=>{
    let l=0,h=segs.length-1
    while(l<h){const mid=(l+h)>>1;if(segs[mid].to<x)l=mid+1;else h=mid}
    const s=segs[l]
    return s.t+s.dt*(x-s.from)/(s.to-s.from)
  }
  function section(start,end){
    const sec=elapsed(end)-elapsed(start)
    let beats=0,covered=0
    for(const s of segs){
      const span=Math.min(end,s.to)-Math.max(start,s.from)
      if(span<=0||s.hr==null)continue
      const t=span*s.dt/(s.to-s.from)
      covered+=t; beats+=t*s.hr
    }
    const hr=covered>=sec*.9?beats/covered:undefined
    return {km:end-start,sec,pace:sec/(end-start),hr}
  }
  const splits=Array.from({length:Math.ceil(total-1e-7)},(_,i)=>section(i,Math.min(i+1,total)))
  const best={}
  for(const km of [1,5,10])if(km<=total){
    let min=Infinity
    for(const s of segs)for(const start of [s.from,s.to-km])if(start>=0&&start+km<=total)
      min=Math.min(min,elapsed(start+km)-elapsed(start))
    if(Number.isFinite(min))best[km]=min
  }
  const one=section(0,total/2),two=section(total/2,total)
  const v=distance*3600/(p.at(-1).sec-p[0].sec)
  const cv=Math.sqrt(sum(segs.map(s=>s.dt*(s.speed-v)**2))/(p.at(-1).sec-p[0].sec))/v
  const drift=a.sec>=1200&&cv<=.10&&one.hr&&two.hr?100*(two.hr*two.pace/(one.hr*one.pace)-1):undefined
  return {splits,best,drift}
}
