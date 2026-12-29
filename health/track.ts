import { bestKeys, powerKeys, type Activity, type Sample } from '../app/core'
import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate'
import { distances } from './running'

// Everything derived from one recording: distance along the route, splits,
// best efforts, best power and drift. Works on a FIT file with a measured
// distance and, less precisely, on speed or GPS alone.
const rad = Math.PI / 180
export function metres(a: { x: number; y: number }, b: { x: number; y: number }) {
  const u = Math.sin(((b.y - a.y) * rad) / 2) ** 2 + Math.cos(a.y * rad) * Math.cos(b.y * rad) * Math.sin(((b.x - a.x) * rad) / 2) ** 2
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(u)))
}
const broken = (l: Sample, r: Sample) => !!r.gap || r.sec - l.sec > 60 || (l.pauseUntil ?? 0) > l.sec
export type Along = {
  points: Sample[]
  // Distance in km, elapsed and moving seconds at each point.
  km: number[]
  moving: number[]
  total: number
  measured: boolean
}
export function along(points: Sample[] | undefined, known?: number): Along | undefined {
  if (!points || points.length < 3) return
  const km = [0], moving = [0]
  const measured = points.filter(p => p.d != null).length >= points.length * 0.9
  const speeds = points.filter(p => p.speed != null).length >= points.length * 0.8
  let far = points.find(p => p.d != null)?.d ?? 0
  for (let i = 1; i < points.length; i++) {
    const l = points[i - 1], r = points[i], paused = (l.pauseUntil ?? 0) > l.sec
    // After a pause only the seconds since you started again count.
    const dt = Math.max(0, r.sec - (paused ? l.pauseUntil! : l.sec)), stop = paused ? !!r.gap || dt > 60 : broken(l, r)
    let step = 0
    if (measured) {
      step = r.d != null && r.d > far ? (r.d - far) / 1000 : 0
      far = Math.max(far, r.d ?? 0)
    } else if (!stop && speeds) {
      // The speed at a pause was set to zero, so take the one next to it.
      const from = paused ? r.speed : l.speed, to = r.pauseUntil != null ? l.speed : r.speed ?? l.speed
      step = (dt * ((from ?? 0) + (to ?? 0))) / 7200
    }
    else if (!stop && l.x != null && l.y != null && r.x != null && r.y != null) step = metres(l as { x: number; y: number }, r as { x: number; y: number }) / 1000
    km.push(km[i - 1] + step)
    moving.push(moving[i - 1] + (stop ? 0 : dt))
  }
  let total = km.at(-1)!
  if (!(total > 0.05)) return
  if (known && known > 0) {
    if (Math.abs(total / known - 1) > 0.08) return
    const scale = known / total
    for (let i = 0; i < km.length; i++) km[i] *= scale
    total = known
  }
  return { points, km, moving, total, measured }
}
// Position in the recording where a distance was reached, with interpolation.
function crossing(a: Along, target: number, from = 0) {
  let i = Math.max(1, from)
  while (i < a.km.length - 1 && a.km[i] < target) i++
  const step = a.km[i] - a.km[i - 1], f = step > 0 ? Math.min(1, Math.max(0, (target - a.km[i - 1]) / step)) : 1
  return { i, f }
}
const between = (xs: number[], at: { i: number; f: number }) => xs[at.i - 1] + (xs[at.i] - xs[at.i - 1]) * at.f
export type Split = { from: number; km: number; sec: number; pace: number; hr?: number; power?: number; up: number; down: number; grade: number }
function mean(a: Along, from: number, to: number, key: 'hr' | 'power' | 'rpm' | 'speed') {
  let sum = 0, time = 0, all = 0
  for (let i = Math.max(1, from); i <= to; i++) {
    const dt = a.moving[i] - a.moving[i - 1], v = a.points[i][key]
    all += dt
    if (v == null || (key !== 'power' && !(v > 0))) continue
    sum += v * dt
    time += dt
  }
  return time > 0 && time >= all * 0.7 ? sum / time : undefined
}
// Barometer noise adds up to false climbing, so small wobbles are ignored.
export function climbing(points: Sample[], from = 0, to = points.length - 1, least = 2) {
  let up = 0, down = 0, last: number | undefined
  for (let i = from; i <= to; i++) {
    const v = points[i].alt
    if (v == null) continue
    if (last == null) last = v
    else if (Math.abs(v - last) >= least) {
      if (v > last) up += v - last
      else down += last - v
      last = v
    }
  }
  return { up, down }
}
export function splits(a: Along, step = 1): Split[] {
  const out: Split[] = [], edges: number[] = []
  for (let d = 0; d < a.total - 1e-6; d += step) edges.push(d)
  // A leftover of a few metres is no split of its own.
  if (edges.length > 1 && a.total - edges.at(-1)! < step * 0.05) edges.pop()
  edges.push(a.total)
  let before = { i: 1, f: 0 }
  for (let n = 1; n < edges.length; n++) {
    const at = crossing(a, edges[n], before.i), km = edges[n] - edges[n - 1]
    const sec = between(a.moving, at) - between(a.moving, before), { up, down } = climbing(a.points, before.i - 1, at.i)
    out.push({ from: edges[n - 1], km, sec, pace: sec / km, hr: mean(a, before.i, at.i, 'hr'), power: mean(a, before.i, at.i, 'power'), up, down, grade: ((up - down) / (km * 1000)) * 100 })
    before = at
  }
  return out
}
// Fastest continuous stretch, in elapsed time: a pause inside it counts.
export function bestStretch(a: Along, km: number) {
  if (a.total < km) return
  let best = Infinity, start = 0, end = 0, j = 1
  const sec = a.points.map(p => p.sec)
  for (let i = 0; i < a.km.length; i++) {
    const target = a.km[i] + km
    if (target > a.total + 1e-9) break
    while (j < a.km.length - 1 && a.km[j] < target) j++
    const step = a.km[j] - a.km[j - 1], f = step > 0 ? (target - a.km[j - 1]) / step : 1
    const time = sec[j - 1] + (sec[j] - sec[j - 1]) * f - sec[i]
    if (time > 0 && time < best) { best = time; start = a.km[i]; end = target }
  }
  return Number.isFinite(best) ? { sec: best, from: start, to: end } : undefined
}
export function bestDistances(a: Along) {
  const out: NonNullable<Activity['best']> = {}
  for (const key of bestKeys) {
    const b = bestStretch(a, distances[key])
    if (b) out[key] = Math.round(b.sec)
  }
  return Object.keys(out).length ? out : undefined
}
// Best average power per duration. Coasting counts as zero, a break ends the stretch.
export function bestPowers(points: Sample[]) {
  if (points.filter(p => p.power != null).length < 30) return
  const watts: number[] = []
  const out: NonNullable<Activity['powerBest']> = {}
  const close = () => {
    const sums = [0]
    for (const w of watts) sums.push(sums.at(-1)! + w)
    for (const key of powerKeys) {
      const n = Number(key)
      for (let i = n; i < sums.length; i++) {
        const v = Math.round((sums[i] - sums[i - n]) / n)
        if (v > (out[key] ?? 0)) out[key] = v
      }
    }
    watts.length = 0
  }
  for (let i = 0; i < points.length; i++) {
    const next = points[i + 1], length = next ? Math.round(next.sec) - Math.round(points[i].sec) : 1
    if (length > 15 || (next && broken(points[i], next))) { watts.push(points[i].power ?? 0); close(); continue }
    for (let s = 0; s < length; s++) watts.push(points[i].power ?? 0)
  }
  close()
  return Object.keys(out).length ? out : undefined
}
// How much more your heart had to work in the second half for the same pace
// or power. Only on steady efforts: hills and intervals make it meaningless.
export function drift(a: Along, power = false) {
  const time = a.moving.at(-1)!
  if (time < 1500) return
  // Leave the warm-up out of a longer session.
  const start = time > 2700 ? 600 : 0, middle = start + (time - start) / 2
  const index = (t: number) => a.moving.findIndex(m => m >= t)
  const b = index(start), m = index(middle), e = a.moving.length - 1
  const pick = (from: number, to: number) => {
    const hr = mean(a, from + 1, to, 'hr')
    const work = power ? mean(a, from + 1, to, 'power') : ((a.km[to] - a.km[from]) * 3600) / (a.moving[to] - a.moving[from])
    return hr && work ? { work, ratio: work / hr } : undefined
  }
  const one = pick(b, m), two = pick(m, e)
  if (!one || !two) return
  const values: number[] = []
  for (let i = b + 1; i <= e; i += Math.max(1, Math.floor((e - b) / 400))) {
    const v = power ? a.points[i].power : a.points[i].speed
    if (v != null && v > 0) values.push(v)
  }
  const avg = values.reduce((s, v) => s + v, 0) / values.length
  const vary = Math.sqrt(values.reduce((s, v) => s + (v - avg) ** 2, 0) / values.length) / avg
  // Two halves only compare when the work in both was about the same.
  return { percent: (one.ratio / two.ratio - 1) * 100, steady: vary < (power ? 0.35 : 0.15) && Math.abs(two.work / one.work - 1) < 0.08 }
}
export function zoneTimes(points: Sample[], floors: number[]) {
  if (floors.length !== 5) return
  const zones = [0, 0, 0, 0, 0]
  for (let i = 1; i < points.length; i++) {
    const hr = points[i].hr, dt = points[i].sec - points[i - 1].sec
    if (!hr || broken(points[i - 1], points[i]) || hr < floors[0]) continue
    zones[floors.findLastIndex(f => hr >= f)] += dt
  }
  return zones.some(z => z > 0) ? zones.map(Math.round) : undefined
}

