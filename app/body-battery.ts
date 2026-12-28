import type { Day } from './core'

// A summary has a retrieval time, never an inferred measurement time.
export type BatterySummary = {
  value: number
  receivedAt: number
  // A changed overview superseded the old timeline up through this point.
  // Used for merging only, never displayed as a measurement time.
  preferThrough?: number
}
export type BatteryPoint = { value: number; at: number }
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
export function batteryUpdate(old: Day | undefined, next: Day): Partial<Day> {
  const a = batteryPoint(old), b = batteryPoint(next)
  const keepOld = a != null && (!b || a.at > b.at)
  const sample = keepOld ? a : b
  const summary = newestSummary(old?.batterySummary, next.batterySummary, sample)
  const update: Partial<Day> = {}
  if (sample) {
    const energy = (keepOld ? old : next)?.energy
    if (energy) update.energy = energy
  }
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
