import {locale} from './locale'
import { dt, monday, shift, type Activity } from './core'

export type CalendarMetric = 'time' | 'count'
export type CalendarDay = {
  date: string
  sessions: Activity[]
  seconds: number
  missing: number
}

const months=Array.from({length:12},(_,i)=>new Date(2024,i,1).toLocaleDateString(locale,{month:'short'}).replace('.',''))

// The input is the same selection of sessions OR multisport legs as the activity list.
export function calendarData(activities: Activity[], until: string, year = '') {
  const start = year === '4w' ? shift(until,-27) : year === 'month' ? until.slice(0,8)+'01' : year === '16w' ? shift(monday(until), -15*7) : year ? year + '-01-01' : shift(until, -364)
  const end = /^\d{4}$/.test(year) && year < until.slice(0, 4) ? year + '-12-31' : until
  const byDate = new Map<string, CalendarDay>()
  let total = 0, missing = 0
  for (const a of activities) {
    if (a.date < start || a.date > end) continue
    const day: CalendarDay = byDate.get(a.date) ?? { date: a.date, sessions: [], seconds: 0, missing: 0 }
    day.sessions.push(a)
    if (a.sec > 0 && Number.isFinite(a.sec)) {
      day.seconds += a.sec
      total += a.sec
    } else {
      day.missing++
      missing++
    }
    byDate.set(a.date, day)
  }

  // Local calendar arithmetic keeps Monday at the top even when the clock changes.
  const days: CalendarDay[] = []
  const offset = (dt(start).getDay() + 6) % 7
  const ticks: { column: number; month: string }[] = []
  for (let date = start; date <= end; date = shift(date, 1)) {
    if (date === start || date.endsWith('-01')) {
      const column = Math.floor((days.length + offset) / 7)
      const month = months[Number(date.slice(5, 7)) - 1]
      // Avoid two labels on top of each other at the beginning of a rolling year.
      if (column < 3) ticks.pop()
      ticks.push({ column, month })
    }
    days.push(byDate.get(date) ?? { date, sessions: [], seconds: 0, missing: 0 })
  }
  const weeks = Math.ceil((offset + days.length) / 7)
  return { start, end, days, offset, ticks, weeks, active: byDate.size, total, missing }
}

export function intensity(day: CalendarDay, metric: CalendarMetric) {
  if (metric === 'count') return Math.min(day.sessions.length, 4)
  if (!day.seconds) return day.missing ? 'unknown' : 0
  if (day.seconds < 30 * 60) return 1
  if (day.seconds < 60 * 60) return 2
  if (day.seconds < 120 * 60) return 3
  return 4
}

