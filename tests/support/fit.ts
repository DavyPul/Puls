// A minimal FIT writer for tests: enough to build a realistic activity,
// including the undocumented results message that Garmin devices add.
type Field = [num: number, type: 'enum' | 'u8' | 'u16' | 's32' | 'u32', value: number | null]
const sizes = { enum: 1, u8: 1, u16: 2, s32: 4, u32: 4 }, codes = { enum: 0, u8: 2, u16: 0x84, s32: 0x85, u32: 0x86 }
const blank = { enum: 0xff, u8: 0xff, u16: 0xffff, s32: 0x7fffffff, u32: 0xffffffff }
function crc(bytes: Uint8Array) {
  const table = [0, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400]
  let c = 0
  for (const b of bytes) {
    let t = table[c & 15]
    c = ((c >> 4) & 0xfff) ^ t ^ table[b & 15]
    t = table[c & 15]
    c = ((c >> 4) & 0xfff) ^ t ^ table[(b >> 4) & 15]
  }
  return c
}
export function fit() {
  const body: number[] = [], shapes = new Map<string, number>()
  const put = (n: number, size: number) => { for (let i = 0; i < size; i++) body.push(Math.floor(n / 256 ** i) & 255) }
  const writer = {
    add(message: number, fields: Field[]) {
      const shape = message + ':' + fields.map(f => f[0] + f[1]).join()
      let local = shapes.get(shape)
      if (local == null) {
        local = shapes.size % 16
        for (const [k, v] of shapes) if (v === local) shapes.delete(k)
        shapes.set(shape, local)
        body.push(0x40 | local, 0, 0)
        put(message, 2)
        body.push(fields.length)
        for (const [num, type] of fields) body.push(num, sizes[type], codes[type])
      }
      body.push(local)
      for (const [, type, value] of fields) {
        const v = value == null ? blank[type] : Math.round(value)
        put(v < 0 ? v + 2 ** 32 : v, sizes[type])
      }
      return writer
    },
    bytes() {
      const head = [14, 0x20, 0x54, 0x08, body.length & 255, (body.length >> 8) & 255, (body.length >> 16) & 255, (body.length >> 24) & 255, 46, 70, 73, 84]
      const h = crc(Uint8Array.from(head))
      const all = Uint8Array.from([...head, h & 255, h >> 8, ...body]), c = crc(all)
      return Uint8Array.from([...all, c & 255, c >> 8])
    },
  }
  return writer
}
const epoch = Date.UTC(1989, 11, 31), time = (ms: number) => (ms - epoch) / 1000, semi = (deg: number) => (deg * 2 ** 31) / 180
export type Moment = { sec: number; hr?: number; speed: number; alt?: number; power?: number; cadence?: number; lat?: number; lon?: number; d: number }
export function activityFile(o: { start: number; sport: 'running' | 'cycling'; points: Moment[]; load?: number; vo2?: number; recovery?: number; laps?: number; stop?: [number, number] }) {
  const f = fit(), last = o.points.at(-1)!, avg = (k: keyof Moment) => { const x = o.points.flatMap(p => (p[k] == null ? [] : [p[k]!])); return x.length ? x.reduce((a, b) => a + b, 0) / x.length : null }
  const code = o.sport === 'running' ? 1 : 2, paused = o.stop ? o.stop[1] - o.stop[0] : 0
  f.add(0, [[0, 'enum', 4], [1, 'u16', 1], [4, 'u32', time(o.start)]])
  f.add(21, [[253, 'u32', time(o.start)], [0, 'enum', 0], [1, 'enum', 0]])
  if (o.stop) {
    f.add(21, [[253, 'u32', time(o.start + o.stop[0] * 1000)], [0, 'enum', 0], [1, 'enum', 4]])
    f.add(21, [[253, 'u32', time(o.start + o.stop[1] * 1000)], [0, 'enum', 0], [1, 'enum', 0]])
  }
  for (const p of o.points) f.add(20, [[253, 'u32', time(o.start + p.sec * 1000)], [0, 's32', p.lat == null ? null : semi(p.lat)], [1, 's32', p.lon == null ? null : semi(p.lon)],
    [2, 'u16', p.alt == null ? null : (p.alt + 500) * 5], [3, 'u8', p.hr ?? null], [4, 'u8', p.cadence ?? null], [5, 'u32', p.d * 100], [6, 'u16', (p.speed / 3.6) * 1000], [7, 'u16', p.power ?? null]])
  for (let i = 0; i < (o.laps ?? 0); i++) {
    const size = last.sec / o.laps!
    f.add(19, [[253, 'u32', time(o.start + (i + 1) * size * 1000)], [2, 'u32', time(o.start + i * size * 1000)], [7, 'u32', size * 1000], [8, 'u32', size * 1000], [9, 'u32', (last.d / o.laps!) * 100], [15, 'u8', avg('hr')]])
  }
  f.add(18, [[253, 'u32', time(o.start + last.sec * 1000)], [2, 'u32', time(o.start)], [5, 'enum', code], [6, 'enum', 0], [7, 'u32', last.sec * 1000], [8, 'u32', (last.sec - paused) * 1000], [9, 'u32', last.d * 100],
    [11, 'u16', 500], [16, 'u8', avg('hr')], [17, 'u8', Math.max(...o.points.map(p => p.hr ?? 0))], [18, 'u8', avg('cadence')], [20, 'u16', avg('power')], [22, 'u16', 60], [24, 'u8', 34], [137, 'u8', 12], [168, 's32', o.load == null ? null : o.load * 65536]])
  if (o.vo2 || o.recovery) f.add(140, [[253, 'u32', time(o.start + last.sec * 1000)], [7, 'u32', o.vo2 ? (o.vo2 * 65536) / 3.5 : null], [9, 'u16', o.recovery ?? null]])
  return f.bytes()
}
// A steady hour with a gentle hill, used by several tests.
export function run(seconds = 3000, o: { pace?: number; hr?: (t: number) => number; every?: number; fast?: [number, number, number]; power?: (t: number) => number } = {}): Moment[] {
  const out: Moment[] = []
  let d = 0
  for (let t = 0; t <= seconds; t += o.every ?? 1) {
    const v = o.fast && t >= o.fast[0] && t < o.fast[1] ? o.fast[2] : 1000 / (o.pace ?? 300)
    if (t) d += v * (o.every ?? 1)
    out.push({ sec: t, speed: v * 3.6, d, hr: Math.round(o.hr?.(t) ?? 145), alt: 50 + 20 * Math.sin(t / 400), cadence: 85, lat: 50.8 + (d * 0.000006), lon: 5.18 + 0.003 * Math.sin(t / 300), power: o.power?.(t) })
  }
  return out
}
