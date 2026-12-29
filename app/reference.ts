import {daysFor,range,shift,type Activity,type Data,type Day,type Key} from './core'

// Statistical display settings, not physiological limits. Floors prevent a
// constant or coarsely rounded series from turning noise into extreme scores.
const floor:Partial<Record<Key,number>>={hrv:.06,rest:1.2,breath:.35,temp:.2,sleep:20,score:4,ox:1,stress:3,charged:4}
export function median(values:number[]){
  const a=values.slice().sort((x,y)=>x-y),n=a.length
  return (a[(n-1)>>1]+a[n>>1])/2
}
export function measurement(d:Day|undefined,k:Key){
  const v=d?.[k]
  if(v==null||!Number.isFinite(v))return
  if(k==='temp')return !d?.tempManual&&Math.abs(v)<=10?v:undefined
  if(k==='stress'||k==='charged'||k==='steps')return v>=0?v:undefined
  return v>0?v:undefined
}
export function band(history:(Day|undefined)[],key:Key){
  const x=history.flatMap(d=>{
    const v=measurement(d,key)
    return v==null?[]:[key==='hrv'?Math.log(v):v]
  })
  if(x.length<14)return {n:x.length}
  const mid=median(x),mad=median(x.map(v=>Math.abs(v-mid)))
  const scale=Math.max(floor[key]??.001,1.4826*mad)
  const raw=(v:number)=>key==='hrv'?Math.exp(v):v
  const toZ=(v:number)=>((key==='hrv'?Math.log(v):v)-mid)/scale
  return {n:x.length,ref:{median:Math.round(raw(mid)*1e9)/1e9,lo:raw(mid-1.5*scale),hi:raw(mid+1.5*scale),toZ}}
}
export const weights={sleep:.25,hrv:.35,rest:.25,breath:.10,temp:.05} as const
export type Input=keyof typeof weights
export function signalsFor(data:Data,day:Day){
  const history=daysFor(data,shift(day.date,-1),28)
  return (Object.keys(weights) as Input[]).flatMap(key=>{
    const value=measurement(day,key)
    const {ref,n}=band(history,key)
    if(!ref||value==null)return []
    const z=ref.toZ(value)
    const adverse=key==='sleep'||key==='hrv'?-z:z
    // Do not reward unusually high HRV or very low breathing / temperature.
    const delta=adverse<0&&key!=='sleep'&&key!=='rest'?0:Math.min(1.5,Math.max(-3,-adverse))
    const score=Math.min(100,Math.max(0,Math.round(75+22*delta)))
    return [{key,weight:weights[key],value,z,adverse,score,n,...ref}]
  })
}
export function rollingHRV(data:Data,end:string,n:number){
  const days=daysFor(data,end,n+6)
  return days.slice(6).map((d,i)=>{
    const a=days.slice(i,i+7).flatMap(x=>measurement(x,'hrv')?[x.hrv!]:[])
    return {date:d.date,n:a.length,value:a.length===7?a.reduce((s,v)=>s+v,0)/7:undefined}
  })
}
export function isHeavy(data:Data,a:Activity){
  if(a.sec>=7200)return true
  if(!(a.load!=null&&a.load>0))return false
  const start=shift(a.date,-56)
  const prev=data.acts.filter(b=>b.date>=start&&b.date<a.date&&b.sport===a.sport&&b.load!=null&&b.load>0).map(b=>b.load!).sort((x,y)=>x-y)
  const j=(prev.length-1)*.75,i=Math.floor(j)
  return prev.length>=5&&a.load>=prev[i]+(prev[Math.ceil(j)]-prev[i])*(j-i)
}
export function weekLoad(data:Data,end:string){
  const dates=range(end,7),sessions=data.acts.filter(a=>a.date>=dates[0]&&a.date<=end)
  const amounts=sessions.flatMap(a=>a.load!=null&&a.load>=0&&Number.isFinite(a.load)?[a.load]:[])
  const efforts=sessions.flatMap(a=>a.rpe!=null&&a.rpe>=0&&a.rpe<=10&&a.sec>0?[a.rpe*a.sec/60]:[])
  return {end,sessions,missing:sessions.length-amounts.length,efforts:efforts.length,
    rpe:efforts.length?Math.round(efforts.reduce((s,v)=>s+v,0)):undefined,
    total:amounts.length?amounts.reduce((s,v)=>s+v,0):undefined}
}
export function loadContext(data:Data,date:string){
  const end=shift(date,-1),week=weekLoad(data,end)
  const prior=[1,2,3,4].map(n=>weekLoad(data,shift(end,-7*n)))
  const full=prior.flatMap(w=>!w.missing&&w.total!=null?[w.total]:[])
  const reference=!week.missing&&week.total!=null&&full.length>=3?median(full):undefined
  const change=reference&&reference>0&&week.total!=null?(week.total/reference-1)*100:undefined
  const heavy=week.sessions.some(a=>a.date===end&&isHeavy(data,a))
  return {week,reference,change,heavy,known:full.length}
}
