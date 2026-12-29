import { actsFor,avg,daysFor,dur,metricLabels,monday,number,shift,show,sum,values,type Data,type Day,type Key,type Activity,type Lift,type Pref,type Sport } from './core'
import { asTime,clockStats,strengthSession,summarize } from './health'
import { quantile } from './insights'

const vitalKeys=['hrv','rest','breath','ox','temp','stress'] as const
const positive = (v?:number) => v!=null && v>0 && Number.isFinite(v) ? v : undefined
export const minutes = (m?:number) => m==null?'–':dur(m*60)
const goalFor=(d:Day,pref:Pref)=>d.sleepNeed!=null&&d.sleepNeed>=240&&d.sleepNeed<=900?d.sleepNeed:Math.round(pref.sleep*60)
import {band,loadContext,measurement,signalsFor} from './reference'
export function vitals(data:Data,day:Day){
  const prior=daysFor(data,shift(day.date,-1),28)
  return vitalKeys.map(key=>{
    const {n,ref}=band(prior,key),v=measurement(day,key)
    const lo=ref?.lo,hi=ref?.hi
    const status=v==null?'Geen meting':lo==null||hi==null?'In opbouw':v<lo?'Lager':v>hi?'Hoger':'Gebruikelijk'
    return {key,n,v,lo,hi,status,flag:status==='Lager'||status==='Hoger',median:ref?.median}
  })
}
export function classicRecovery(data:Data,day:Day,pref:Pref){
  const prior=daysFor(data,shift(day.date,-1),28)
  const flag=(k:Key)=>{
    const ref=values(prior.map(d=>d[k])).sort((a,b)=>a-b)
    return {v:day[k],median:ref.length>=14?quantile(ref,.5):undefined}
  }
  const goal=Math.max(420,goalFor(day,pref))
  const f=day.feeling
  type Signal = 'sleep'|'wakeBattery'|'hrv'|'rest'|'feeling'
  const parts:{key:Signal;name:string;score:number;detail:string}[]=[]
  const add=(key:Signal,name:string,score:number,detail:string)=>parts.push({key,name,score:Math.max(0,Math.min(100,Math.round(score))),detail})
  if(day.sleep && goal>0)add('sleep','Slaapduur',day.sleep/goal*100,minutes(day.sleep)+' van '+minutes(goal))
  if(positive(day.wakeBattery))add('wakeBattery','Energie bij opstaan',day.wakeBattery!,number(day.wakeBattery)+' van 100')
  for(const k of ['hrv','rest'] as const){
    const {v,median}=flag(k)
    if(v && median)add(k,metricLabels[k][0],100*(k==='hrv'?v/median:median/v),number(v)+' '+metricLabels[k][1]+' · mediaan '+number(median,1))
  }
  if(f)add('feeling','Je eigen gevoel',10*avg([f.energy,f.strength,f.legs])!,'Energie '+f.energy+' · kracht '+f.strength+' · benen '+f.legs)
  const score=parts.length>=3 ? Math.round(avg(parts.map(p=>p.score))!) : undefined
  return {score,parts}
}
export function recovery(data:Data,day:Day,pref:Pref){
  const parts=signalsFor(data,day).map(r=>({...r,name:metricLabels[r.key][0],
    detail:show(r.key,r.value)+' · mediaan '+show(r.key,r.median)+' · '+r.n+' metingen · gewicht '+Math.round(r.weight*100)+'%'}))
  const weight=sum(parts.map(x=>x.weight))
  const score=parts.length>=3&&weight>=.65?Math.round(sum(parts.map(x=>x.weight*x.score))/weight):undefined
  const load=loadContext(data,day.date)
  const f=day.feeling,low=!!(f&&Math.min(f.energy,f.legs,f.strength)<=3)||!!(day.labCheck&&day.labCheck<=2)
  const goal=goalFor(day,pref)
  const reminders:string[]=[]
  if(low)reminders.push('Je check-in wijst op weinig energie of zware benen.')
  const short=day.sleep!=null&&day.sleep>0&&day.sleep+45<=goal
  if(short)reminders.push('Je sliep '+minutes(goal-day.sleep!)+' korter dan je richttijd van '+minutes(goal)+'.')
  const flags=parts.filter(p=>p.adverse>1.5)
  for(const p of flags)if(p.key!=='sleep'||!short)reminders.push(p.name+' ligt '+(p.z>0?'hoger':'lager')+' dan je persoonlijke bereik.')
  if(parts.some(p=>p.key==='hrv'&&p.z>1.5))reminders.push('Je HRV ligt boven je gebruikelijke bereik. Bekijk ook je slaap en je gevoel.')
  if(load.heavy)reminders.push('Gisteren had je een lange of relatief zware training. Hoe voelen je benen vandaag?')
  const rest=low||flags.length>=3||flags.filter(p=>p.adverse>=3).length>=2
  const easy=short||flags.length>=2||flags.some(p=>p.adverse>=3)||load.heavy
  const mode=rest?'rest':score==null?'unknown':easy?'easy':'usual'
  const title={rest:'Neem gas terug',easy:'Hou het rustig',unknown:'Je basis is in opbouw',usual:'Je gewone ritme'}[mode]
  const text=reminders[0]??(score==null?'Er zijn nog te weinig vergelijkbare nachtmetingen.':'Kijk ook hoe je je voelt bij de opwarming.')
  return {score,parts,mode,title,text,reminders,load,weight}
}

