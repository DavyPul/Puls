import { actsFor, avg, daysFor, dt, pad, shift, sum, values, type Activity, type Data, type Day, type Lift } from './core'
import { quantile } from './insights'

const wrap = (minutes: number) => ((minutes % 1440) + 1440) % 1440
export function asTime(minutes?: number) {
  if (minutes == null) return '–'
  const m = wrap(Math.round(minutes))
  return pad(Math.floor(m / 60)) + ':' + pad(m % 60)
}
export function readTime(value: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return
  return +value.slice(0, 2) * 60 + +value.slice(3)
}
export const clockDiff = (later: number, earlier: number) => wrap(later - earlier + 720) - 720
// Circular mean with a guard against opposite schedules producing a fictitious "typical" hour.
export function clockStats(samples: (number | undefined)[]) {
  const list = values(samples).filter(x => x >= 0 && x < 1440)
  const n = list.length
  if (!n) return {n}
  const angle = Math.PI / 720
  const x = sum(list.map(v => Math.cos(v * angle)))
  const y = sum(list.map(v => Math.sin(v * angle)))
  if (Math.hypot(x, y) / n < 0.5) return {n}
  const center = wrap(Math.atan2(y, x) / angle)
  return {n, center, spread: n >= 3 ? avg(list.map(v => Math.abs(clockDiff(v, center)))) : undefined}
}
export function summarize(xs: (number | undefined)[]) {
  const list = values(xs).sort((a,b) => a - b)
  return { n: list.length, mean: avg(list), low: list[0], high: list.at(-1),
    median: list.length ? quantile(list, .5) : undefined }
}
export function sleepReport(days: Day[], goal: number) {
  const nights = days.filter(d => d.sleep != null && d.sleep > 0 && d.sleep <= 1440)
  const duration = summarize(nights.map(d => d.sleep))
  const starts = clockStats(days.map(d => d.sleepStart)), ends = clockStats(days.map(d => d.sleepEnd))
  const weekend = (d: Day) => [0,6].includes(dt(d.date).getDay())
  const work = clockStats(days.filter(d => !weekend(d)).map(d => d.sleepEnd))
  const free = clockStats(days.filter(weekend).map(d => d.sleepEnd))
  const weekendDiff = work.n >= 3 && free.n >= 2 && work.center != null && free.center != null
    ? clockDiff(free.center, work.center) : undefined
  const underSeven = nights.filter(d => d.sleep! < 420).length
  const goalReached = nights.filter(d => d.sleep! >= goal * 60).length
  const awake = summarize(nights.map(d => d.awake))
  const logged = days.filter(d => d.journal)
  const withCaffeine = (yes: boolean) => {
    const group = logged.filter(d => d.journal?.caffeine === yes)
    return {duration: summarize(group.filter(d => d.sleep != null && d.sleep > 0 && d.sleep <= 1440).map(d => d.sleep)), rested: summarize(group.map(d => d.journal?.rested))}
  }
  const wakeSummary = (met: boolean) => {
    const matched = nights.filter(d => (d.sleep! >= goal*60) === met)
    return {
      rested: summarize(matched.map(d => d.journal?.rested)),
      battery: summarize(matched.map(d => d.wakeBattery)),
      energy: summarize(matched.map(d => d.feeling?.energy)),
      hrv: summarize(matched.map(d => d.hrv)),
    }
  }
  return { reached: wakeSummary(true), shorter: wakeSummary(false), duration, starts, ends, weekendDiff, work, free, underSeven, goalReached, awake,
    rested: summarize(logged.map(d => d.journal?.rested)), yes: withCaffeine(true), no: withCaffeine(false), logged }
}
export function strengthSession(a: Activity) {
  const specific = a.discipline?.toLowerCase()
  return !!a.lifts?.length || !!a.fitSets?.length ||
    (a.sport === 'Kracht' && (!specific || /kracht|strength|weight.?lift|weight.?train|body.?build/.test(specific)))
}
export function isFitness(a: Activity) {
  return a.sport === 'Kracht' || strengthSession(a) || /cardio|hiit|crosstrainer|fitness|weight.?lift|body.?build/i.test(a.discipline ?? '')
}
// Manual lists replace FIT lists, never add them on top of Garmin session totals.
export function sessionStats(a: Activity) {
  const rows = a.lifts?.length ? a.lifts : a.fitSets ?? []
  const complete = rows.length > 0 && rows.every(s => s.reps != null)
  return {
    rows, sets: rows.length || a.sets,
    reps: complete ? sum(rows.map(s => s.reps)) : a.lifts?.length ? undefined : a.reps,
    volume: liftVolume(rows),
  }
}
export function liftVolume(rows: Lift[]) {
  const weighed = rows.filter(r => r.reps != null && r.kg != null && r.kg > 0)
  return {n: weighed.length, kg: weighed.length ? sum(weighed.map(r => r.reps! * r.kg!)) : undefined}
}
export function fitnessReport(data: Data, end: string, n: number) {
  const sessions = actsFor(data,shift(end,1-n),end).filter(isFitness)
  const strength = sessions.filter(strengthSession)
  const counts = sessions.map(sessionStats)
  const sets = values(counts.map(c=>c.sets)), reps = values(counts.map(c=>c.reps))
  const volume = liftVolume(counts.flatMap(c=>c.rows))
  return {sessions, strength, days: new Set(strength.map(a=>a.date)).size, duration:sum(sessions.map(a=>a.sec)),
    sets:sets.length ? sum(sets) : undefined, reps:reps.length ? sum(reps) : undefined,
    setCount:sets.length, repCount:reps.length, volume}
}
export function movementWeek(data: Data, end: string) {
  const days = daysFor(data,end,7)
  const minutes = values(days.map(d=>d.active))
  const sessions = actsFor(data,days[0].date,end)
  return {minutes:minutes.length ? sum(minutes) : undefined, recorded:minutes.length,
    days: new Set(sessions.filter(strengthSession).map(a=>a.date)).size,
    duration:sum(sessions.map(a=>a.sec)), sessions:sessions.length}
}
export function exercises(sessions: Activity[]) {
  const map = new Map<string,{name:string; entries:{activity:Activity;rows:Lift[]}[]}>()
  for (const activity of sessions) {
    for (const row of sessionStats(activity).rows) {
      const key = row.name.toLowerCase().trim()
      if (!key || key === 'onbekend') continue
      const group = map.get(key) ?? {name:row.name, entries:[] as {activity: Activity; rows: Lift[]}[]}
      if (group.entries.at(-1)?.activity !== activity) group.entries.push({activity, rows:[]})
      group.entries.at(-1)!.rows.push(row)
      map.set(key,group)
    }
  }
  return [...map.values()].sort((a,b)=>b.entries.length-a.entries.length)
}
