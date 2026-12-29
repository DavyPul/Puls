import { shift, type Activity } from '../app/core'
import type { Book } from './book'
import { balance, dayLoad, heavy, plan, type Plan, type State } from './load'
import { full, hrvTrend, reading, window, type Reading, type Vital } from './normal'
import { bedtime, debt, napped, need, slept, type Bedtime } from './sleep'
import { apart, clamp, total } from './stats'

// Recovery: five night signals against your own normal. 75 is an ordinary day
// for you. The weights follow how much each signal says about recovery.
export const weights = { hrv: 0.35, rest: 0.25, sleep: 0.25, breath: 0.1, temp: 0.05 } as const
export type RecoveryKey = keyof typeof weights
export type Part = Reading & { key: RecoveryKey; weight: number; points?: number }
export type Confidence = 'none' | 'low' | 'medium' | 'high'
export function recovery(book: Book, date: string) {
  return book.memo('recovery:' + date, () => {
    const parts = (Object.keys(weights) as RecoveryKey[]).map((key): Part => {
      const r = reading(book, date, key)
      if (r.adverse == null) return { ...r, key, weight: weights[key] }
      const good = -r.adverse
      // Unusually high HRV or very low breathing is not a bonus.
      const step = good > 0 && key !== 'sleep' && key !== 'rest' ? 0 : clamp(good, -3, 1.5)
      return { ...r, key, weight: weights[key], points: Math.round(clamp(75 + 22 * step, 0, 100)) }
    })
    const known = parts.filter(p => p.points != null), weight = total(known.map(p => p.weight))
    const score = known.length >= 3 && weight >= 0.65 ? Math.round(total(known.map(p => p.weight * p.points!)) / weight) : undefined
    const early = known.some(p => p.band!.early)
    const confidence: Confidence = score == null ? 'none' : early ? 'low' : known.length >= 4 ? 'high' : 'medium'
    // How many nights are still needed before the first and the full verdict.
    const nights = book.before(date, window).filter(d => slept(d) && (d.hrv || d.rest)).length
    return { score, parts, confidence, nights, missing: Math.max(0, full - nights) }
  })
}

// Several independent signals drifting the wrong way in the same night can
// precede illness or overload. One odd value alone means little. This is a
// pattern, never a diagnosis.
export type Strain = {
  level: 'unknown' | 'none' | 'raised' | 'high'
  flags: Reading[]
  known: number
  nights: number
  cause?: 'sick' | 'alcohol' | 'travel' | 'heavy' | 'sauna' | 'meal'
}
const watched: Vital[] = ['rest', 'hrv', 'breath', 'temp']
function flagged(book: Book, date: string) {
  const list = watched.map(k => {
    const r = reading(book, date, k)
    return k === 'rest' && r.adverse == null ? reading(book, date, 'sleepHr') : r
  }).filter(r => r.adverse != null)
  return { known: list.length, flags: list.filter(r => r.adverse! > (r.band!.early ? 2 : 1.5)).sort((a, b) => b.adverse! - a.adverse!) }
}
export function strain(book: Book, date: string): Strain {
  return book.memo('strain:' + date, () => {
    const { known, flags } = flagged(book, date)
    if (known < 2) return { level: 'unknown', flags, known, nights: 0 }
    let nights = 0
    for (let d = date; nights < 7 && flagged(book, d).flags.length >= 2; d = shift(d, -1)) nights++
    const worst = flags[0]?.adverse ?? 0
    const level = flags.length >= 3 || (flags.length >= 2 && (worst >= 3 || nights >= 2)) ? 'high'
      : flags.length >= 2 || (worst >= 3 && (flags[0].key === 'rest' || flags[0].key === 'temp')) ? 'raised' : 'none'
    const before = book.day(shift(date, -1)), today = book.day(date)
    const cause = level === 'none' ? undefined
      : today.habits?.sick || before.habits?.sick ? 'sick'
      : before.habits?.alcohol ? 'alcohol'
      : before.habits?.travel ? 'travel'
      : heavy(book, before.date) ? 'heavy'
      : before.habits?.sauna ? 'sauna'
      : before.habits?.meal ? 'meal' : undefined
    return { level, flags, known, nights, cause }
  })
}

