import { type Activity, type Sport, monday, range, shift } from '../app/core'
import type { Book } from './book'
import { clamp, deviation, ewma, mean, median, quantile, real, total } from './stats'

// Training load in Garmin's own points. Garmin leaves it out for some
// activities, so Puls fills the gap from heart rate, then from your own
// rating, then from time, each scaled to your own Garmin points. An estimate
// is always marked as one.
export type LoadSource = 'garmin' | 'heart' | 'effort' | 'time'
export type Load = { value: number; source: LoadSource }
const perMinute: Record<Sport, number> = { Fietsen: 0.9, Hardlopen: 1.6, Wandelen: 0.35, Kracht: 0.6, Zwemmen: 1.2, Overig: 0.7 }

export function heartLimits(book: Book) {
  return book.memo('heartLimits', () => {
    const own = book.zones?.find(z => z.sport === 'RUNNING') ?? book.zones?.find(z => z.sport === 'DEFAULT') ?? book.zones?.[0]
    const seen = quantile(book.data.acts.slice(0, 400).map(a => (a.maxHr && a.maxHr < 230 ? a.maxHr : undefined)), 0.98)
    const quiet = median(book.data.days.slice(-60).map(d => d.rest || undefined))
    return { max: own?.max ?? Math.max(170, seen ?? 185), rest: own?.rest ?? quiet ?? 55, known: own?.max != null || seen != null }
  })
}
// Banister's training impulse: minutes weighted by heart rate reserve.
function impulse(a: Activity, limits: { max: number; rest: number }) {
  if (!a.hr || a.hr < 40 || !(a.sec > 0) || limits.max - limits.rest < 40) return
  const share = clamp((a.hr - limits.rest) / (limits.max - limits.rest), 0, 1)
  return (a.sec / 60) * share * 0.64 * Math.exp(1.92 * share)
}
const points = (a: Activity) => (a.load != null && Number.isFinite(a.load) && a.load >= 0 ? a.load : undefined)
function scales(book: Book) {
  return book.memo('scales', () => {
    const limits = heartLimits(book)
    const known = book.data.acts.filter(a => (points(a) ?? 0) > 0 && a.sec >= 600).slice(0, 300)
    const ratio = (values: (number | undefined)[], least: number) => {
      const xs = real(values)
      return xs.length >= least ? median(xs) : undefined
    }
    const heart = ratio(known.map(a => {
      const t = impulse(a, limits)
      return t && t > 5 ? points(a)! / t : undefined
    }), 3) ?? 1.3
    const effort = ratio(known.map(a => (a.rpe ? points(a)! / ((a.rpe * a.sec) / 60) : undefined)), 5) ?? 0.33
    const time = new Map<Sport, number>()
    for (const sport of new Set(known.map(a => a.sport))) {
      const rate = ratio(known.filter(a => a.sport === sport).map(a => points(a)! / (a.sec / 60)), 5)
      if (rate) time.set(sport, rate)
    }
    return { limits, heart: clamp(heart, 0.4, 4), effort: clamp(effort, 0.1, 1), time }
  })
}
export function loadOf(book: Book, a: Activity): Load {
  const own = points(a)
  if (own != null) return { value: own, source: 'garmin' }
  const s = scales(book), t = impulse(a, s.limits)
  if (t != null) return { value: t * s.heart, source: 'heart' }
  if (a.rpe) return { value: ((a.rpe * a.sec) / 60) * s.effort, source: 'effort' }
  return { value: (Math.max(0, a.sec || 0) / 60) * (s.time.get(a.sport) ?? perMinute[a.sport]), source: 'time' }
}
export function dayLoad(book: Book, date: string) {
  return book.memo('dayLoad:' + date, () => {
    const loads = book.on(date).map(a => loadOf(book, a))
    return { value: total(loads.map(l => l.value)), estimated: loads.some(l => l.source !== 'garmin'), sessions: loads.length }
  })
}
const sumOf = (book: Book, end: string, days: number) => total(range(end, days).map(d => dayLoad(book, d).value))

