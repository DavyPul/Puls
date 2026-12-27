import {
  type Activity, type Data, type Day, type Pref, type Lift, type Sample,
  daysFor, avg, dur, number, pad, shift, speed, sum, monday, defined
} from './core'
import { recovery, vitals } from './guidance'
import { level } from './insights'
import { sessionStats } from './health'

// Keep unknown, measured zero, and brief efforts distinct on small screens.
export function shortTime(minutes?: number) {
  if (minutes == null || !Number.isFinite(minutes) || minutes < 0) return '–'
  if (minutes > 0 && minutes < .5) return '< 1 min'
  const m = Math.round(minutes)
  return m < 60 ? m + ' min' : Math.floor(m / 60) + ' u ' + pad(m % 60)
}
export function pace(a: Activity) {
  if (!a.km || a.km <= 0 || !(a.sec > 0)) return
  const sec = Math.round(a.sec / a.km)
  return Math.floor(sec / 60) + ':' + pad(sec % 60) + ' /km'
}
export function workoutFacts(a: Activity) {
  const duration = a.sec > 0 ? shortTime(a.sec / 60) : '–'
  const { rows, sets, reps } = sessionStats(a)
  if (a.sport === 'Kracht' || rows.length) {
    const groups = new Set(rows.map(r => r.name.toLowerCase().trim()).filter(n => n && n !== 'onbekend'))
    return [
      groups.size ? ['Oefeningen', String(groups.size)] : ['Herhalingen', number(reps)],
      ['Duur', duration], ['Sets', number(sets)]
    ]
  }
  const timed = a.sport === 'Hardlopen' || a.sport === 'Wandelen'
  const km = a.km && a.km > 0 ? number(a.km, a.km < 1 ? 2 : 1) + ' km' : '–'
  const v = speed(a)
  if (km === '–') return [['Energie', a.cal == null ? '–' : number(a.cal) + ' kcal'], ['Duur', duration],
    ['Hartslag', a.hr ? number(a.hr) + ' bpm' : '–']]
  return [['Afstand', km], ['Duur', duration], timed ? ['Tempo', pace(a) ?? '–'] :
    ['Snelheid', v == null ? '–' : number(v, 1) + ' km/u']]
}
export function activityCaption(a: Activity) {
  const facts = workoutFacts(a)
  const gym = facts[0][0] === 'Oefeningen' || facts[2][0] === 'Sets'
  const parts = gym ? [facts[1][1],
    facts[0][1] === '–' ? '' : facts[0][1] + ' ' + (facts[0][0]==='Oefeningen' ?
      (facts[0][1]==='1'?'oefening':'oefeningen') : 'herhalingen'),
    facts[2][1] === '–' ? '' : facts[2][1] + (facts[2][1]==='1'?' set':' sets')] : facts.map(f => f[1])
  return parts.filter(p => p && p !== '–')
}
export function liftGroups(rows: Lift[]) {
  // Different loads / repetitions remain visible as separate lines.
  const groups = new Map<string, Lift & {count:number}>()
  for (const r of rows) {
    const key = JSON.stringify([r.name.trim().toLowerCase(), r.reps, r.kg])
    const old = groups.get(key)
    if (old) old.count++
    else groups.set(key, {...r, count:1})
  }
  return [...groups.values()]
}
export function sessionWeek(acts:Activity[], date:string) {
  const start = monday(date)
  const rows = acts.filter(a => a.date >= start && a.date <= date)
  return { rows, start, end:shift(start,6),
    dates: Array.from({length:7},(_,i) => shift(start,i)),
    minutes: rows.length && !rows.some(a=>a.sec>0) ? undefined : sum(rows.map(a=>a.sec))/60,
    distance: rows.some(a=>a.km!=null) ? sum(rows.map(a=>a.km)) : undefined,
    missing:rows.filter(a=>!(a.sec>0)).length }
}

export function batteryView(day: Day) {
  const latest = level(day)
  if (latest != null) {
    const diff = day.wakeBattery == null ? undefined : latest - day.wakeBattery
    const caption = diff == null ? 'Laatste waarde' : (diff > 0 ? '+' : '') + number(diff) + ' sinds opstaan'
    return { title:'Body Battery', value:latest, max:100, caption }
  }
  if (day.wakeBattery != null)
    return { title:'Body Battery', value:day.wakeBattery, max:100, caption:'Bij het opstaan' }
  if (day.feeling)
    return { title:'Mijn energie', value:day.feeling.energy, max:10, caption:'Eigen check-in' }
  return { title:'Body Battery', value:undefined, max:100, caption:'Nog geen meting' }
}

// Score each night with only its own prior 28 days; one bounded lookup for long archives.
export function signalHistory(data: Data, date: string, pref: Pref) {
  const slice = {days: daysFor(data,date,35), acts: []}
  return slice.days.slice(-7).map(d => ({
    sleep:d.sleep, hrv:d.hrv, recovery:recovery(slice,d,pref).score,
  }))
}
export function coachText(data:Data,day:Day,pref:Pref) {
  const r = recovery(data,day,pref)
  if (r.reminders.length) return r.reminders.slice(0,2).join(' ')
  const messages:string[]=[]
  const nights=daysFor(data,shift(day.date,-1),28).filter(d=>d.sleep && d.sleep>0)
  const mean=avg(nights.map(d=>d.sleep))
  if (day.sleep && mean && nights.length>=7) {
    const gap=Math.round(day.sleep-mean)
    messages.push(gap===0?'Je sliep even lang als gemiddeld.':'Je sliep '+dur(Math.abs(gap)*60)+(gap<0?' korter':' langer')+' dan gemiddeld.')
  }
  const hrv=vitals(data,day).find(x=>x.key==='hrv')
  if(hrv?.status==='Gebruikelijk') messages.push('Je HRV ligt binnen je eigen bereik.')
  if(hrv?.status==='Hoger') messages.push('Je HRV ligt hoger dan gewoonlijk.')
  return messages.join(' ') || r.text
}

export function bandPosition(lo:number,hi:number,v:number) {
  const span = Math.max(hi-lo, Math.abs(lo)*.01, .01)
  const left = Math.min(lo - span*.22, v - span*.08)
  const right = Math.max(hi + span*.22, v + span*.08)
  const percent=(n:number)=>4+92*(n-left)/(right-left)
  return {start:percent(lo), width:percent(hi)-percent(lo), marker:percent(v)}
}

// Merge the fetched FIT payload into the current record, never an old UI snapshot.
export function withMeasurements(current:Activity, file:Activity):Activity {
  return {...defined(file), ...defined(current), id:current.id,
    sec:current.sec||file.sec,
    ...(file.hrLimits?{hrLimits:file.hrLimits}:{}),
    points:file.points?.length ? file.points : current.points,
    fitSets:file.fitSets?.length ? file.fitSets : current.fitSets,
    zones:current.zones?.some(z=>z>0) ? current.zones : file.zones ?? current.zones }
}
export function peakPower(points:Sample[]) {
  return points.reduce<number|undefined>((m,p)=> p.power == null ? m : Math.max(m??p.power,p.power),undefined)
}
