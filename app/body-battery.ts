import type { Day } from './core'
import { localMinute, minuteMs } from './sleep-timeline'

// A summary has a retrieval time, never an inferred measurement time.
export type BatterySummary = {
  value: number
  receivedAt: number
  // A changed overview superseded the old timeline up through this point.
  // Used for merging only, never displayed as a measurement time.
  preferThrough?: number
}
export type BatteryPoint = { value: number; at: number }
// Counts for the last Garmin response, separate from the accumulated chart.
// Only the local sync ledger needs this, never the cloud record or backup.
export type BatteryReport = { chunks:number; received:number; usable:number; checked:number }
export type BatteryReports = Record<string,BatteryReport>
export const maxBatteryReadings = 3000
export const batteryGapMs = 15 * minuteMs

// Keep the same Belgian calendar as the Garmin request, even on a UTC Worker.
// In Brussels midnight precedes the DST change on both transition dates.
export function batteryWindow(date: string) {
  const utc = Date.parse(date + 'T00:00:00Z')
  const midnight = (t: number) => t - localMinute(t) * minuteMs
  return { start: midnight(utc), end: midnight(utc + 86400000) }
}

// Replaying a response is idempotent. A correction at a known instant
// replaces just that measurement, never another sample in the same slot.
export function mergeBatteryReadings(previous: BatteryPoint[] = [], incoming: BatteryPoint[] = [], base?: BatteryPoint[]) {
  const points = new Map(previous.map(p => [p.at, p]))
  const before = new Map(base?.map(p => [p.at, p.value]))
  for (const p of incoming) {
    if (points.has(p.at) && before.get(p.at) === p.value) continue
    points.set(p.at, p)
  }
  return [...points.values()].sort((a,b) => a.at - b.at).slice(-maxBatteryReadings)
}

// Older backups and trend calculations still use 144 ten-minute slots.
// Keep those values where no timestamped data has been recovered yet.
function mergeEnergy(first?: Day['energy'], second?: Day['energy']) {
  if (!first || !second) return first ?? second
  return Array.from({length: Math.max(first.length, second.length)}, (_, i) =>
    second[i] ?? first[i] ?? null)
}

export function energySlots(points: BatteryPoint[], fallback?: Day['energy']) {
  const sums = Array<number>(144).fill(0), counts = Array<number>(144).fill(0)
  for (const p of points) {
    const slot = Math.floor(localMinute(p.at) / 10)
    sums[slot] += p.value
    counts[slot]++
  }
  return sums.map((sum, i) => counts[i] ? Math.round(sum / counts[i]) : fallback?.[i] ?? null)
}

export function incompleteBattery(day?: Day) {
  const points = day?.batteryReadings
  if (!day || !points?.length) return true
  const {start, end} = batteryWindow(day.date)
  return points[0].at - start > batteryGapMs || end - points.at(-1)!.at > batteryGapMs ||
    points.some((p,i) => i > 0 && p.at - points[i - 1].at > batteryGapMs)
}

// Before exact timelines were stored, the latest measured point was already
// timestamped. Recover that one instant, never the fetch time of an overview.
function savedReadings(day: Day, last?: BatteryPoint) {
  if (day.batteryReadings?.length) return day.batteryReadings
  if (!last || !Number.isSafeInteger(last.at) || last.value<1 || last.value>100) return
  const {start,end} = batteryWindow(day.date)
  if (last.at>=start && last.at<end) return [last]
}

export const staleTimeline = (at: number | undefined, now: number) =>
  at == null || now - at > 60 * 60 * 1000

// Existing backups have only battery + batteryAt. Keep both when a summary
// temporarily takes the place of the latest timed point on the dial.
export function batteryPoint(day?: Day): BatteryPoint | undefined {
  if (day?.batteryAt != null && day.battery != null)
    return { at: day.batteryAt, value: day.battery }
  return day?.batterySample
}

export function fromSummary(day: Day) {
  return day.batteryAt == null && day.batterySummary != null && day.battery === day.batterySummary.value
}

// A changed daily value can arrive before Garmin extends the timeline. Compare
// successive observations, without assuming the value always falls during a day.
// Retain that evidence when merging a repeated response, backup, or cloud copy.
function newestSummary(a?: BatterySummary, b?: BatterySummary, sample?: BatteryPoint) {
  if (!a || !b) return a ?? b
  const [previous, latest] = a.receivedAt > b.receivedAt ? [b,a] : [a,b]
  let through = latest.preferThrough ?? 0
  if (previous.value === latest.value) {
    through = Math.max(through, previous.preferThrough ?? 0)
  } else if (previous.receivedAt < latest.receivedAt) {
    through = Math.max(through, previous.receivedAt)
    // A timeline can add more samples at the old score before a rest or effort
    // appears in the overview. A genuinely newer sample still wins afterwards.
    if (sample?.value === previous.value && sample.at < latest.receivedAt)
      through = Math.max(through, sample.at)
  }
  return through ? {...latest, preferThrough: through} : latest
}

// Resolve both sources independently. The same rule is used for the API
// response, incremental device updates, and merging two copies in the cloud.
// Compare against the actual fetch time, never the time a backup is opened.
export function batteryUpdate(old: Day | undefined, next: Day, base?: Day): Partial<Day> {
  const a = batteryPoint(old), b = batteryPoint(next)
  const keepOld = a != null && (!b || a.at > b.at)
  const update: Partial<Day> = {}
  let sample = keepOld ? a : b
  const energy = keepOld ? mergeEnergy(next.energy, old?.energy) : mergeEnergy(old?.energy, next.energy)
  if (energy) update.energy = energy
  if (old?.batteryReadings || next.batteryReadings) {
    const left = old && savedReadings(old,a), right = savedReadings(next,b)
    const points = left && right ? mergeBatteryReadings(left,right,base?.batteryReadings) : left ?? right
    if (points?.length) {
      update.batteryReadings = points
      if ((left && right) || !energy) update.energy = energySlots(points, energy)
      const latest = points.at(-1)!
      if (!sample || latest.at >= sample.at) sample = latest
    }
  }
  const summary = newestSummary(old?.batterySummary, next.batterySummary, sample)
  if (summary) {
    update.batterySummary = summary
    // A detected change is immediate. Keep the stale-curve fallback for
    // first use and long gaps between visits, even if both sources changed.
    const useDaily = !sample || sample.at <= (summary.preferThrough ?? 0) ||
      staleTimeline(sample.at, summary.receivedAt)
    if (useDaily) {
      update.battery = summary.value
      update.batteryAt = undefined
      update.batterySample = sample
      return update
    }
  }
  if (sample) {
    update.battery = sample.value
    update.batteryAt = sample.at
    if (old?.batterySample || next.batterySample) update.batterySample = undefined
  }
  return update
}