export function sessionEffort(a:Activity,muscle=false) {
  const effort=muscle?a.muscleRpe:a.rpe
  return effort==null||a.sec<=0?undefined:Math.round(effort*a.sec/60)
}
export function strengthEstimate(lifts:Lift[]){
  const estimates=values(lifts.map(r=>r.kg&&r.kg>0&&r.reps&&Number.isInteger(r.reps)&&r.reps>0&&r.reps<=10 ? r.kg*36/(37-r.reps) :undefined))
  return estimates.length?Math.max(...estimates):undefined
}
export function trainingPlan(data:Data,date:string,mode:ReturnType<typeof recovery>['mode'],sport?:Sport) {
  const sessions=actsFor(data,shift(date,-56),shift(date,-1)).filter(a=>a.sec>0 && (!sport||sport===a.sport))
  const today=actsFor(data,date,date)
  const durations=new Map<string,number>()
  for(const s of sessions)durations.set(s.date,(durations.get(s.date)??0)+s.sec/60)
  const sorted=[...durations.values()].sort((a,b)=>a-b)
  const done=Math.round(sum(today.map(a=>a.sec))/60)
  const sample=sorted.length
  const mid=sample>=5?Math.round(quantile(sorted,.5)):undefined
  const aim=mid==null||mode==='unknown'||mode==='rest'?undefined:mode==='easy'?Math.round(quantile(sorted,.25)):mid
  const left=aim==null?undefined:Math.max(0,aim-done)
  const effort=values(today.map(a=>sessionEffort(a)))
  return {today,sample,mid,aim,left,done,effort:effort.length?sum(effort):undefined,count:effort.length}
}
export function sleepPlan(data:Data,date:string,pref:Pref,wake?:number){
  const week=daysFor(data,date,7)
  const history=daysFor(data,date,28)
  const day=week.at(-1)!
  const clock=clockStats(history.map(d=>d.sleepEnd))
  const logged=history.findLast(d=>d.goalWake!=null)?.goalWake
  const rise=wake??logged??(clock.n>=3?Math.round(clock.center??420)%1440:420)
  const valid=week.filter(d=>positive(d.sleep))
  const avgSleep=avg(valid.map(d=>d.sleep))
  const nap=day.loggedNap??day.napMinutes
  const target=Math.round(pref.sleep*60)
  const short=valid.length?sum(valid.map(d=>Math.max(0,target-d.sleep!))):undefined
  const base=goalFor(day,pref)
  const hasCoach=day.sleepNeed===base
  const minTarget=420
  // Planning buffer only. Naps do not cancel missed night sleep, and Garmin's own target is never adjusted twice.
  const buffer=hasCoach||valid.length<3?0:Math.min(30,Math.round(Math.max(0,target-avgSleep!)/5)*5)
  const planned=Math.min(1440,Math.max(minTarget,base)+buffer)
  const gaps=history.filter(d=>d.sleep && d.awake!=null && d.awake>=0 && d.awake<240)
  const awake=gaps.length>=3?Math.round(summarize(gaps.map(d=>d.awake)).median!):0
  const bed=planned+awake<1440?asTime(rise-planned-awake):undefined
  const exercise=actsFor(data,date,date)
  return {target,short,planned,base,hasCoach,nap,avgSleep,rise,bed,n:valid.length,buffer,awake,
    source:logged!=null?'Je bewaarde wektijd':clock.n>=3&&clock.center!=null?'Je gemiddelde wektijd':'Aanpasbare voorbeeldtijd',
    afterTraining:sum(exercise.map(a=>a.sec))>=5400,late:exercise.some(a=>a.clock>='18:00')}
}