// Your usual week: the median of up to six earlier 7-day totals. Weeks from
// before your first recorded training do not exist and never count as zero.
export function usualWeek(book: Book, date: string) {
  return book.memo('usualWeek:' + date, () => {
    const first = book.data.acts.at(-1)?.date
    const weeks: number[] = []
    for (let i = 1; i <= 6 && first; i++) {
      const end = shift(date, -7 * i)
      if (shift(end, -6) < first) break
      weeks.push(sumOf(book, end, 7))
    }
    const mid = weeks.length >= 3 ? median(weeks) : undefined
    return { weeks: weeks.length, value: mid && mid > 0 ? mid : undefined }
  })
}
export function balance(book: Book, date: string) {
  return book.memo('balance:' + date, () => {
    const days = range(date, 7).map(d => ({ date: d, ...dayLoad(book, d) }))
    const week = total(days.map(d => d.value))
    const usual = usualWeek(book, date)
    const spreadOut = deviation(days.map(d => d.value)), average = week / 7
    const monotony = days.filter(d => d.value > 0).length >= 4 && spreadOut ? average / spreadOut : undefined
    let streak = 0
    for (let d = shift(date, -1); streak < 30 && dayLoad(book, d).value >= Math.max(15, (usual.value ?? 210) / 14); d = shift(d, -1)) streak++
    return {
      days, week, usual: usual.value, weeks: usual.weeks,
      ratio: usual.value ? week / usual.value : undefined,
      side: !usual.value ? 'unknown' as const : week > 1.3 * usual.value ? 'high' as const : week < 0.7 * usual.value ? 'low' as const : 'usual' as const,
      monotony, streak, estimated: days.some(d => d.estimated && d.value > 0),
    }
  })
}
// Heavy for you: over two hours, or among the hardest quarter of your own
// training days in the last eight weeks.
export function heavy(book: Book, date: string) {
  const { value } = dayLoad(book, date)
  if (!value) return false
  if (total(book.on(date).filter(a => a.sport !== 'Wandelen').map(a => a.sec)) >= 7200) return true
  const past = range(shift(date, -1), 56).map(d => dayLoad(book, d).value).filter(v => v > 0)
  return past.length >= 8 && value >= quantile(past, 0.75)!
}
// Calendar weeks from Monday to Sunday, or blocks of seven days that end on the
// chosen day. The second kind compares fairly while a week is still running.
export function weeks(book: Book, end: string, count: number, moving = false) {
  const start = moving ? shift(end, -6) : monday(end)
  return Array.from({ length: count }, (_, i) => {
    const from = shift(start, -7 * (count - 1 - i)), to = shift(from, 6)
    const list = book.sessions(from, to)
    return {
      from, to, now: i === count - 1, sessions: list,
      load: total(range(to, 7).map(d => dayLoad(book, d).value)),
      sec: total(list.map(a => a.sec)), km: total(list.map(a => a.km)), climb: total(list.map(a => a.climb)),
    }
  })
}
// Fitness reacts slowly (42 days), fatigue quickly (7 days). Form is the gap.
export function condition(book: Book, end: string, span: number) {
  return book.memo('condition:' + end + ':' + span, () => {
    const first = book.data.acts.at(-1)?.date
    if (!first || first > end) return { points: [], early: true }
    const age = Math.round((Date.parse(end) - Date.parse(first)) / 864e5) + 1
    const dates = range(end, Math.min(age, span + 210))
    const loads = dates.map(d => dayLoad(book, d).value)
    const fitness = ewma(loads, 42), fatigue = ewma(loads, 7)
    return {
      early: age < 42, age,
      points: dates.map((date, i) => ({ date, load: loads[i], fitness: fitness[i], fatigue: fatigue[i], form: fitness[i] - fatigue[i] })).slice(-span),
    }
  })
}
// Time per intensity over the last weeks, only from activities with zones.
export function intensity(book: Book, end: string, days = 28, sport?: Sport) {
  const list = book.sessions(shift(end, 1 - days), end).filter(a => (!sport || a.sport === sport) && a.sec > 0 && a.sport !== 'Kracht')
  const zoned = list.filter(a => a.zones?.length === 5 && total(a.zones) > 0)
  const zones = [0, 1, 2, 3, 4].map(i => total(zoned.map(a => a.zones![i])) / 60)
  const all = total(zones)
  return {
    zones, minutes: all, sessions: list.length, known: zoned.length,
    low: all ? (zones[0] + zones[1]) / all : undefined,
    mid: all ? zones[2] / all : undefined,
    high: all ? (zones[3] + zones[4]) / all : undefined,
  }
}

