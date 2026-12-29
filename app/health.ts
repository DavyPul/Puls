import { sum, type Activity, type Lift } from './core'

const wrap = (minutes: number) => ((minutes % 1440) + 1440) % 1440
export function readTime(value: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return
  return +value.slice(0, 2) * 60 + +value.slice(3)
}
export const clockDiff = (later: number, earlier: number) => wrap(later - earlier + 720) - 720
export function strengthSession(a: Activity) {
  const specific = a.discipline?.toLowerCase()
  return !!a.lifts?.length || !!a.fitSets?.length ||
    (a.sport === 'Kracht' && (!specific || /kracht|strength|weight.?lift|weight.?train|body.?build/.test(specific)))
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
