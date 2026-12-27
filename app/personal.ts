import {avg,dt,range,shift,sum,values,type Data,type Day,type Activity,type Scale} from './core'
import {buildup} from './condition'
import {quantile} from './insights'

const sorted=(a:number[])=>a.sort((x,y)=>x-y)
export function weightAt(data:Data,date:string){
  return data.days.findLast(d=>d.date<=date&&(d.weightKg??0)>0)
}
export function composition(s:Scale){
  const kg=(p?:number)=>p==null?undefined:s.weightKg*p/100
  return {fat:kg(s.fatPercent),lean:s.fatPercent==null?undefined:kg(100-s.fatPercent),
    water:kg(s.bodyWater),muscle:s.muscleKg==null?undefined:s.muscleKg*100/s.weightKg,
    bmi:s.heightCm?s.weightKg/(s.heightCm/100)**2:undefined}
}
type Marker='hrv'|'rest'|'breath'|'temp'|'score'
const bounds:Record<Marker,[number,number,number]>={
  hrv:[-1,4,.15],rest:[1,5,0],breath:[1,1.5,0],temp:[1,.5,0],score:[-1,10,0]
}
const markers=Object.keys(bounds) as Marker[]
export function indexData(data:Data){
  const days=new Map(data.days.map(d=>[d.date,d]))
  const acts=new Map<string,Activity[]>()
  for(const a of data.acts)acts.set(a.date,[...acts.get(a.date)??[],a])
  const prior=(date:string)=>range(shift(date,-1),28).map(x=>days.get(x))
  return {days,acts,prior}
}
type Index=ReturnType<typeof indexData>
// One-sided flags, not clinical cut-offs. Floors avoid an exaggerated response to very stable data.
function baseline(history:(Day|undefined)[],key:Marker){
  const xs=values(history.map(d=>d?.[key])).filter(n=>key==='temp'||n>0)
  if(xs.length<14)return
  const mean=avg(xs)!
  const [direction,min,ratio]=bounds[key]
  const sd=Math.sqrt(sum(xs.map(v=>(v-mean)**2))/(xs.length-1))
  const width=Math.max(min,mean*ratio,sd*1.5)
  return {key,mean,n:xs.length,width,direction}
}
export function signals(idx:Index,date:string){
  const current=idx.days.get(date), prior=idx.prior(date)
  const rows=markers.flatMap(k=>{
    const ref=baseline(prior,k),value=current?.[k]
    if(!ref||value==null||(k!=='temp'&&value<=0))return []
    const diff=value-ref.mean
    const magnitude=(k==='hrv'&&diff>0?diff/2:diff*ref.direction)/ref.width
    return [{...ref,value,diff,magnitude}]
  })
  const hits=rows.filter(v=>v.magnitude>=1).sort((a,b)=>b.magnitude-a.magnitude)
  const level=hits.length>=3||hits.length>=2&&hits[0].magnitude>=2?3:hits.length>=2?2:hits.length?1:rows.length>=2?0:-1
  return {level,rows,hits}
}

const clock=(a:Activity)=>a.startMs??Date.parse(a.date+'T'+(a.clock||'00:00'))
const endTime=(a:Activity)=>clock(a)+Math.max(a.sec,a.points?.at(-1)?.sec??0)*1000
export function recovery(idx:Index,a:Activity,asOf:string){
  const prior=idx.prior(a.date)
  const hr=baseline(prior,'hrv'),rest=baseline(prior,'rest')
  if(!hr||!rest)return {status:'baseline'} as const
  const end=endTime(a)
  let last:{date:string;hrOk:boolean;restOk:boolean}|undefined
  let incomplete=false
  for(let i=0;i<=7;i++){
    const date=shift(a.date,i)
    if(date>asOf)break
    const d=idx.days.get(date)
    const morning=new Date(date+'T00:00')
    const observed=d?.sleepEnd==null?undefined:morning.setMinutes(d.sleepEnd)
    const another=(idx.acts.get(date)??[]).some(b=>b.id!==a.id&&clock(b)>=end&&(observed==null||clock(b)<observed))
    if(another)return {status:'interrupted',last} as const
    if(i===0||observed!=null&&observed<=end)continue
    if(!d?.hrv||!d.rest){incomplete=true;continue}
    last={date,hrOk:Math.abs(d.hrv-hr.mean)<=hr.width,restOk:Math.abs(d.rest-rest.mean)<=rest.width}
    if(last.hrOk&&last.restOk)return {status:'seen',last,incomplete,hours:observed==null?undefined:(observed-end)/3600000} as const
  }
  return {status:asOf>=shift(a.date,7)?'expired':'pending',last} as const
}
export function estimate(data:Data,idx:Index,a:Activity){
  const sample=data.acts.filter(b=>b.sport===a.sport&&b.date<a.date&&b.sec>0&&
    b.sec>=a.sec*.7&&b.sec<=a.sec*1.3&&(!a.load||!b.load||Math.abs(b.load/a.load-1)<.35)).slice(0,40)
  const hours=sorted(values(sample.map(b=>{
    const r=recovery(idx,b,a.date)
    return r.status==='seen'&&!r.incomplete&&r.last.date<a.date?r.hours:undefined
  })))
  return {n:hours.length,median:hours.length>=5?quantile(hours,.5):undefined}
}
function charge(d:Day,idx:Index){
  if(d.sleepStart==null||d.sleepEnd==null)return
  const start=d.sleepStart,end=d.sleepEnd
  const at=(day:Day|undefined,t:number)=>{
    const line=day?.energy
    if(!line?.length)return
    return line[Math.min(line.length-1,Math.floor(t*line.length/1440))]??undefined
  }
  const before=at(start>end?idx.days.get(shift(d.date,-1)):d,start)
  const wake=d.wakeBattery??at(d,end)
  return before!=null&&wake!=null?wake-before:undefined
}
export function patterns(data:Data,idx:Index,end:string){
  const groups=Array.from({length:4},()=>[[] as number[],[] as number[]])
  const put=(group:number,test:boolean,n?:number)=>{if(n!=null&&Number.isFinite(n))groups[group][test?0:1].push(n)}
  const start=shift(end,-364)
  const load=(s:string)=>sum((idx.acts.get(s)??[]).map(a=>a.load))
  const loads=sorted([...idx.acts.keys()].filter(x=>x>=start&&x<=end).map(load).filter(v=>v>0))
  const high=loads.length>=20?quantile(loads,.75):Infinity
  for(const date of range(end,365)){
    const d=idx.days.get(date)
    if(!d)continue
    const prev=shift(date,-1)
    const rides=(idx.acts.get(prev)??[]).filter(a=>a.sport==='Fietsen'&&a.km)
    if(rides.length&&d.hrv)put(0,rides.some(a=>a.km!>100),d.hrv)
    if(d.sleepStart!=null)put(1,d.sleepStart>=1080&&d.sleepStart<1380,charge(d,idx))
    const heavy=load(prev)>=high
    if(heavy){
      const last=(idx.acts.get(prev)??[]).slice().sort((a,b)=>endTime(b)-endTime(a))[0]
      const r=recovery(idx,last,end)
      if(r.status==='seen'&&!r.incomplete)put(2,load(shift(prev,-1))>=high,r.hours)
    }
    const before=idx.days.get(prev)
    if(before?.steps&&d.score&&!(idx.acts.get(prev)??[]).some(a=>a.sport!=='Wandelen')&&before.steps<=8000)
      put(3,before.steps>=4000,d.score)
  }
  return groups.map(([a,b],i)=>{
    const x=avg(a),y=avg(b),n=a.length,m=b.length
    if(n<8||m<8||x==null||y==null)return {n,m}
    const variance=(arr:number[],mean:number)=>sum(arr.map(z=>(z-mean)**2))/(arr.length-1)
    const margin=2.8*Math.sqrt(variance(a,x)/n+variance(b,y)/m)
    const supported=Math.abs(x-y)>Math.max(margin,2)
    return {n,m,supported,x,y,diff:i===0?(x/y-1)*100:x-y}
  })
}

