import type { Activity, Day } from '../app/core'
import { batteryPoint, fromSummary } from '../app/body-battery'
import type { Book } from './book'
import { apart, clamp, median, quantile, wrap } from './stats'
import { bedtime, windowOf } from './sleep'
import { shift } from '../app/core'
import { localMinute } from '../app/sleep-timeline'

export type Point = { t: number; v: number }
// The day curve has one average per ten minutes. Gaps stay gaps. The last
// measurement replaces the average it belongs to, so the end of the line and
// the number on the dial agree.
export function curve(d: Day): Point[] {
  const list = d.energy ?? [], width = list.length ? 1440 / list.length : 10
  const points = list.flatMap((v, i) => (v == null ? [] : [{ t: i * width, v }])), last = points.at(-1), newest = batteryPoint(d)
  if (last && newest) {
    const t = Math.floor(localMinute(newest.at))
    if (t >= last.t && t < last.t + width) points[points.length - 1] = { t, v: newest.value }
  }
  return points
}
const at = (d: Day, minutes: number) => {
  const points = curve(d)
  let best: Point | undefined
  for (const p of points) if (Math.abs(p.t - minutes) <= 30 && (!best || Math.abs(p.t - minutes) < Math.abs(best.t - minutes))) best = p
  return best?.v
}
export function current(d: Day) {
  const value = d.battery ?? curve(d).at(-1)?.v ?? d.wakeBattery
  if (value == null) return
  const point = batteryPoint(d)
  return { value, wake: d.wakeBattery, summary: fromSummary(d), at: fromSummary(d) ? d.batterySummary?.receivedAt : point?.at,
    since: d.wakeBattery == null || d.battery == null ? undefined : value - d.wakeBattery }
}
// Points gained during the night that ended on this day.
export function charged(book: Book, date: string) {
  const d = book.day(date)
  const nights = d.batteryEvents?.filter(e => e.kind === 'SLEEP' && e.impact > 0) ?? []
  if (nights.length) return Math.max(...nights.map(e => e.impact))
  const w = windowOf(d)
  if (w && d.wakeBattery != null) {
    const start = w[0] < 0 ? at(book.day(shift(date, -1)), w[0] + 1440) : at(d, w[0])
    if (start != null && d.wakeBattery >= start) return d.wakeBattery - start
  }
  return d.charged
}
export function costOf(book: Book, a: Activity) {
  const event = book.day(a.date).batteryEvents?.find(e => e.kind === 'ACTIVITY' && e.activity && e.activity === a.garminId)
  return event?.impact ?? a.batteryChange
}
export function costs(book: Book, date: string, count = 6) {
  return book.sessions(shift(date, -27), date).reverse().flatMap(a => {
    const cost = costOf(book, a)
    return cost == null || cost >= 0 ? [] : [{ activity: a, cost: -cost }]
  }).slice(0, count)
}
export const naps = (d: Day) => d.batteryEvents?.filter(e => e.kind === 'NAP' && e.impact > 0) ?? []

// Where an ordinary day would end, from how fast your own waking hours drain.
export function forecast(book: Book, date: string, now: number) {
  const value = current(book.day(date))?.value
  const bed = bedtime(book, date)
  const rates = book.before(date, 28).flatMap(d => {
    const w = windowOf(d)
    return d.drained && w ? [d.drained / ((1440 - (w[1] - w[0])) / 60)] : []
  })
  if (value == null || !bed || rates.length < 7) return
  const hours = apart(bed.to, wrap(now)) / 60
  if (hours <= 0.5 || hours > 18) return
  const left = (rate: number) => clamp(Math.round(value - rate * hours), 5, 100)
  return { at: bed.to, value: left(median(rates)!), low: left(quantile(rates, 0.75)!), high: left(quantile(rates, 0.25)!) }
}
