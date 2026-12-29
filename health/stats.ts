// Small, dependency-free statistics. Every function skips missing values
// instead of treating them as zero.
export const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))
export const real = (xs: readonly (number | null | undefined)[]) =>
  xs.filter((v): v is number => v != null && Number.isFinite(v))
export const total = (xs: readonly (number | null | undefined)[]) => real(xs).reduce((s, v) => s + v, 0)
export function mean(xs: readonly (number | null | undefined)[]) {
  const a = real(xs)
  return a.length ? total(a) / a.length : undefined
}
export function quantile(xs: readonly (number | null | undefined)[], p: number) {
  const a = real(xs).sort((x, y) => x - y)
  if (!a.length) return
  const at = (a.length - 1) * p, i = Math.floor(at)
  return a[i] + (a[Math.ceil(at)] - a[i]) * (at - i)
}
export const median = (xs: readonly (number | null | undefined)[]) => quantile(xs, 0.5)
export function deviation(xs: readonly (number | null | undefined)[]) {
  const a = real(xs), m = mean(a)
  return a.length < 2 || m == null ? undefined : Math.sqrt(total(a.map(v => (v - m) ** 2)) / (a.length - 1))
}
// Median absolute deviation, scaled to a standard deviation for normal data.
export function spread(xs: readonly (number | null | undefined)[]) {
  const a = real(xs), m = median(a)
  return m == null ? undefined : 1.4826 * median(a.map(v => Math.abs(v - m)))!
}
// Least squares line. `error` is the standard error of the slope.
export function line(points: readonly (readonly [number, number])[]) {
  const n = points.length
  if (n < 3) return
  const mx = total(points.map(p => p[0])) / n, my = total(points.map(p => p[1])) / n
  const sxx = total(points.map(p => (p[0] - mx) ** 2))
  if (!(sxx > 0)) return
  const slope = total(points.map(p => (p[0] - mx) * (p[1] - my))) / sxx
  const start = my - slope * mx
  const rest = total(points.map(p => (p[1] - start - slope * p[0]) ** 2))
  return { slope, start, error: Math.sqrt(rest / (n - 2) / sxx), at: (x: number) => start + slope * x }
}
export const wrap = (minutes: number) => ((minutes % 1440) + 1440) % 1440
// Signed distance between two clock times, always between -12 and +12 hours.
export const apart = (later: number, earlier: number) => wrap(later - earlier + 720) - 720
// Average clock time. Opposite schedules have no meaningful centre.
export function clock(xs: readonly (number | null | undefined)[]) {
  const a = real(xs).filter(v => v >= 0 && v < 1440)
  if (!a.length) return
  const k = Math.PI / 720
  const x = total(a.map(v => Math.cos(v * k))) / a.length, y = total(a.map(v => Math.sin(v * k))) / a.length
  if (Math.hypot(x, y) < 0.5) return
  const center = wrap(Math.atan2(y, x) / k)
  return { n: a.length, center, spread: deviation(a.map(v => apart(v, center))) ?? 0 }
}
// Exponentially weighted average over consecutive days, `tau` in days.
export function ewma(xs: readonly number[], tau: number, start = 0) {
  const rate = -Math.expm1(-1 / tau)
  let v = start
  return xs.map(x => (v += rate * (x - v)))
}
// Reproducible pseudo-random numbers: the same data always gives the same answer.
export function random(seed: number) {
  let s = (seed % 2147483646) + 1
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}
// Two-sided permutation test on rank sums. Small groups, no assumed distribution.
export function permutation(a: readonly number[], b: readonly number[], rounds = 1999) {
  const all = [...a, ...b], n = a.length
  if (n < 2 || b.length < 2) return 1
  const order = all.map((v, i) => [v, i] as const).sort((x, y) => x[0] - y[0])
  const rank = new Array<number>(all.length)
  for (let i = 0; i < order.length;) {
    let j = i
    while (j < order.length && order[j][0] === order[i][0]) j++
    for (let k = i; k < j; k++) rank[order[k][1]] = (i + j - 1) / 2
    i = j
  }
  const middle = (n * (all.length - 1)) / 2
  const seen = Math.abs(total(rank.slice(0, n)) - middle)
  const next = random(all.length * 7919 + n)
  let extreme = 0
  for (let r = 0; r < rounds; r++) {
    let s = 0
    for (let i = 0; i < n; i++) {
      const j = i + Math.floor(next() * (rank.length - i))
      const t = rank[i]
      rank[i] = rank[j]
      rank[j] = t
      s += rank[i]
    }
    if (Math.abs(s - middle) >= seen - 1e-9) extreme++
  }
  return (extreme + 1) / (rounds + 1)
}
// Benjamini-Hochberg: how many of these findings survive testing many questions at once.
export function survivors(ps: readonly number[], q = 0.1) {
  const order = ps.map((p, i) => [p, i] as const).sort((x, y) => x[0] - y[0])
  let last = -1
  order.forEach(([p], i) => { if (p <= ((i + 1) / ps.length) * q) last = i })
  const keep = new Set(order.slice(0, last + 1).map(x => x[1]))
  return ps.map((_, i) => keep.has(i))
}