export const habits={
  alcohol:'Alcohol gedronken',work:'Drukke werkdag',meal:'Laat gegeten',screen:'Scherm in het laatste uur',
  outside:'Buiten gewandeld',relax:'Bewust ontspannen',
  caffeine:'Late cafeïne',lateFitness:'Krachttraining vanaf 18 u',ride:'Minstens 150 km gefietst',long:'Minstens 90 min gesport'
}
export type HabitId=keyof typeof habits
export const outcomes={sleep:'Slaapduur',hrv:'HRV',wakeBattery:'Energie bij opstaan',rest:'Rusthartslag',feeling:'Eigen energie',legs:'Frisse benen'}
export type Outcome=keyof typeof outcomes
export function outcomeText(k:Outcome,n?:number){
  if(n==null)return '–'
  return k==='sleep'?minutes(n):number(n,1)+({hrv:' ms',wakeBattery:' pt',rest:' bpm',feeling:'/10',legs:'/10'}[k])
}
export function habitComparison(data:Data,end:string,id:HabitId,key:Outcome,span=90,lag=1){
  const days=daysFor(data,end,span+lag)
  const sport=new Map<string,Activity[]>()
  for(const a of actsFor(data,days[0].date,end))sport.set(a.date,[...sport.get(a.date)||[],a])
  const a:number[]=[],b:number[]=[]
  for(let j=lag;j<days.length;j++){
    const d=days[j-lag],out=days[j],list=sport.get(d.date)??[]
    let yes:boolean|undefined
    if(id==='lateFitness'){
      const gym=list.filter(strengthSession)
      if(gym.length)yes=gym.some(s=>s.clock>='18:00')
    }else if(id==='ride'){
      const rides=list.filter(s=>s.sport==='Fietsen')
      if(rides.length&&rides.every(s=>s.km!=null))yes=sum(rides.map(r=>r.km))>=150
    }else if(id==='long'){
      if(list.length&&list.every(s=>s.sec>0))yes=sum(list.map(s=>s.sec))>=5400
    }else if(id==='caffeine')yes=days[j-lag+1].journal?.caffeine
    else yes=d.habits?.[id]
    const value=key==='feeling'?out.feeling?.energy:key==='legs'?out.feeling?.legs:out[key]
    if(yes!=null && value!=null && Number.isFinite(value))(yes?a:b).push(value)
  }
  const enough=Math.min(a.length,b.length)>=5
  const first=summarize(a),second=summarize(b)
  const difference=enough?first.mean!-second.mean!:undefined
  const range=(x:number[])=>x.length<5?undefined:[quantile([...x].sort((a,b)=>a-b),.25),quantile([...x].sort((a,b)=>a-b),.75)]
  return {enough,first,second,difference,rangeA:range(a),rangeB:range(b),
    yes: id==='ride'?'Vanaf 150 km':id==='lateFitness'?'Late krachttraining':id==='long'?'Vanaf 90 min':'Ja',
    no: id==='ride'?'Kortere fietsdag':id==='lateFitness'?'Vroege krachttraining':id==='long'?'Kortere sportdag':'Nee'}
}

