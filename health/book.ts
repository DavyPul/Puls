import { type Activity, type Data, type Day, type Pref, range, shift } from '../app/core'
import type { HeartZones } from '../app/garmin'

// One index over all days and activities, so every screen reads the same
// numbers without scanning years of history again and again.
export type Book = {
  data: Data
  pref: Pref
  zones?: HeartZones[]
  first?: string
  day: (date: string) => Day
  has: (date: string) => boolean
  span: (end: string, days: number) => Day[]
  before: (date: string, days: number) => Day[]
  on: (date: string) => Activity[]
  sessions: (from: string, to: string) => Activity[]
  memo: <T>(key: string, make: () => T) => T
}
// Garmin leaves the value at waking out of some overviews. The curve has it.
function complete(d: Day): Day {
  if (d.wakeBattery != null || !d.energy?.length || d.sleepEnd == null) return d
  const i = Math.round((d.sleepEnd * d.energy.length) / 1440)
  const v = [i, i + 1, i - 1, i + 2, i - 2].map(n => d.energy![n]).find(x => x != null)
  return v == null ? d : { ...d, wakeBattery: v }
}
const made = new WeakMap<Data, { pref: Pref; zones?: HeartZones[]; book: Book }>()
export function open(data: Data, pref: Pref, zones?: HeartZones[]): Book {
  const known = made.get(data)
  if (known && known.pref === pref && known.zones === zones) return known.book
  const days = new Map(data.days.map(d => [d.date, complete(d)]))
  const ids = new Set(data.acts.map(a => a.garminId).filter(Boolean))
  const byDate = new Map<string, Activity[]>()
  // The legs of a triathlon are already counted in their parent session.
  for (const a of data.acts) {
    if (a.parentId && ids.has(a.parentId)) continue
    const list = byDate.get(a.date)
    if (list) list.push(a)
    else byDate.set(a.date, [a])
  }
  for (const list of byDate.values()) list.sort((a, b) => a.clock.localeCompare(b.clock))
  const dates = [...byDate.keys()].sort()
  const firstDay = data.days[0]?.date, firstAct = dates[0]
  const cache = new Map<string, unknown>()
  const day = (date: string) => days.get(date) ?? { date }
  const book: Book = {
    data, pref, zones,
    first: !firstDay || (firstAct && firstAct < firstDay) ? firstAct : firstDay,
    day,
    has: date => days.has(date),
    span: (end, n) => range(end, n).map(day),
    before: (date, n) => range(shift(date, -1), n).map(day),
    on: date => byDate.get(date) ?? [],
    sessions(from, to) {
      let low = 0, high = dates.length
      while (low < high) {
        const mid = (low + high) >> 1
        if (dates[mid] < from) low = mid + 1
        else high = mid
      }
      const out: Activity[] = []
      for (let i = low; i < dates.length && dates[i] <= to; i++) out.push(...byDate.get(dates[i])!)
      return out
    },
    memo<T>(key: string, make: () => T) {
      if (!cache.has(key)) cache.set(key, make())
      return cache.get(key) as T
    },
  }
  made.set(data, { pref, zones, book })
  return book
}
