import type { MonitoringInfoMesg, MonitoringMesg } from '@garmin/fitsdk'
import type { Day } from './core'
import { mergeIntervals, stepCount, timedSteps, type StepInterval } from './steps'
import { minuteMs, validInstant } from './sleep-timeline'

const epoch = Date.UTC(1989, 11, 31)
function instant(value?: MonitoringMesg['timestamp']) {
  return value instanceof Date ? +value : epoch + Number(value) * 1000
}
function zoneAt(at: number, local?: MonitoringMesg['localTimestamp']) {
  const offset = (instant(local) - at) / minuteMs
  if (Number.isInteger(offset) && offset >= -720 && offset <= 840) return offset
}

// FIT compresses timestamps to the low bits of seconds (or minutes) since the
// FIT epoch. An absolute preceding timestamp is required to resolve rollover.
function expand(reference: number, low: number, modulus: number, unit: number) {
  const base = Math.floor((reference - epoch) / unit)
  return epoch + (base + (low - base % modulus + modulus) % modulus) * unit
}

export function fitSteps(rows: MonitoringMesg[], metadata: MonitoringInfoMesg[] = []): Day[] {
  const anchors = metadata.map(row => {
    const at = instant(row.timestamp)
    return { at, offset: zoneAt(at, row.localTimestamp) }
  }).filter(r => validInstant(r.at)).sort((a,b) => a.at - b.at)
  let time = anchors[0]?.at ?? NaN, index = 0, offset: number | undefined
  type Counter = { at: number, count: number, offset?: number }
  const counters = new Map<string, Counter>()
  const byDay = new Map<string, Map<string, StepInterval>>()
  for (const row of rows) {
    if (row.timestamp != null) time = instant(row.timestamp)
    else if (row.timestamp16 != null) time = expand(time, row.timestamp16, 65536, 1000)
    else if (row.timestampMin8 != null) time = expand(time, row.timestampMin8, 256, minuteMs)
    else continue
    if (!validInstant(time)) continue
    while (index < anchors.length && anchors[index].at <= time) offset = anchors[index++].offset
    offset = zoneAt(time, row.localTimestamp) ?? offset
    const type = row.activityType
    if (type !== 'walking' && type !== 'running' && type !== 6 && type !== 1) continue
    // Monitoring cycles are accumulated separately by device and activity.
    // The FIT SDK exposes their walking/running subfield in steps.
    const count = row.steps ?? (row.cycles == null ? undefined : row.cycles * 2)
    if (!stepCount(count)) continue
    const key = (row.deviceIndex ?? 0) + '/' + type
    const previous = counters.get(key)
    if (previous && time <= previous.at) continue
    counters.set(key, { at: time, count, offset })
    if (!previous || count < previous.count) continue
    const sample = timedSteps(previous.at, time, count - previous.count, previous.offset)
    if (!sample) continue
    if (!byDay.has(sample.date)) byDay.set(sample.date, new Map())
    const entries = byDay.get(sample.date)!
    const id = previous.at + '/' + time + '/' + (row.deviceIndex ?? 0)
    const interval = sample.interval
    interval[2] += entries.get(id)?.[2] ?? 0
    if (stepCount(interval[2])) entries.set(id, interval)
  }
  return [...byDay].map(([date, entries]) => ({ date, stepIntervals: mergeIntervals([], [...entries.values()]) }))
}
