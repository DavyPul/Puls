import type { Activity, Data, Day } from './core'
import { localStamp, minuteMs, validInstant } from './sleep-timeline'

// Local clock minutes make the graph independent of the browser's current zone.
// Keep the offset to distinguish the two occurrences of 02:00 in October.
export type StepInterval = [minute: number, duration: number, steps: number, offset: number]
export type StepCheck = [at: number, total: number, offset: number]
export const maxIntervals = 3000
const hourMs = 60 * minuteMs

export function stepCount(n: unknown): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= 1_000_000
}

export function validInterval([m, span, count, offset]: StepInterval) {
  return Number.isInteger(m) && m >= 0 && m < 1440 &&
    Number.isInteger(span) && span > 0 && m % 60 + span <= 60 &&
    stepCount(count) && Number.isInteger(offset) && offset >= -720 && offset <= 840
}

// An aggregate crossing a clock hour has no known split. Never prorate it.
export function timedSteps(start: number, end: number, count: number, offset?: number) {
  if (!validInstant(start) || !validInstant(end) || start % minuteMs || end % minuteMs ||
    end <= start || end - start > hourMs || !stepCount(count) ||
    (offset != null && (!Number.isInteger(offset) || offset < -720 || offset > 840))) return
  const wall = localStamp(start, offset)
  const date = wall.slice(0, 10)
  const minute = Number(wall.slice(11, 13)) * 60 + Number(wall.slice(14, 16))
  const zone = offset ?? (Date.parse(date + 'T' + wall.slice(11,16) + ':00Z') - start) / minuteMs
  const interval: StepInterval = [minute, (end - start) / minuteMs, count, zone]
  if (validInterval(interval)) return { date, interval }
}

const intervalKey = (p: StepInterval) => p[0] + '/' + p[1] + '/' + p[3]
export function mergeIntervals(a: StepInterval[], b: StepInterval[], base?: StepInterval[]) {
  const values = new Map<string, StepInterval>()
  const before = base && new Map(base.map(p => [intervalKey(p), p[2]]))
  for (const list of [a, b]) for (const p of list) {
    if (!validInterval(p)) continue
    const key = intervalKey(p)
    if (list === b && values.has(key) && before?.get(key) === p[2]) continue
    values.set(key, p)
  }
  return [...values.values()].sort((x, y) => x[1] - y[1] || x[0] - y[0] || y[3] - x[3])
    .slice(0, maxIntervals)
}

export function mergeChecks(a: StepCheck[], b: StepCheck[]) {
  const latest = new Map<number, StepCheck>()
  for (const list of [a, b]) for (const point of list) {
    const key = Math.floor(point[0] / minuteMs)
    if ((latest.get(key)?.[0] ?? 0) <= point[0]) latest.set(key, point)
  }
  return [...latest.values()].sort((x, y) => x[0] - y[0]).slice(-1500)
}

// Save the observed counter only for today and only after a real Garmin read.
// An observation is not the time at which those steps were taken.
export function observeSteps(data: Data, now: Date): Data {
  const at = now.getTime(), offset = -now.getTimezoneOffset()
  const date = localStamp(at, offset).slice(0, 10)
  return { ...data, days: data.days.map((d): Day => d.date === date && stepCount(d.steps)
    ? { ...d, stepChecks: mergeChecks(d.stepChecks ?? [], [[at, d.steps, offset]]) } : d) }
}

export type StepHour = {
  count?: number
  minutes: number
  intervals: StepInterval[]
  from?: number
  until?: number
  repeated?: boolean
}
function hours(): StepHour[] {
  return Array.from({ length: 24 }, () => ({ minutes: 0, intervals: [] }))
}

// Maximise actual time covered. A complete set of minute readings can replace
// a quarter-hour, but a single minute cannot erase or duplicate the other 14.
function covering(rows: StepInterval[]) {
  const starts: StepInterval[][] = Array.from({ length: 60 }, () => [])
  for (const row of rows) starts[row[0] % 60].push(row)
  const scores = Array<number>(61).fill(0)
  const chosen: (StepInterval | undefined)[] = []
  for (let m = 59; m >= 0; m--) {
    scores[m] = scores[m + 1]
    for (const row of starts[m]) {
      const score = row[1] * 100 + 1 + scores[m + row[1]]
      if (score > scores[m]) {
        scores[m] = score
        chosen[m] = row
      }
    }
  }
  const result: StepInterval[] = []
  for (let m = 0; m < 60;) {
    const row = chosen[m]
    if (row) result.push(row)
    m += row?.[1] ?? 1
  }
  return result
}

