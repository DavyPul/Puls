import { type Day, dt, shift } from '../app/core'
import type { Book } from './book'
import { measured } from './normal'
import { apart, clamp, clock, mean, median, real, total, wrap } from './stats'

const minute = (v?: number) => v != null && Number.isFinite(v) && v >= 0 && v < 1440
export const slept = (d: Day) => measured(d, 'sleep')
export const napped = (d: Day) => d.loggedNap ?? d.napMinutes ?? 0
// Garmin adjusts the need for each night. Without it your own goal applies.
export function need(book: Book, d: Day) {
  return d.sleepNeed != null && d.sleepNeed >= 240 && d.sleepNeed <= 900 ? d.sleepNeed : Math.round(book.pref.sleep * 60)
}
// What you still miss over a week: need minus sleep and naps. A long night
// pays back, but you cannot save up more than you owe.
export function debt(book: Book, date: string, nights = 7) {
  const days = book.span(date, nights).filter(d => slept(d))
  const owed = days.reduce((s, d) => Math.max(0, s + need(book, d) - slept(d)! - napped(d)), 0)
  return { nights: days.length, minutes: days.length ? Math.round(owed) : undefined }
}
type Window = [start: number, end: number]
// Sleep window in minutes since midnight of the morning it ended.
export function windowOf(d: Day): Window | undefined {
  if (!minute(d.sleepStart) || !minute(d.sleepEnd)) return
  const length = wrap(d.sleepEnd! - d.sleepStart!)
  return length >= 60 && length <= 1080 ? [d.sleepEnd! - length, d.sleepEnd!] : undefined
}
// Sleep Regularity Index: how likely you are asleep (or awake) at the same
// minute on two days in a row. 100 is identical, 0 is random.
export function regularity(book: Book, date: string, nights = 14) {
  return book.memo('regularity:' + date + ':' + nights, () => {
    const days = book.span(date, nights)
    let same = 0, pairs = 0
    for (let i = 1; i < days.length; i++) {
      const a = windowOf(days[i - 1]), b = windowOf(days[i])
      if (!a || !b) continue
      const both = Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0]))
      const either = a[1] - a[0] + (b[1] - b[0]) - both
      same += 1440 - (either - both)
      pairs++
    }
    const starts = clock(days.map(d => (windowOf(d) ? d.sleepStart : undefined)))
    const ends = clock(days.map(d => (windowOf(d) ? d.sleepEnd : undefined)))
    return { pairs, index: pairs >= 5 ? Math.round((200 * same) / (pairs * 1440) - 100) : undefined, starts, ends }
  })
}
// Weekend against working days: the jet lag you give yourself.
export function weekendShift(book: Book, date: string) {
  const days = book.span(date, 28)
  const free = (d: Day) => [0, 6].includes(dt(d.date).getDay())
  const middle = (d: Day) => {
    const w = windowOf(d)
    return w && wrap((w[0] + w[1]) / 2)
  }
  const off = clock(days.filter(free).map(middle)), work = clock(days.filter(d => !free(d)).map(middle))
  return off && work && off.n >= 3 && work.n >= 6 ? Math.round(apart(off.center, work.center)) : undefined
}
export type Bedtime = {
  from: number
  to: number
  wake: number
  minutes: number
  // Extra time to catch up, on top of the normal need.
  extra: number
  source: 'own' | 'garmin' | 'usual'
}
// Tonight: count back from when you get up. One rule for every screen.
export function bedtime(book: Book, date: string): Bedtime | undefined {
  const day = book.day(date), history = book.span(date, 28)
  const set = history.findLast(d => minute(d.goalWake))?.goalWake
  const tomorrow = dt(shift(date, 1)).getDay()
  const weekend = tomorrow === 0 || tomorrow === 6
  const group = history.filter(d => {
    const n = dt(d.date).getDay()
    return (n === 0 || n === 6) === weekend
  })
  const usual = clock((group.filter(d => minute(d.sleepEnd)).length >= 3 ? group : history).map(d => (windowOf(d) ? d.sleepEnd : undefined)))
  if (set == null && day.bedFrom != null && day.bedTo != null && day.nextNeed) {
    const from = day.bedFrom, to = day.bedTo
    return { from, to, minutes: Math.round(day.nextNeed), wake: wrap(to + day.nextNeed), extra: 0, source: 'garmin' }
  }
  const wake = set ?? (usual && usual.n >= 3 ? Math.round(usual.center / 5) * 5 : undefined)
  if (wake == null) return
  const base = day.nextNeed ?? need(book, day)
  const owed = debt(book, date).minutes ?? 0
  const extra = day.nextNeed ? 0 : clamp(Math.round(owed / 4 / 5) * 5, 0, 45)
  const nights = history.filter(d => slept(d) && d.awake != null && d.awake >= 0 && d.awake < 240)
  // Lying awake counts as time in bed, not as sleep.
  const awake = nights.length >= 3 ? Math.round(median(nights.map(d => d.awake))!) : 15
  const minutes = Math.round(base + extra)
  const to = wrap(Math.round((wake - minutes - awake) / 5) * 5)
  return { from: wrap(to - 30), to, wake: wrap(wake), minutes, extra, source: set != null ? 'own' : 'usual' }
}
export type Stage = 'deep' | 'light' | 'rem' | 'awake'
export function stages(book: Book, date: string) {
  const d = book.day(date), all = total([d.deep, d.light, d.rem])
  const past = book.before(date, 28).filter(x => x.deep != null && x.rem != null && slept(x))
  return (['deep', 'rem', 'light', 'awake'] as const).map(key => ({
    key, minutes: d[key],
    share: key === 'awake' || !all || d[key] == null ? undefined : d[key]! / all,
    usual: past.length >= 7 ? median(past.map(x => x[key])) : undefined,
  }))
}
export function week(book: Book, date: string) {
  const days = book.span(date, 7), nights = days.filter(d => slept(d))
  return { days, nights: nights.length, average: mean(nights.map(slept)), met: nights.filter(d => slept(d)! + napped(d) >= need(book, d) - 15).length,
    score: mean(real(nights.map(d => d.score))) }
}
