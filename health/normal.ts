import type { Day, Key } from '../app/core'
import type { Book } from './book'
import { clamp, deviation, mean, median, real, spread } from './stats'

// One definition of "normal", used by every screen: the median of your own
// 28 days before the chosen day, give or take 1.5 times the usual spread.
// The chosen day itself never counts, so an odd night cannot hide itself.
export const window = 28
export const full = 14
export const early = 7
export type Vital = Key | 'sleepStress' | 'wakeBattery'
// The smallest spread worth calling a difference, in the unit of the metric
// (natural logarithm for HRV). Prevents a very stable series from raising alarms.
const floor: Partial<Record<Vital, number>> = {
  hrv: 0.06, rest: 1.2, sleepHr: 1.2, breath: 0.35, temp: 0.2, sleep: 20, score: 4, ox: 1, stress: 3,
  sleepStress: 2, charged: 4, wakeBattery: 5, steps: 800,
}
// +1: higher is better. -1: lower is better. 0: neither.
const better: Partial<Record<Vital, 1 | -1>> = {
  sleep: 1, hrv: 1, score: 1, charged: 1, wakeBattery: 1, battery: 1, ox: 1, steps: 1, deep: 1, rem: 1,
  rest: -1, sleepHr: -1, breath: -1, temp: -1, stress: -1, sleepStress: -1, awake: -1,
}
export const direction = (key: Vital) => better[key] ?? 0

export function measured(d: Day | undefined, key: Vital) {
  const v = d?.[key]
  if (v == null || !Number.isFinite(v)) return
  if (key === 'temp') return !d?.tempManual && Math.abs(v) <= 10 ? v : undefined
  if (['stress', 'sleepStress', 'charged', 'steps', 'awake', 'active'].includes(key)) return v >= 0 ? v : undefined
  return v > 0 ? v : undefined
}
export type Band = {
  n: number
  // Fewer than 14 days: usable, but wider and marked as provisional.
  early: boolean
  mid: number
  low: number
  high: number
  z: (v: number) => number
}
export function bandOf(values: number[], key: Vital): Band | undefined {
  const log = key === 'hrv'
  const xs = log ? real(values).filter(v => v > 0).map(Math.log) : real(values)
  if (xs.length < early) return
  const mid = median(xs)!
  const isEarly = xs.length < full
  const scale = Math.max(floor[key] ?? Math.abs(mid) * 0.02, spread(xs)!) * (isEarly ? 1.35 : 1)
  const back = (v: number) => (log ? Math.exp(v) : v)
  const limit = (v: number) => (key === 'temp' ? v : Math.max(0, v))
  return {
    n: xs.length, early: isEarly,
    mid: Math.round(back(mid) * 1e6) / 1e6,
    low: limit(back(mid - 1.5 * scale)),
    high: key === 'ox' || key === 'score' || key === 'wakeBattery' ? Math.min(100, back(mid + 1.5 * scale)) : back(mid + 1.5 * scale),
    z: v => ((log ? Math.log(v) : v) - mid) / scale,
  }
}
export function normal(book: Book, date: string, key: Vital) {
  return book.memo('normal:' + key + ':' + date, () =>
    bandOf(book.before(date, window).flatMap(d => measured(d, key) ?? []), key))
}
export const collected = (book: Book, date: string, key: Vital) =>
  book.before(date, window).filter(d => measured(d, key) != null).length

export type Side = 'worse' | 'usual' | 'better' | 'unknown'
export type Reading = {
  key: Vital
  value?: number
  n: number
  band?: Band
  // Positive: how far this is on the unfavourable side, in units of your own spread.
  adverse?: number
  side: Side
  // Where the marker sits on a worse - normal - better scale, 0 to 1. The band is .29 to .71.
  place?: number
}
export function reading(book: Book, date: string, key: Vital): Reading {
  const value = measured(book.day(date), key), band = normal(book, date, key)
  const n = band?.n ?? collected(book, date, key)
  if (value == null || !band) return { key, value, n, band, side: 'unknown' }
  // Without a good and a bad side (calories, weight) there is nothing to judge.
  const sign = better[key]
  if (!sign) return { key, value, n, band, side: 'unknown' }
  const good = band.z(value) * sign
  return {
    key, value, n, band, adverse: -good,
    side: good < -1.5 ? 'worse' : good > 1.5 ? 'better' : 'usual',
    place: clamp(0.5 + good * 0.14, 0.02, 0.98),
  }
}

// The weekly average of HRV says more than one night. The usual range is your
// mean over the preceding weeks plus or minus half a standard deviation, the
// smallest change that studies on HRV-guided training act upon.
export function hrvTrend(book: Book, date: string) {
  return book.memo('hrvTrend:' + date, () => {
    const logs = (days: Day[]) => days.flatMap(d => {
      const v = measured(d, 'hrv')
      return v ? [Math.log(v)] : []
    })
    const week = logs(book.span(date, 7))
    const past = logs(book.before(date, 35).slice(0, 29))
    if (week.length < 4 || past.length < full) return { nights: week.length, past: past.length }
    const center = mean(past)!, half = 0.5 * Math.max(0.05, deviation(past)!)
    const now = mean(week)!
    return {
      nights: week.length, past: past.length,
      value: Math.exp(now), low: Math.exp(center - half), high: Math.exp(center + half),
      side: now < center - half ? 'below' as const : now > center + half ? 'above' as const : 'within' as const,
    }
  })
}
export function rolling(book: Book, end: string, days: number, key: Vital, width = 7) {
  const list = book.span(end, days + width - 1)
  return list.slice(width - 1).map((d, i) => {
    const xs = list.slice(i, i + width).flatMap(x => measured(x, key) ?? [])
    const enough = xs.length >= Math.ceil(width / 2)
    return { date: d.date, n: xs.length, raw: measured(d, key),
      value: enough ? (key === 'hrv' ? Math.exp(mean(xs.map(Math.log))!) : mean(xs)) : undefined }
  })
}