export function fitnessAge(d:Day){return d.fitnessAge??d.recordedAge}
export function longevity(data:Data,date:string,n:number){
  const days=daysFor(data,date,n)
  const sessions=actsFor(data,days[0].date,date)
  const strength=sessions.filter(a=>strengthSession(a)&&a.sec>0)
  const zones=sessions.filter(a=>a.zones?.length===5&&sum(a.zones)>0)
  const regular=clockStats(days.map(d=>d.sleepStart))
  const z=(start:number,end:number)=>zones.length?sum(zones.map(a=>sum(a.zones!.slice(start,end))))/60:undefined
  const rows:Array<{title:string;value?:number;format:(v:number)=>string;count:string}>=[]
  function daily(key:Key){
    const vs=values(days.map(d=>d[key]))
    rows.push({title:metricLabels[key][0],value:avg(vs),format:v=>show(key,v)+(key==='rest'?' bpm':''),count:vs.length+' / '+n+' dagen'})
  }
  daily('sleep')
  rows.push({title:'Variatie inslapen',value:regular.spread,format:minutes,count:regular.n+' tijden'})
  daily('steps')
  for(const i of [0,3])rows.push({title:'Tijd in zone '+(i===0?'1–3':'4–5'),value:z(i,i===0?3:5),format:minutes,count:zones.length+' / '+sessions.length+' sessies'})
  rows.push({title:'Krachttraining',value:strength.length?sum(strength.map(a=>a.sec))/60:undefined,format:minutes,count:strength.length+' sessies'})
  for (const key of ['vo2General','vo2'] as const){
    const vs=values(days.map(d=>d[key]))
    rows.push({title:metricLabels[key][0],value:avg(vs),format:v=>number(v,1),count:vs.length+' schattingen'})
  }
  daily('rest')
  const fat=days.filter(d=>d.fatPercent!=null)
  rows.push({title:'Vetvrije massa',value:fat.length?100-fat.at(-1)!.fatPercent!:undefined,format:v=>number(v,1)+'%',count:fat.length+' metingen'})
  return rows
}

export function adaptiveWeek(data:Data,date:string,pref:Pref){
  const start=monday(date)
  const periods=[0,1,2,3,4].map(i=>{
    const from=shift(start,-i*7),to=i?shift(from,6):date
    const list=actsFor(data,from,to)
    const days=daysFor(data,to,i?7:Math.round((Date.parse(date)-Date.parse(start))/86400000)+1)
    const sleeps=days.filter(d=>d.sleep)
    return {from,to,minutes:Math.round(sum(list.map(a=>a.sec))/60),count:list.length,
      nights:sleeps.length,met:sleeps.filter(d=>d.sleep!>=pref.sleep*60).length,
      strength:new Set(list.filter(strengthSession).map(a=>a.date)).size}
  })
  const past=periods.slice(1).filter(w=>w.count>0 && w.minutes>0)
  const typical=past.length>=3?Math.round(summarize(past.map(p=>p.minutes)).median!):undefined
  const usualSessions=past.length>=3?Math.round(summarize(past.map(p=>p.count)).median!):undefined
  const prev=periods[1]
  const focus=prev.nights>=4 && prev.met<prev.nights/2?'Slaapritme':prev.strength<2?'Kracht verdelen':'Regelmaat'
  return {current:periods[0],prev,focus,sample:past.length,target:typical==null?pref.mins:Math.min(pref.mins,typical),
    sessionTarget:usualSessions==null?pref.times:Math.min(pref.times,usualSessions)}
}

export type Trigger='long'|'ride'|'lateFitness'
// Follow exactly the same activity days at each offset. The morning before
// exercising is the reference. Never interpret missing days as recovered.
export function followUp(data:Data,date:string,id:Trigger,span:number,key:'wakeBattery'|'hrv'|'legs'){
  const days=daysFor(data,date,span)
  const byDay=new Map<string,Activity[]>()
  for(const a of actsFor(data,days[0].date,date))byDay.set(a.date,[...byDay.get(a.date)||[],a])
  const blocks:number[][]=[]
  let total=0
  for(let i=0;i<days.length;i++){
    const activities=byDay.get(days[i].date)??[]
    const matches=id==='ride'?sum(activities.filter(t=>t.sport==='Fietsen').map(t=>t.km))>=150:
      id==='lateFitness'?activities.some(t=>strengthSession(t)&&t.clock>='18:00'):sum(activities.map(t=>t.sec))>=5400
    if(!matches)continue
    total++
    const points=values(days.slice(i,i+4).map(day=>key==='legs'?day.feeling?.legs:day[key]))
    if(points.length===4)blocks.push(points)
  }
  const count=blocks.length
  const medians=count>=5?[0,1,2,3].map(offset=>summarize(blocks.map(row=>row[offset])).median!):[]
  const back=medians.findIndex((value,i)=>i>0&&value>=medians[0])
  const description=!medians.length?'Voor deze vergelijking zijn minstens vijf volledige reeksen nodig.':
    back<0?'De mediaan bleef de drie dagen erna onder je startwaarde.':
    'Op dag '+back+' kwam de mediaan voor het eerst weer op of boven de startwaarde.'
  return {count,total,medians,description}
}