export type State = 'go' | 'steady' | 'easy' | 'rest'
export type Suggestion = { sport: Sport; low: number; high: number; rate: number }
export type Plan = {
  low: number
  high: number
  done: number
  // The week would already be complete without training today.
  full: boolean
  basis: 'week' | 'sessions' | 'none'
  sports: Suggestion[]
}
const step = (minutes: number) => Math.round(minutes / 5) * 5
// How much load fits today. Starts from your own usual week and what the last
// six days already took, never from a generic schedule. One day never goes far
// beyond your own hardest recent days, because sudden jumps cause trouble.
// `short`: yesterday was heavy for you, so an ordinary day stays below average.
export function plan(book: Book, date: string, state: State, short = false): Plan {
  const before = total(range(shift(date, -1), 6).map(d => dayLoad(book, d).value))
  const done = dayLoad(book, date).value
  const usual = usualWeek(book, date).value
  const past = range(shift(date, -1), 56).map(d => dayLoad(book, d).value).filter(v => v > 0)
  const typical = past.length >= 5 ? median(past)! : undefined
  const cap = past.length >= 5 ? 1.15 * quantile(past, 0.9)! : 120
  const light = typical ? 0.5 * typical : 30
  let aim = 0, basis: Plan['basis'] = 'none'
  if (usual) {
    basis = 'week'
    aim = { go: 1.1, steady: 0.97, easy: 0.85, rest: 0 }[state] * usual - before
    // A good day may be harder than usual, an ordinary day stays ordinary.
    if (state === 'steady' && typical) aim = Math.min(aim, (short ? 0.75 : 1.25) * typical)
    // Fresh, but the week is already full: something short still fits.
    if (state === 'go' && aim < light && before < 1.35 * usual) aim = light
  } else if (typical) {
    basis = 'sessions'
    aim = { go: 1.1, steady: short ? 0.6 : 0.85, easy: 0.4, rest: 0 }[state] * typical
  }
  aim = clamp(aim, 0, state === 'easy' ? Math.min(cap, light) : cap)
  if (aim < 10) aim = 0
  const near = (v: number) => (v >= 60 ? Math.round(v / 10) * 10 : Math.round(v / 5) * 5)
  const low = state === 'easy' ? 0 : near(aim * 0.75), high = near(Math.min(cap, aim * 1.15))
  return { low, high, done: Math.round(done), full: basis !== 'none' && high === 0, basis,
    sports: high > 0 ? suggestions(book, date, state, low, high) : [] }
}
function suggestions(book: Book, date: string, state: State, low: number, high: number): Suggestion[] {
  const recent = book.sessions(shift(date, -56), shift(date, -1)).filter(a => a.sec >= 900 && a.sport !== 'Kracht' && a.sport !== 'Overig')
  const groups = new Map<Sport, Activity[]>()
  for (const a of recent) groups.set(a.sport, [...(groups.get(a.sport) ?? []), a])
  return [...groups].sort((a, b) => b[1].length - a[1].length).filter(([, list]) => list.length >= 2).slice(0, 3).flatMap(([sport, list]) => {
    const rates = list.map(a => loadOf(book, a).value / (a.sec / 60)).filter(r => r > 0.05)
    // A quiet session costs less per minute than an average one.
    const rate = quantile(rates, state === 'go' ? 0.5 : 0.3)
    if (!rate) return []
    const longest = (1.1 * Math.max(...list.map(a => a.sec))) / 60
    const to = step(Math.min(longest, high / rate)), from = Math.min(step(low / rate), Math.max(0, to - 5))
    return to >= 10 ? [{ sport, low: from < 15 ? 0 : from, high: to, rate }] : []
  })
}
// WHO guidance counts 150 to 300 moderate minutes a week, with vigorous
// minutes counting double, plus strength work on two days or more.
export function activeWeek(book: Book, end: string, strength: (a: Activity) => boolean) {
  const days = book.span(end, 7)
  const measuredDays = days.filter(d => d.moderate != null || d.vigorous != null || d.active != null)
  const minutes = measuredDays.map(d => (d.moderate != null || d.vigorous != null ? (d.moderate ?? 0) + 2 * (d.vigorous ?? 0) : d.active ?? 0))
  const gym = new Set(book.sessions(days[0].date, end).filter(strength).map(a => a.date)).size
  return { minutes: minutes.length ? total(minutes) : undefined, days: measuredDays.length, strength: gym,
    steps: mean(days.map(d => (d.steps && d.date < end ? d.steps : undefined))) }
}
