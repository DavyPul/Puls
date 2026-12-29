import { monday, range, shift, type Day } from './core'
import { stepCount } from './steps'

// A week follows the local calendar. Adding 24 hours would skip or duplicate
// dates at daylight-saving boundaries. The selected day doesn't cut off the week.
export function stepWeek(days: Day[], anchor: string, today: string) {
  const start = monday(anchor)
  const end = shift(start, 6)
  const byDate = new Map(days.map(day => [day.date, day]))
  const rows = range(end, 7).map(date => {
    const day = byDate.get(date) ?? { date }
    const future = date > today
    const steps = !future && stepCount(day.steps) ? day.steps : undefined
    return { day, date, steps, future }
  })
  const values = rows.flatMap(row => row.steps == null ? [] : [row.steps])
  const completed=rows.flatMap(r=>r.date<today&&r.steps!=null?[r.steps]:[])
  const total = values.length ? values.reduce((sum, n) => sum + n, 0) : undefined
  return {
    start, end, rows, total, measured: values.length,
    completed:completed.length,average:completed.length?completed.reduce((x,y)=>x+y,0)/completed.length:undefined,
    missing: rows.filter(r => !r.future && r.steps == null).length,
    canAdvance: end < today,
  }
}

export function changeStepWeek(anchor: string, direction: -1 | 1, today: string) {
  const next = shift(anchor, direction * 7)
  return next > today ? today : next
}

// One contiguous missing span per pass. Live sync already covers today.
// A recorded zero is complete. Remember empty responses to avoid polling them.
export function stepGap(days: Day[], anchor: string, today: string,
  checked: Record<string, number> = {}, now = Date.now()) {
  const { rows } = stepWeek(days, anchor, today)
  const dates: string[] = []
  for (const {date, steps} of rows) {
    if (date < today && steps == null && (checked[date] == null || now - checked[date] >= 86400000))
      dates.push(date)
    else if (dates.length) break
  }
  if (dates.length) return { dates, end: dates.at(-1)! }
}

// Another sync can finish while this one is in flight. Fill only remaining gaps.
export function newStepDays(existing: Day[], dates: string[], incoming: Day[]): Day[] {
  const missing = new Set(dates)
  for (const day of existing) if (stepCount(day.steps)) missing.delete(day.date)
  const days: Day[] = []
  for (const {date,steps} of incoming) {
    if (stepCount(steps) && missing.delete(date)) days.push({date,steps})
  }
  return days
}