export function intervalHours(rows: StepInterval[]) {
  const result = hours(), groups = new Map<number, StepInterval[]>()
  for (const row of rows) {
    if (!validInterval(row)) continue
    const key = Math.floor(row[0] / 60) * 2000 + row[3]
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(row)
  }
  for (const group of groups.values()) {
    const hour = result[Math.floor(group[0][0] / 60)]
    if (hour.count != null) hour.repeated = true
    for (const row of covering(group)) {
      hour.count = (hour.count ?? 0) + row[2]
      hour.minutes += row[1]
      hour.intervals.push(row)
    }
  }
  return result
}

// Treat observations as a separate fallback. Do not book the first daily total,
// a midnight reset, a counter correction or a gap spanning hours to a single bar.
export function checkHours(checks: StepCheck[], date: string) {
  const result = hours()
  const groups = new Map<number, StepCheck[]>()
  for (const row of mergeChecks([], checks)) {
    const [at, total, offset] = row
    if (!validInstant(at) || !stepCount(total) || localStamp(at, offset).slice(0,10) !== date) continue
    const key = Math.floor((at + offset * minuteMs) / hourMs) * 2000 + offset
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(row)
  }
  for (const group of groups.values()) {
    if (group.length < 2 || group.some((row, i) => i && row[1] < group[i-1][1])) continue
    const [start, before, zone] = group[0], [end, after] = group.at(-1)!
    const hour = result[new Date(start + zone * minuteMs).getUTCHours()]
    if (hour.count != null) hour.repeated = true
    hour.from = new Date(start + zone * minuteMs).getUTCMinutes()
    hour.until = new Date(end + zone * minuteMs).getUTCMinutes()
    hour.count = (hour.count ?? 0) + after - before
    hour.minutes += hour.until - hour.from
  }
  return result
}

// A workout is a subset of the day. Do not mix it with monitoring data or
// observations, which can include the same steps.
export function workoutHours(activities: Activity[], date: string) {
  const result = hours()
  for (const a of activities) {
    if (a.date !== date || !stepCount(a.stepsInHour) ||
      (a.sport !== 'Wandelen' && a.sport !== 'Hardlopen')) continue
    const row = result[Number(a.clock.slice(0, 2))]
    if (row) row.count = (row.count ?? 0) + a.stepsInHour
  }
  return result
}

export function stepSummary(rows: StepHour[]) {
  let total = 0, peak = -1, available = 0
  for (const [h, row] of rows.entries()) {
    if (row.count == null) continue
    total += row.count
    available++
    if (row.count > (rows[peak]?.count ?? 0)) peak = h
  }
  return { total, peak, available }
}

// A uniform sub-hour chart is only possible if all intervals have the same
// width and align to the grid. Irregular readings keep their actual spans.
export function detailSlots(row: StepHour) {
  const size = row.intervals[0]?.[1]
  if (!size || size >= 60 || 60 % size || row.intervals.some(([m,s]) => m % size || s !== size)) return
  const values = Array<number | undefined>(60 / size).fill(undefined)
  for (const [m,,n] of row.intervals) {
    const i = (m % 60) / size
    values[i] = (values[i] ?? 0) + n
  }
  return { size, values }
}

// Generated on demand for the labelled demo. Never saved to the athlete's day.
export function exampleSteps(total: number, date: string): StepInterval[] {
  const seed = Number(date.slice(-2)) || 1
  const weights = Array.from({length: 1440}, (_, m) => {
    const wave = (peak: number, width: number) => Math.max(0, 1 - Math.abs(m - peak) / width)
    const routine = wave(444 + seed, 38) + wave(511, 18) * .5 + wave(748 - seed, 31) * 1.5 +
      wave(907, 33) * .42 + wave(1050 + seed, 53) * 1.25 + wave(1192, 33) * .68
    return (routine + (m > 400 && m < 1340 && (m * 7 + seed) % 46 < 5 ? .3 : 0)) *
      (.65 + .35 * Math.sin(17 * m + seed) + .2 * Math.cos(m / 5))
  })
  const all = weights.reduce((s,n) => s+n, 0)
  let sum = 0, used = 0
  return weights.map((weight, i) => {
    sum += weight
    const next = Math.round(total * sum / all), value = next - used
    used = next
    return [i, 1, value, 0]
  })
}