// Compact storage of a recording: whole-number differences per column, then
// deflate. An hour of running takes about 20 kB instead of 300 kB.
const columns = [['sec', 1], ['hr', 1], ['alt', 5], ['power', 1], ['speed', 10], ['rpm', 1], ['x', 1e5], ['y', 1e5], ['d', 1], ['pauseUntil', 1]] as const
export function pack(points: Sample[]): string {
  const out: Record<string, (number | null)[]> = {}
  for (const [key, scale] of columns) {
    if (!points.some(p => p[key] != null)) continue
    let last = 0
    out[key] = points.map(p => {
      const v = p[key]
      if (v == null) return null
      const whole = Math.round(v * scale), step = whole - last
      last = whole
      return step
    })
  }
  const gaps = points.flatMap((p, i) => (p.gap ? [i] : []))
  return base64(deflateSync(strToU8(JSON.stringify({ v: 1, n: points.length, ...out, ...(gaps.length ? { gaps } : {}) })), { level: 9 }))
}
export function unpack(text: string): Sample[] {
  const data = JSON.parse(strFromU8(inflateSync(bytes(text)))) as { v: number; n: number; gaps?: number[] } & Record<string, (number | null)[]>
  if (data.v !== 1 || !(data.n > 0) || data.n > 100000) throw Error('Onleesbaar spoor.')
  const points: Sample[] = Array.from({ length: data.n }, () => ({ sec: 0 }))
  for (const [key, scale] of columns) {
    const list = data[key]
    if (!Array.isArray(list)) continue
    let last = 0
    list.forEach((step, i) => {
      if (step == null || !points[i]) return
      last += step
      points[i][key] = last / scale
    })
  }
  for (const i of data.gaps ?? []) if (points[i]) points[i].gap = true
  return points
}
export function base64(b: Uint8Array) {
  let s = ''
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192))
  return btoa(s)
}
export const bytes = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0))
