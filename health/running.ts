import { type Activity, bestKeys, powerKeys, shift } from '../app/core'
import type { Book } from './book'
import { median, real, total } from './stats'

export const distances: Record<(typeof bestKeys)[number], number> = { 1: 1, 5: 5, 10: 10, 21: 21.0975, 42: 42.195 }
export type Goal = { km: number; sec: number; date?: string }
export type Best = { key: (typeof bestKeys)[number]; km: number; sec: number; activity: Activity }
// Garmin finds the fastest stretch inside every run, so an ordinary training
// run can also hold a best 5 km.
export function bests(book: Book, from: string, to: string): Best[] {
  return bestKeys.flatMap(key => {
    let best: Best | undefined
    for (const a of book.sessions(from, to)) {
      if (a.sport !== 'Hardlopen') continue
      const whole = a.km && a.sec > 0 && a.km >= distances[key] && a.km <= distances[key] * 1.03 ? (a.sec * distances[key]) / a.km : undefined
      const sec = a.best?.[key] ?? whole
      // Slower than walking or faster than any human is a recording error.
      if (!sec || sec / distances[key] < 140 || sec / distances[key] > 900) continue
      if (!best || sec < best.sec) best = { key, km: distances[key], sec, activity: a }
    }
    return best ? [best] : []
  })
}
// Riegel's rule: every doubling of the distance costs about six percent pace.
export const riegel = (sec: number, km: number, target: number, power = 1.06) => sec * (target / km) ** power

// Daniels and Gilbert: oxygen cost of a speed and the share of VO₂max you can hold.
const cost = (metresPerMinute: number) => -4.6 + 0.182258 * metresPerMinute + 0.000104 * metresPerMinute ** 2
const share = (minutes: number) => 0.8 + 0.1894393 * Math.exp(-0.012778 * minutes) + 0.2989558 * Math.exp(-0.1932605 * minutes)
export const vdot = (km: number, sec: number) => cost((km * 1000) / (sec / 60)) / share(sec / 60)
export function raceTime(value: number, km: number) {
  let low = km * 120, high = km * 1200
  for (let i = 0; i < 60; i++) {
    const mid = (low + high) / 2
    if (vdot(km, mid) > value) low = mid
    else high = mid
  }
  return (low + high) / 2
}
const paceAt = (oxygen: number) => {
  const a = 0.000104, b = 0.182258, c = -4.6 - oxygen
  return 60000 / ((-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a))
}
// Training paces in seconds per kilometre for a given level.
export const paces = (level: number) => ({
  easy: [paceAt(level * 0.62), paceAt(level * 0.74)] as const,
  threshold: paceAt(level * 0.88),
  interval: paceAt(level * 0.98),
})
export function outlook(book: Book, date: string, goal: Goal) {
  return book.memo('outlook:' + date + ':' + goal.km + ':' + goal.sec, () => {
    const recent = bests(book, shift(date, -119), date)
    const usable = recent.filter(b => b.km >= Math.min(5, goal.km / 5) && b.km <= goal.km * 1.05)
    const guesses = usable.map(b => ({ ...b, time: riegel(b.sec, b.km, goal.km) })).sort((a, b) => a.time - b.time)
    const run = guesses[0]
    const oxygen = median(book.span(date, 60).map(d => d.vo2General)) ?? median(book.sessions(shift(date, -59), date).map(a => (a.sport === 'Hardlopen' ? a.vo2 : undefined)))
    const lungs = oxygen ? raceTime(oxygen, goal.km) : undefined
    // A shorter effort says less about a long race, so the margin grows with the gap.
    const margin = run ? 0.015 + 0.02 * Math.log2(Math.max(1, goal.km / run.km)) : 0.05
    const time = run?.time ?? lungs
    const runs = book.sessions(shift(date, -27), date).filter(a => a.sport === 'Hardlopen' && a.km)
    const longest = Math.max(0, ...real(book.sessions(shift(date, -29), date).filter(a => a.sport === 'Hardlopen').map(a => a.km)))
    return {
      goal, pace: goal.sec / goal.km, time, low: time && time * (1 - margin), high: time && time * (1 + margin),
      basis: run ? ('run' as const) : lungs ? ('vo2' as const) : ('none' as const), best: run, oxygen, lungs,
      gap: time ? time / goal.km - goal.sec / goal.km : undefined,
      level: time ? vdot(goal.km, time) : undefined, needed: vdot(goal.km, goal.sec),
      weekly: total(runs.map(a => a.km)) / 4, runs: runs.length, longest,
      // A single run far beyond your longest of the last month is what injury research warns about.
      next: longest ? Math.floor(longest * 1.1 * 2) / 2 : undefined,
      days: goal.date ? Math.round((Date.parse(goal.date) - Date.parse(date)) / 864e5) : undefined,
    }
  })
}
// Efficiency: metres per heartbeat on steady runs. Rising means fitter.
export function efficiency(book: Book, end: string, days: number) {
  return book.sessions(shift(end, 1 - days), end).flatMap(a =>
    a.sport === 'Hardlopen' && a.hr && a.hr > 90 && a.km && a.km >= 3 && a.sec > 900
      ? [{ date: a.date, value: ((a.gradeSpeed ?? (3.6 * a.km * 1000) / a.sec) / 3.6) * 60 / a.hr, activity: a }] : [])
}
// Best power per duration in a period, with the ride it came from.
export function powers(book: Book, from: string, to: string) {
  return powerKeys.flatMap(key => {
    let best: { key: typeof key; watts: number; activity: Activity } | undefined
    for (const a of book.sessions(from, to)) {
      const watts = a.sport === 'Fietsen' ? a.powerBest?.[key] : undefined
      if (watts && (!best || watts > best.watts)) best = { key, watts, activity: a }
    }
    return best ? [best] : []
  })
}
export function threshold(book: Book, date: string) {
  if (book.pref.ftp) return { watts: book.pref.ftp, source: 'own' as const }
  const best = powers(book, shift(date, -89), date).find(p => p.key === '1200')
  return best ? { watts: Math.round(best.watts * 0.95), source: 'best20' as const, activity: best.activity } : undefined
}
