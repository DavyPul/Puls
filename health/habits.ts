import { type Activity, type Day, type Habit, habitKeys, shift } from '../app/core'
import type { Book } from './book'
import { dayLoad, heavy } from './load'
import { measured, normal, type Vital } from './normal'
import { median, permutation, quantile, survivors, total } from './stats'
import { windowOf } from './sleep'

// What helps you, and what costs you? For each habit: the nights after days
// with it against the nights after days without it. Every night is first
// compared with your own normal at that time, so seasons and fitness changes
// do not pose as an effect. It shows a link, never proof of a cause.
export type Question = Exclude<Habit, 'sick'> | 'caffeine' | 'late' | 'heavy' | 'long' | 'early' | 'active' | 'tense' | 'gymLate'
export const outcomes = ['hrv', 'rest', 'sleep', 'wakeBattery'] as const
export type Outcome = (typeof outcomes)[number]
export type Finding = {
  question: Question
  outcome: Outcome
  yes: number
  no: number
  effect: number
  p: number
  strength: 'clear' | 'possible' | 'none'
}
export const least = 6
const evening = (a: Activity) => {
  const [h, m] = a.clock.split(':').map(Number)
  return h * 60 + m + a.sec / 60 >= 1200
}
type Day2 = { day: Day; next: Day; list: Activity[] }
const automatic: Partial<Record<Question, (x: Day2, book: Book, usual: { steps?: number; stress?: number; start?: number }) => boolean | undefined>> = {
  late: x => (x.list.length ? x.list.some(a => a.sport !== 'Wandelen' && evening(a)) : undefined),
  gymLate: x => (x.list.some(a => a.sport === 'Kracht') ? x.list.some(a => a.sport === 'Kracht' && a.clock >= '18:00') : undefined),
  heavy: (x, book) => (dayLoad(book, x.day.date).value > 0 ? heavy(book, x.day.date) : undefined),
  long: x => (x.list.length ? total(x.list.map(a => a.sec)) >= 5400 : undefined),
  active: (x, _, u) => (x.day.steps == null || !u.steps ? undefined : x.day.steps >= u.steps),
  tense: (x, _, u) => (x.day.stress == null || !u.stress ? undefined : x.day.stress >= u.stress),
  early: (x, _, u) => {
    const w = windowOf(x.next)
    return w && u.start != null ? w[0] <= u.start - 20 : undefined
  },
}
export function findings(book: Book, end: string, days = 180): Finding[] {
  return book.memo('findings:' + end + ':' + days, () => {
    const span = book.span(shift(end, -1), days)
    const rows = span.map((day): Day2 => ({ day, next: book.day(shift(day.date, 1)), list: book.on(day.date) }))
    const usual = {
      steps: quantile(span.map(d => d.steps || undefined), 0.6),
      stress: quantile(span.map(d => d.stress || undefined), 0.7),
      start: median(span.map(d => windowOf(d)?.[0])),
    }
    const questions: Question[] = [...habitKeys.filter((k): k is Exclude<Habit, 'sick'> => k !== 'sick'), 'caffeine', ...(Object.keys(automatic) as Question[])]
    const out: Finding[] = []
    // An illness changes every number, so those nights stay out.
    const usable = rows.filter(x => !x.day.habits?.sick && !x.next.habits?.sick)
    for (const question of questions) {
      const answer = (x: Day2) => question === 'caffeine' ? x.next.journal?.caffeine
        : automatic[question] ? automatic[question]!(x, book, usual) : x.day.habits?.[question as Habit]
      for (const outcome of outcomes) {
        if (question === 'early' && outcome === 'sleep') continue
        const yes: number[] = [], no: number[] = []
        for (const x of usable) {
          const said = answer(x), v = measured(x.next, outcome as Vital)
          if (said == null || v == null) continue
          const band = normal(book, x.next.date, outcome as Vital)
          if (band) (said ? yes : no).push(v - band.mid)
        }
        if (yes.length < least || no.length < least) continue
        out.push({ question, outcome, yes: yes.length, no: no.length, effect: median(yes)! - median(no)!, p: permutation(yes, no), strength: 'none' })
      }
    }
    // Dozens of questions at once always give a few hits by luck. Of the links
    // called clear about one in twenty may be luck, of the possible ones one in five.
    const ps = out.map(f => f.p), clear = survivors(ps, 0.05), possible = survivors(ps, 0.2)
    out.forEach((f, i) => { f.strength = clear[i] ? 'clear' : possible[i] ? 'possible' : 'none' })
    const order = { clear: 0, possible: 1, none: 2 }
    return out.sort((a, b) => order[a.strength] - order[b.strength] || a.p - b.p)
  })
}
// How many answers each habit still needs before it can be compared.
export function progress(book: Book, end: string, days = 180) {
  const span = book.span(end, days)
  return habitKeys.filter(k => k !== 'sick').map(key => {
    const yes = span.filter(d => d.habits?.[key] === true).length, no = span.filter(d => d.habits?.[key] === false).length
    return { key, yes, no, left: Math.max(0, least - yes) + Math.max(0, least - no) }
  })
}
