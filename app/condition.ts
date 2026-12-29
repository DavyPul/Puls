import { range, shift, type Activity, type Data, type Day } from './core'
import { quantile } from './insights'
import { matches } from './sports'

export const windows = [28, 84, 182, 365] as const
export type Input = 'load' | 'time'
export type Oxygen = 'vo2' | 'vo2General'
export const longTau = 42
export const shortTau = 7
const history = 3 * longTau
// Calendar days, including across daylight-saving changes in Belgium.
const ordinal = (iso: string) => Date.parse(iso + 'T00:00:00Z') / 86400000
const alpha = (tau: number) => -Math.expm1(-1 / tau)

export function dose(a: Activity, mode: Input) {
  if (mode === 'load')
    return a.load != null && Number.isFinite(a.load) && a.load >= 0 ? a.load : undefined
  return Number.isFinite(a.sec) && a.sec > 0 ? a.sec / 60 : undefined
}

export type TrainingPoint = {
  date: string
  slow?: number
  fast?: number
  previous?: number
  amount: number
  sessions: Activity[]
  missed: number
  early: boolean
}

export function buildup(data: Data, end: string, span: number, sport = 'Alle sporten', source?: Input) {
  const relevant = data.acts.filter(a => a.date <= end && matches(a, sport))
  // Pick a single scale for the entire curve. The visible zoom must not select a new scale.
  const recentFrom = shift(end, 1 - history)
  const recent = relevant.filter(a => a.date >= recentFrom)
  const sample = recent.length ? recent : relevant
  const loadCount = sample.filter(a => dose(a, 'load') != null).length
  const timeCount = sample.filter(a => dose(a, 'time') != null).length
  // Puls display heuristic. Never manufacture Garmin points or add minutes to points.
  const mode: Input = source ?? (loadCount >= .9*sample.length && sample.some(a => (a.load ?? 0) > 0) ? 'load' : 'time')
  const calendar = range(end, Math.max(span, 29))
  const start = calendar[0], visibleStart = calendar[calendar.length - span]
  const perDay = new Map<string, Activity[]>()
  let first: string | undefined, last: string | undefined
  let slow = 0, fast = 0, priorMissing = 0, count = 0, included = 0, usable = 0
  const rate = alpha(longTau), shortRate = alpha(shortTau)
  const startDay = ordinal(start)
  const checkFrom = shift(end, 1 - history - 28)
  for (const activity of relevant) {
    const {date} = activity
    if (date >= start) {
      const bucket = perDay.get(date) ?? []
      bucket.push(activity)
      perDay.set(date, bucket)
    }
    const value = dose(activity, mode)
    if (date >= visibleStart) count++
    if (value == null) {
      if (date >= checkFrom) priorMissing++
      continue
    }
    usable++
    if (date >= visibleStart) included++
    if (!first || date < first) first = date
    if (!last || date > last) last = date
    // Carry in every older session with its exact remaining weight on the day before the plot.
    if (date < start) {
      const elapsed = startDay - ordinal(date) - 1
      slow += value * rate * Math.exp(-elapsed / longTau)
      fast += value * shortRate * Math.exp(-elapsed / shortTau)
    }
  }
  const points = calendar.map((date): TrainingPoint => {
    const sessions = perDay.get(date) ?? []
    let amount = 0, missed = 0
    for (const a of sessions) {
      const value = dose(a, mode)
      if (value == null) missed++
      else amount += value
    }
    const previous = slow
    slow += rate * (amount - slow)
    fast += shortRate * (amount - fast)
    const active = first && date >= first
    return {
      date, amount, sessions, missed,
      slow: active ? slow : undefined, fast: active ? fast : undefined,
      previous: first && date > first ? previous : undefined,
      early: !!active && ordinal(date) - ordinal(first!) < longTau,
    }
  })
  const now = points.at(-1)!, then = points.at(-29)!
  const change = now.slow != null && then.slow != null && !then.early && !priorMissing
    ? now.slow - then.slow : undefined
  return {
    points: points.slice(-span), now, first, last, mode, count, included, usable,
    priorMissing, change, loadCount, timeCount, sampleSize: sample.length,
    anyLoad: relevant.some(a => dose(a, 'load') != null),
    anyTime: relevant.some(a => dose(a, 'time') != null),
  }
}
export type Buildup = ReturnType<typeof buildup>

export function oxygenData(days: Day[], end: string, span: number, key: Oxygen) {
  const start = shift(end, 1 - span), d28 = shift(end, -27), d56 = shift(end, -55)
  const valid = days.filter(d => d.date <= end && d[key] != null && Number.isFinite(d[key]) && d[key]! > 0 && d[key]! <= 120)
    .sort((a,b) => a.date.localeCompare(b.date))
    .map(d => ({date: d.date, value: d[key]!}))
  const points = valid.filter(v => v.date >= start)
  const median = (from: string, until: string) => {
    const list = valid.filter(v => v.date >= from && v.date < until).map(v => v.value).sort((a,b) => a-b)
    return {count: list.length, value: list.length >= 3 ? quantile(list, 0.5) : undefined}
  }
  const current = median(d28, shift(end, 1)), prior = median(d56, d28)
  const difference = current.value != null && prior.value != null ? current.value - prior.value : undefined
  return {points, current, prior, difference, start, end, latest: valid.at(-1), key}
}