export type Reason = { effect: number } & (
  | { code: 'sick' }
  | { code: 'strain'; strain: Strain }
  | { code: 'feeling'; value: number }
  | { code: 'short'; missed: number }
  | { code: 'debt'; minutes: number }
  | { code: 'hrvTrend'; side: 'below' | 'above'; value: number }
  | { code: 'heavy'; activity: Activity }
  | { code: 'loadHigh'; percent: number }
  | { code: 'loadLow'; percent: number }
  | { code: 'streak'; days: number }
  | { code: 'battery'; value: number }
  | { code: 'fresh'; score: number }
  | { code: 'low'; score: number }
)
export type Body = 'fresh' | 'usual' | 'tired' | 'strained' | 'unknown'
// before: nothing done yet. trained: today's work is in. evening: time to wind
// down. night: past midnight and not in bed yet, so there is no night to judge.
export type Moment = 'past' | 'before' | 'trained' | 'evening' | 'night'
export type Verdict = {
  date: string
  state: State | 'unknown'
  body: Body
  score?: number
  confidence: Confidence
  reasons: Reason[]
  strain: Strain
  plan: Plan
  moment: Moment
  // Minutes since midnight when this was asked, only for today.
  clock?: number
  bed?: Bedtime
  nights: number
  missing: number
}
// The single judgement of the day. Every screen and the coach use this one.
// Each reason adds or removes points; the sum decides. Nothing is hidden: the
// app lists every reason that counted.
export function verdict(book: Book, date: string, now?: { today: string; minutes: number }): Verdict {
  const key = 'verdict:' + date + ':' + (now ? now.today + ':' + Math.floor(now.minutes / 10) : '')
  return book.memo(key, () => {
    const day = book.day(date), before = shift(date, -1)
    const r = recovery(book, date), s = strain(book, date), b = balance(book, before)
    const reasons: Reason[] = []
    const sick = day.habits?.sick === true
    if (sick) reasons.push({ code: 'sick', effect: -5 })
    if (s.level === 'high') reasons.push({ code: 'strain', effect: -4, strain: s })
    if (s.level === 'raised') reasons.push({ code: 'strain', effect: -2, strain: s })
    const feeling = day.labCheck ?? (day.feeling ? clamp(Math.round(Math.min(day.feeling.energy, day.feeling.legs, day.feeling.strength) / 2), 1, 5) : undefined)
    if (feeling != null && feeling !== 3)
      reasons.push({ code: 'feeling', value: feeling, effect: { 1: -3, 2: -2, 4: 1, 5: 1 }[feeling as 1 | 2 | 4 | 5] })
    const sleep = slept(day)
    if (sleep != null) {
      const missed = Math.round(need(book, day) - sleep - napped(day))
      if (missed >= 60) reasons.push({ code: 'short', missed, effect: missed >= 120 ? -2 : -1 })
    }
    const owed = debt(book, date)
    if (owed.nights >= 5 && (owed.minutes ?? 0) >= 300) reasons.push({ code: 'debt', minutes: owed.minutes!, effect: -1 })
    const trend = hrvTrend(book, date)
    if (trend.side === 'below') reasons.push({ code: 'hrvTrend', side: 'below', value: trend.value, effect: -1 })
    if (heavy(book, before)) {
      const list = book.on(before).slice().sort((x, y) => y.sec - x.sec)
      reasons.push({ code: 'heavy', activity: list[0], effect: -1 })
    }
    if (b.ratio != null && b.ratio > 1.3) reasons.push({ code: 'loadHigh', percent: Math.round((b.ratio - 1) * 100), effect: b.ratio > 1.6 ? -2 : -1 })
    if (b.ratio != null && b.ratio < 0.7) reasons.push({ code: 'loadLow', percent: Math.round((1 - b.ratio) * 100), effect: 1 })
    if (b.streak >= 6) reasons.push({ code: 'streak', days: b.streak, effect: -1 })
    const wake = reading(book, date, 'wakeBattery')
    if (wake.value != null && (wake.side === 'worse' || wake.value < 35)) reasons.push({ code: 'battery', value: wake.value, effect: -1 })
    if (r.score != null && r.score >= 78 && s.level !== 'raised' && s.level !== 'high') reasons.push({ code: 'fresh', score: r.score, effect: 1 })
    if (r.score != null && r.score < 55 && s.level === 'none') reasons.push({ code: 'low', score: r.score, effect: r.score < 40 ? -3 : -2 })
    reasons.sort((x, y) => Math.abs(y.effect) - Math.abs(x.effect) || x.effect - y.effect)
    const sum = total(reasons.map(x => x.effect))
    const known = r.score != null || sick || feeling != null
    const state: Verdict['state'] = !known ? 'unknown' : sick || sum <= -4 ? 'rest' : sum <= -2 ? 'easy' : sum >= 1 ? 'go' : 'steady'
    const body: Body = sick || s.level === 'high' ? 'strained' : r.score == null ? 'unknown' : r.score >= 78 ? 'fresh' : r.score >= 58 ? 'usual' : 'tired'
    const p = plan(book, date, state === 'unknown' ? 'steady' : state, reasons.some(x => x.code === 'heavy'))
    const early = now?.today === date && now.minutes < 300 && slept(day) == null
    const bed = bedtime(book, early ? before : date)
    let moment: Moment = 'before'
    if (now && now.today !== date) moment = 'past'
    else if (early) moment = 'night'
    else if (now && bed && now.minutes >= 1080 && apart(bed.from, now.minutes) <= 150) moment = 'evening'
    else if (now && now.minutes >= 1260) moment = 'evening'
    else if (dayLoad(book, date).value >= Math.max(20, 0.8 * (p.low || p.high))) moment = 'trained'
    return { date, state, body, score: r.score, confidence: r.confidence, reasons, strain: s, plan: p, moment, bed, clock: now?.today === date ? now.minutes : undefined, nights: r.nights, missing: r.missing }
  })
}