// Equal weight per ride. Pair heart rate and power at the same timestamps in both halves.
export function cardio(data:Data,end:string){
  const from=shift(end,-119),past=shift(end,-60),recent=shift(end,-27)
  const rides=data.acts.filter(a=>a.sport==='Fietsen'&&a.points?.length&&a.date>=from&&a.date<=end&&(a.date<=past||a.date>=recent))
  const results=[200,150,175,225,250,125,100,275,300,75,325,350].map(watts=>{
    const sample=rides.flatMap(a=>{
      const pts=a.points!,mid=(pts[0].sec+pts.at(-1)!.sec)/2
      const valid=pts.filter(p=>p.hr&&p.power&&Math.abs(p.power/watts-1)<=.05)
      const half=[valid.filter(p=>p.sec<mid),valid.filter(p=>p.sec>=mid)]
      if(half.some(ps=>ps.length<10||ps.at(-1)!.sec-ps[0].sec<45))return []
      const ratio=half.map(ps=>avg(ps.map(p=>p.hr!/p.power!))!)
      return [{date:a.date,hr:avg(valid.map(p=>p.hr)),rpm:avg(valid.map(p=>p.rpm)),drift:100*(ratio[1]/ratio[0]-1)}]
    })
    const group=(recentGroup:boolean)=>{
      const list=sample.filter(s=>(s.date>=recent)===recentGroup)
      return {n:new Set(list.map(s=>s.date)).size,hr:avg(list.map(s=>s.hr)),rpm:avg(list.map(s=>s.rpm)),drift:avg(list.map(s=>s.drift))}
    }
    const now=group(true),old=group(false)
    return {watts,now,old,n:Math.min(now.n,old.n)}
  })
  return results.find(r=>r.n>=3)
}
export const sunday=(today:string)=>shift(today,-dt(today).getDay())
export function weekly(data:Data,end:string){
  const idx=indexData(data)
  const dates=range(end,7)
  const trend=buildup(data,end,14)
  const current=trend.points.slice(-7),prev=trend.points.slice(0,7)
  const acts=current.flatMap(d=>d.sessions)
  const scores=dates.map(x=>idx.days.get(x)?.score)
  const nights=dates.map(x=>idx.days.get(x)?.sleep)
  const flags=dates.map(date=>({date,...signals(idx,date)}))
  const records=Array.from(new Set(acts.map(a=>a.sport))).flatMap(sport=>{
    const before=data.acts.filter(a=>a.sport===sport&&a.date<dates[0])
    const list=acts.filter(a=>a.sport===sport)
    return (['km','climb','power','sec'] as const).flatMap(key=>{
      const best=list.reduce((a,b)=>(a[key]??0)>(b[key]??0)?a:b)
      const old=values(before.map(a=>a[key]))
      return old.length&&best[key]&&best[key]!>Math.max(...old)?[{key,sport,best}]:[]
    })
  })
  const follow=acts.map(a=>recovery(idx,a,end))
  const returned=follow.filter(r=>r.status==='seen').length
  const delta=!trend.now.early&&!trend.priorMissing&&trend.now.slow!=null&&prev[6].slow!=null?trend.now.slow-prev[6].slow:undefined
  return {dates,current,mode:trend.mode,acts,scores,nights,flags,records,returned,delta,slow:trend.now.slow,
    amount:sum(current.map(p=>p.amount)),before:sum(prev.map(p=>p.amount)),missed:trend.priorMissing}
}
