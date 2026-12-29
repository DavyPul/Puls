import type {Sample} from './core'
import {gps,metres} from './route-data'

/** Enrich only the explicitly synthetic demo rides, never imported data. */
export function demoCycling(points:Sample[]){
  if(points.length<2||!points.every(gps))return points
  const dense:Sample[]=[]
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i]
    for(let j=0;j<10;j++){
      const f=j/10,lerp=(x?:number,y?:number)=>x==null||y==null?undefined:x+(y-x)*f
      dense.push({sec:lerp(a.sec,b.sec)!,x:lerp(a.x,b.x),y:lerp(a.y,b.y),hr:lerp(a.hr,b.hr),speed:lerp(a.speed,b.speed),
        power:lerp(a.power,b.power),rpm:lerp(a.rpm,b.rpm)})
    }
  }
  dense.push({...points.at(-1)!})
  let distance=0
  // Synthetic terrain (metres), not real-world route or athlete data.
  const hills=[[4200,900,58],[13900,1200,67],[24100,750,44],[33900,1300,81],[45100,1050,63],[56000,850,51],[63900,1100,65]]
  const terrain=dense.map((p,i)=>{
    const step=i>0&&gps(p)&&gps(dense[i-1])?metres(dense[i-1] as Sample&{x:number;y:number},p):0
    distance+=step
    let alt=62
    for(const [start,length,gain] of hills){
      const offset=distance-start
      if(offset>=0&&offset<=length){
        const f=offset/length
        alt+=gain*(f+.075*Math.sin(f*2*Math.PI))
      }else if(offset>length&&offset<length*2.35)alt+=gain*(1-(offset-length)/(length*1.35))
    }
    return {...p,alt:alt+Math.sin(distance/120)*.4,step}
  })
  // Preserve the advertised duration; make the synthetic speed consistent
  // with the synthetic distance and terrain instead of the coarse sample clock.
  const seconds=[0],speeds=[30]
  for(let i=1;i<terrain.length;i++){
    const p=terrain[i],grade=(p.alt-terrain[i-1].alt)/Math.max(1,p.step)
    const v=grade>.025?Math.max(14,24-grade*90):grade<-.025?42:31
    speeds.push(v);seconds.push(seconds[i-1]+Math.max(.05,3.6*p.step/v))
  }
  const ratio=points.at(-1)!.sec/seconds.at(-1)!
  return terrain.map(({alt},i)=>{
    const sec=seconds[i]*ratio,steady=sec>=600&&sec<=1800
    return {...dense[i],alt,sec,speed:speeds[i]/ratio,...(steady?{power:195+Math.sin(sec/60)*5,hr:136+(sec-600)/220}: {})}
  })
}
