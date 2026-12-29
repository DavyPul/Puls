import { shift } from '../app/core'
import type { Book } from './book'
import { charged, current } from './energy'
import { findings } from './habits'
import { balance, dayLoad, intensity, loadOf, weeks } from './load'
import { hrvTrend, normal, reading, type Vital } from './normal'
import { outlook, threshold } from './running'
import { bedtime, debt, need, regularity, slept } from './sleep'
import { recovery, verdict } from './verdict'
import { weight } from './trends'

const r = (v: number | undefined, digits = 0) => (v == null || !Number.isFinite(v) ? undefined : Number(v.toFixed(digits)))
// Everything a coach needs for one day, small enough to read in one go. Plain
// numbers with units in the names, no names, places, notes or routes.
export function summary(book: Book, date: string, now?: { today: string; minutes: number }) {
  const v = verdict(book, date, now), d = book.day(date), b = balance(book, date), trend = hrvTrend(book, date), reg = regularity(book, date), bed = bedtime(book, date), mix = intensity(book, date), kg = weight(book, date), goal = book.pref.goal
  const keys: Vital[] = ['sleep', 'hrv', 'rest', 'breath', 'temp', 'ox', 'sleepStress', 'wakeBattery', 'stress']
  return {
    date, clock: now ? Math.floor(now.minutes / 60) + ':' + String(now.minutes % 60).padStart(2, '0') : undefined,
    verdict: { state: v.state, body: v.body, recovery_score_75_is_normal: v.score, confidence: v.confidence, reasons: v.reasons.map(x => ({ code: x.code, effect: x.effect, ...('percent' in x ? { percent: x.percent } : {}), ...('missed' in x ? { minutes: x.missed } : {}), ...('minutes' in x ? { minutes: x.minutes } : {}), ...('days' in x ? { days: x.days } : {}) })),
      strain: v.strain.level, strain_signals: v.strain.flags.map(f => f.key), possible_cause: v.strain.cause, nights_in_baseline: v.nights },
    last_night: Object.fromEntries(keys.map(k => { const x = reading(book, date, k); return [k, x.value == null ? undefined : { value: r(x.value, 1), usual_from: r(x.band?.low, 1), usual_to: r(x.band?.high, 1), side: x.side }] })),
    sleep: { minutes: slept(d), need_minutes: need(book, d), debt_7_nights_minutes: debt(book, date).minutes, regularity_0_100: reg.index, deep_minutes: r(d.deep), rem_minutes: r(d.rem), awake_minutes: r(d.awake), tonight: bed && { lights_out_minutes_after_midnight: bed.to, wake: bed.wake, sleep_minutes: bed.minutes } },
    hrv_week: trend.side && { average_ms: r(trend.value), usual_from: r(trend.low), usual_to: r(trend.high), side: trend.side },
    body_battery: { now: current(d)?.value, at_wake: d.wakeBattery, gained_overnight: charged(book, date) },
    load: { last_7_days: r(b.week), usual_week: r(b.usual), today_done: v.plan.done, fits_today: [v.plan.low, v.plan.high], days_in_a_row: b.streak, monotony: r(b.monotony, 1), easy_share: r(mix.low, 2), hard_share: r(mix.high, 2), weeks: weeks(book, date, 8).map(w => ({ from: w.from, load: r(w.load), hours: r(w.sec / 3600, 1), km: r(w.km) })) },
    goal: goal && (o => ({ km: goal.km, target_seconds: goal.sec, race_date: goal.date, estimate_seconds: r(o.time), estimate_from: o.basis, weekly_run_km: r(o.weekly, 1), longest_run_30_days_km: r(o.longest, 1) }))(outlook(book, date, goal)),
    threshold_power_watts: threshold(book, date)?.watts, vo2max: r(book.data.days.findLast(x => x.vo2General && x.date <= date)?.vo2General, 1),
    weight_kg: r(kg.latest?.kg, 1), weight_kg_per_week: r(kg.perWeek, 2),
    diary: { today: d.habits, yesterday: book.day(shift(date, -1)).habits, feeling_1_to_5: d.labCheck },
    last_14_days: book.span(date, 14).map(x => ({ d: x.date.slice(5), sleep: slept(x), hrv: x.hrv, rest: x.rest, score: recovery(book, x.date).score, load: r(dayLoad(book, x.date).value), steps: x.steps, feeling: x.labCheck })),
    last_trainings: book.sessions(shift(date, -20), date).reverse().slice(0, 12).map(a => ({ d: a.date.slice(5), sport: a.sport, minutes: r(a.sec / 60), km: r(a.km, 1), hr: r(a.hr), load: r(loadOf(book, a).value), effort_1_10: a.rpe, effect: a.effect })),
    what_works: findings(book, date).filter(f => f.strength !== 'none').slice(0, 8).map(f => ({ habit: f.question, changes: f.outcome, by: r(f.effect, 1), nights_with: f.yes, nights_without: f.no, certainty: f.strength })),
    usual_sleep_minutes: r(normal(book, date, 'sleep')?.mid),
  }
}
export function prompt(book: Book, date: string, now: { today: string; minutes: number }, question: string, language: string, before: { q: string; a: string }[] = []) {
  return [
    'You are the coach inside Puls, a personal health and training dashboard. Answer in ' + language + '.',
    'Use only the measurements below, which belong to the person who asks. Compare with their own usual values, never with other people. Say what the numbers show, what it means for today and what to do, in that order.',
    'Write for a phone: at most 120 words, short plain sentences, no headings, no tables, at most four short bullets. Name the two or three numbers that matter and give them units. Times are minutes after midnight in the data; write them as clock times.',
    'Never diagnose. If several night signals are off, advise rest and, when they feel ill, contacting a doctor. Say so when data is missing or the baseline is still short. Follow the verdict in the data; if you see a reason to differ, explain it.',
    'Data (JSON):', JSON.stringify(summary(book, date, now)),
    ...before.slice(-3).flatMap(x => ['Earlier question: ' + x.q, 'Your answer: ' + x.a]),
    'Question: ' + question,
  ].join('\n')
}
