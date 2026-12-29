import { shift } from '../app/core'
import type { Book } from './book'
import { bandOf, direction, measured, rolling, window, type Vital } from './normal'
import { deviation, line, mean, real } from './stats'

export type Trend = {
  key: Vital
  points: { date: string; raw?: number; value?: number }[]
  n: number
  mean?: number
  previous?: number
  change?: number
  // Larger than what chance alone would give.
  clear: boolean
  good?: boolean
  band?: ReturnType<typeof bandOf>
}
// One period against the period right before it. Neighbouring days look alike,
// so the margin counts fewer independent days than there are measurements.
export function trend(book: Book, key: Vital, end: string, days: number): Trend {
  return book.memo('trend:' + key + ':' + end + ':' + days, () => {
    const all = rolling(book, end, days, key)
    const now = real(all.map(p => p.raw))
    const before = book.span(shift(end, -days), days).flatMap(d => measured(d, key) ?? [])
    // With a short history the line starts at the first measurement, two weeks
    // at least, instead of as a dot at the far end of an empty year.
    const first = all.findIndex(p => p.raw != null)
    const points = first > 0 && !before.length ? all.slice(Math.max(0, Math.min(first, all.length - 14))) : all
    const a = mean(now), b = mean(before)
    const enough = now.length >= Math.max(5, days * 0.25) && before.length >= Math.max(5, days * 0.25)
    const change = enough ? a! - b! : undefined
    const margin = enough ? 2 * Math.sqrt(3 * ((deviation(now) ?? 0) ** 2 / now.length + (deviation(before) ?? 0) ** 2 / before.length)) : Infinity
    const clear = change != null && Math.abs(change) > margin && Math.abs(change) > 1e-9
    const sign = direction(key)
    return {
      key, points, n: now.length, mean: a, previous: enough ? b : undefined, change, clear,
      good: clear && sign ? change! * sign > 0 : undefined,
      band: bandOf(book.before(shift(end, -days + 1), Math.max(window, 56)).flatMap(d => measured(d, key) ?? []), key)
        ?? bandOf(now, key),
    }
  })
}
// Weigh-ins are irregular: smooth over real days between them.
export function weight(book: Book, end: string, days = 90) {
  const list = book.span(end, days + 30).flatMap(d => (d.weightKg ? [{ date: d.date, kg: d.weightKg }] : []))
  let smooth: number | undefined, last = ''
  const points = list.map(({ date, kg }) => {
    const gap = last ? (Date.parse(date) - Date.parse(last)) / 864e5 : 0
    smooth = smooth == null ? kg : smooth + (1 - Math.exp(-gap / 7)) * (kg - smooth)
    last = date
    return { date, kg, trend: smooth }
  })
  const recent = points.filter(p => p.date > shift(end, -28))
  const span = recent.length ? (Date.parse(recent.at(-1)!.date) - Date.parse(recent[0].date)) / 864e5 : 0
  const fit = recent.length >= 4 && span >= 10 ? line(recent.map(p => [(Date.parse(p.date) - Date.parse(end)) / 6048e5, p.kg] as const)) : undefined
  return { points: points.filter(p => p.date > shift(end, -days)), latest: points.at(-1),
    perWeek: fit && Math.abs(fit.slope) > 2 * fit.error ? fit.slope : fit ? 0 : undefined }
}
