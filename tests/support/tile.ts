// Writes small vector tiles, so the map can be tested without the internet.
type Feature = { type: 1 | 2 | 3; props: Record<string, string>; lines: [number, number][][] }
const uint = (n: number) => { const out: number[] = []; while (n > 127) { out.push((n % 128) | 128); n = Math.floor(n / 128) } out.push(n); return out }
const zig = (n: number) => uint(n < 0 ? -2 * n - 1 : 2 * n)
const block = (field: number, body: number[]) => [...uint(field * 8 + 2), ...uint(body.length), ...body]
const text = (s: string) => [...new TextEncoder().encode(s)]
export function layer(name: string, features: Feature[]) {
  const keys = [...new Set(features.flatMap(f => Object.keys(f.props)))], values = [...new Set(features.flatMap(f => Object.values(f.props)))]
  const body = [...uint(15 * 8), 2, ...block(1, text(name))]
  for (const f of features) {
    let x = 0, y = 0
    const shape: number[] = []
    for (const line of f.lines) {
      const put = ([a, b]: [number, number]) => { shape.push(...zig(a - x), ...zig(b - y)); x = a; y = b }
      shape.push(...uint(1 + 8))
      put(line[0])
      if (line.length > 1) { shape.push(...uint(2 + 8 * (line.length - 1))); line.slice(1).forEach(put) }
      if (f.type === 3) shape.push(...uint(7 + 8))
    }
    body.push(...block(2, [...block(2, Object.entries(f.props).flatMap(([k, v]) => [...uint(keys.indexOf(k)), ...uint(values.indexOf(v))])), ...uint(3 * 8), f.type, ...block(4, shape)]))
  }
  for (const k of keys) body.push(...block(3, text(k)))
  for (const v of values) body.push(...block(4, block(1, text(v))))
  return [...body, ...uint(5 * 8), ...uint(4096)]
}
export const tile = (...layers: number[][]) => Uint8Array.from(layers.flatMap(l => block(3, l)))
// A made-up village with streets, a main road, a stream, a wood and a pond.
export function village(seed = 0) {
  const bend = (a: number, b: number, k: number): [number, number][] => Array.from({ length: 17 }, (_, i) => [i * 256, Math.round(a + (b - a) * (i / 16) + 120 * Math.sin(i / 2 + k + seed))])
  const turned = (l: [number, number][]): [number, number][] => l.map(([x, y]) => [y, x])
  return tile(
    layer('landcover', [{ type: 3, props: { class: 'wood' }, lines: [[[300, 300], [1300, 420], [1100, 1300], [380, 1150]]] }, { type: 3, props: { class: 'grass' }, lines: [[[2600, 2700], [3700, 2600], [3800, 3500], [2700, 3600]]] }]),
    layer('water', [{ type: 3, props: { class: 'lake' }, lines: [[[2900, 900], [3300, 800], [3450, 1100], [3100, 1350], [2850, 1200]]] }]),
    layer('waterway', [{ type: 2, props: { class: 'stream' }, lines: [bend(2300, 1500, 1)] }]),
    layer('transportation', [
      ...[500, 1100, 1700, 2500, 3300, 3800].map((y, i): Feature => ({ type: 2, props: { class: i % 3 ? 'minor' : 'tertiary' }, lines: [bend(y, y + 90, i)] })),
      ...[400, 1300, 2700, 3500].map((y, i): Feature => ({ type: 2, props: { class: 'minor' }, lines: [turned(bend(y, y - 120, i + 2))] })),
      { type: 2, props: { class: 'primary' }, lines: [turned(bend(2100, 2000, 0))] }, { type: 2, props: { class: 'motorway' }, lines: [bend(3000, 2900, 4)] }, { type: 2, props: { class: 'path' }, lines: [bend(900, 1400, 5)] }, { type: 2, props: { class: 'rail' }, lines: [turned(bend(3100, 3150, 1))] },
    ]),
    layer('place', [{ type: 1, props: { class: seed % 2 ? 'village' : 'hamlet', name: 'Testdorp ' + (seed + 1) }, lines: [[[2000, 2000]]] }]),
    layer('building', [{ type: 3, props: { class: 'house' }, lines: [[[2000, 2000], [2050, 2000], [2050, 2050]]] }]),
  )
}
