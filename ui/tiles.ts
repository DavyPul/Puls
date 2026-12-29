// Draws open street map data ourselves, from vector tiles: the same map in
// Claude and on a Site, in the colours of Puls, without a map library.
export type Layer = { kind: 'green' | 'water' | 'stream' | 'path' | 'street' | 'road' | 'main' | 'rail'; lines: number[][]; fill: boolean }
export type Label = { x: number; y: number; name: string; rank: number }
export type Tile = { extent: number; layers: Layer[]; labels: Label[]; paths?: Map<Layer, Path2D> }
const text = new TextDecoder()
function reader(b: Uint8Array) {
  let at = 0
  const uint = () => {
    let n = 0, factor = 1
    for (let i = 0; i < 10; i++) {
      if (at >= b.length) throw Error('tile')
      const v = b[at++]
      n += (v & 127) * factor
      if (v < 128) return n
      factor *= 128
    }
    throw Error('tile')
  }
  return { uint, more: () => at < b.length, each(fn: (field: number, value: number | Uint8Array) => void) {
    while (at < b.length) {
      const tag = uint(), wire = tag % 8
      if (wire === 0) fn(Math.floor(tag / 8), uint())
      else {
        const size = wire === 2 ? uint() : wire === 1 ? 8 : 4
        if (at + size > b.length) throw Error('tile')
        fn(Math.floor(tag / 8), b.subarray(at, at + size))
        at += size
      }
    }
  } }
}
const zig = (v: number) => (v % 2 ? -(v + 1) / 2 : v / 2)
function geometry(b: Uint8Array): number[][] {
  const r = reader(b), out: number[][] = []
  let x = 0, y = 0, line: number[] = []
  while (r.more()) {
    const n = r.uint(), command = n % 8, count = Math.floor(n / 8)
    if (command === 7) { if (line.length) line.push(line[0], line[1]); continue }
    for (let i = 0; i < count; i++) {
      x += zig(r.uint())
      y += zig(r.uint())
      if (command === 1) { line = []; out.push(line) }
      line.push(x, y)
    }
  }
  return out
}
function kindOf(layer: string, c: string): Layer['kind'] | undefined {
  if (layer === 'water') return 'water'
  if (layer === 'waterway') return 'stream'
  if (layer === 'park') return 'green'
  if (layer === 'landcover') return c === 'wood' || c === 'grass' ? 'green' : undefined
  if (layer === 'landuse') return c === 'cemetery' || c === 'pitch' || c === 'stadium' ? 'green' : undefined
  if (layer !== 'transportation') return
  if (/^(motorway|trunk)/.test(c)) return 'main'
  if (/^(primary|secondary)/.test(c)) return 'road'
  if (/^(tertiary|minor|service|busway)/.test(c)) return 'street'
  if (/^(path|track)/.test(c)) return 'path'
  if (c === 'rail') return 'rail'
}
export function decode(bytes: Uint8Array): Tile {
  const tile: Tile = { extent: 4096, layers: [], labels: [] }, groups = new Map<string, Layer>()
  if (!bytes.length) return tile
  reader(bytes).each((f, value) => {
    if (f !== 3 || typeof value === 'number') return
    let name = ''
    const keys: string[] = [], values: (string | number)[] = [], features: Uint8Array[] = []
    reader(value).each((k, v) => {
      if (typeof v === 'number') { if (k === 5) tile.extent = v; return }
      if (k === 1) name = text.decode(v)
      if (k === 2) features.push(v)
      if (k === 3) keys.push(text.decode(v))
      if (k === 4) { let s: string | number = ''; reader(v).each((a, b) => { if (a === 1 && typeof b !== 'number') s = text.decode(b); else if (typeof b === 'number') s = b }); values.push(s) }
    })
    if (features.length > 60000) return
    for (const feature of features) {
      let type = 0, tags: Uint8Array | undefined, shape: Uint8Array | undefined
      reader(feature).each((k, v) => { if (k === 3 && typeof v === 'number') type = v; if (k === 2 && typeof v !== 'number') tags = v; if (k === 4 && typeof v !== 'number') shape = v })
      if (!shape) continue
      const props: Record<string, string | number> = {}
      if (tags) { const r = reader(tags); while (r.more()) { const k = keys[r.uint()], v = values[r.uint()]; if (k && v != null) props[k] = v } }
      if (name === 'place' && type === 1) {
        const [p] = geometry(shape), label = String(props['name:nl'] ?? props.name ?? ''), rank = { city: 1, town: 2, village: 3, suburb: 4, hamlet: 5 }[String(props.class)]
        if (p && label && rank) tile.labels.push({ x: p[0], y: p[1], name: label, rank })
        continue
      }
      const kind = kindOf(name, String(props.class ?? props.subclass ?? ''))
      if (!kind || type === 1) continue
      const fill = type === 3, id = kind + fill
      let layer = groups.get(id)
      if (!layer) { layer = { kind, fill, lines: [] }; groups.set(id, layer) }
      layer.lines.push(...geometry(shape))
    }
  })
  const order: Layer['kind'][] = ['green', 'water', 'stream', 'path', 'rail', 'street', 'road', 'main']
  tile.layers = [...groups.values()].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))
  return tile
}
// Web Mercator, with the whole world as a square of side one.
export const project = (lon: number, lat: number) => { const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180); return { x: lon / 360 + 0.5, y: 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI) } }
export type View = { x: number; y: number; zoom: number }
export function fit(points: { x: number; y: number }[], width: number, height: number, pad = 26): View {
  let a = 1, b = 0, c = 1, d = 0
  for (const p of points) { a = Math.min(a, p.x); b = Math.max(b, p.x); c = Math.min(c, p.y); d = Math.max(d, p.y) }
  const scale = Math.min((width - 2 * pad) / Math.max(1e-9, b - a), (height - 2 * pad) / Math.max(1e-9, d - c))
  return { x: (a + b) / 2, y: (c + d) / 2, zoom: Math.min(16.5, Math.log2(scale / 256)) }
}
export function needed(view: View, width: number, height: number) {
  const z = Math.max(0, Math.min(14, Math.round(view.zoom))), n = 2 ** z, scale = 256 * 2 ** view.zoom, out: string[] = []
  for (let x = Math.floor((view.x - width / 2 / scale) * n); x <= Math.floor((view.x + width / 2 / scale) * n); x++)
    for (let y = Math.floor((view.y - height / 2 / scale) * n); y <= Math.floor((view.y + height / 2 / scale) * n); y++)
      if (x >= 0 && y >= 0 && x < n && y < n) out.push(z + '/' + x + '/' + y)
  return out.slice(0, 40)
}
const paint = {
  dark: { ground: '#17233a', green: '#1a3140', water: '#1c4468', stream: '#1c4468', path: '#33445f', rail: '#33445f', street: '#3a4c69', road: '#56698a', main: '#7184a5', text: '#b4c1d6', halo: '#131d30' },
  light: { ground: '#eef2f7', green: '#d5e8d9', water: '#b5d5f0', stream: '#b5d5f0', path: '#d5cdbd', rail: '#c5ccd6', street: '#ffffff', road: '#ffffff', main: '#f8dfae', text: '#42526b', halo: '#ffffff' },
}
const widths = { path: 1, rail: 1, street: 1.4, road: 2.6, main: 3.6, stream: 1.4 } as const
export function draw(ctx: CanvasRenderingContext2D, tiles: Map<string, Tile>, view: View, width: number, height: number, ratio: number, mode: 'dark' | 'light') {
  const color = paint[mode], scale = 256 * 2 ** view.zoom, grow = Math.max(0.7, Math.min(3, 2 ** ((view.zoom - 13) * 0.55)))
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.fillStyle = color.ground
  ctx.fillRect(0, 0, width, height)
  const labels: { x: number; y: number; name: string; rank: number }[] = []
  for (const key of needed(view, width, height)) {
    const tile = tiles.get(key)
    if (!tile) continue
    const [z, tx, ty] = key.split('/').map(Number), size = scale / 2 ** z, unit = size / tile.extent, ox = width / 2 + (tx / 2 ** z - view.x) * scale, oy = height / 2 + (ty / 2 ** z - view.y) * scale
    ctx.save()
    ctx.beginPath()
    ctx.rect(ox, oy, size + 0.5, size + 0.5)
    ctx.clip()
    ctx.transform(unit, 0, 0, unit, ox, oy)
    tile.paths ??= new Map()
    for (const layer of tile.layers) {
      let path = tile.paths.get(layer)
      if (!path) {
        path = new Path2D()
        for (const line of layer.lines) for (let i = 0; i < line.length; i += 2) { if (i) path.lineTo(line[i], line[i + 1]); else path.moveTo(line[i], line[i + 1]) }
        tile.paths.set(layer, path)
      }
      if (layer.fill) { ctx.fillStyle = color[layer.kind]; ctx.fill(path, 'evenodd') }
      else if (layer.kind !== 'green' && layer.kind !== 'water') {
        ctx.lineWidth = (widths[layer.kind] * grow) / unit
        ctx.lineJoin = 'round'
        ctx.strokeStyle = color[layer.kind]
        ctx.stroke(path)
      }
    }
    ctx.restore()
    for (const l of tile.labels) labels.push({ ...l, x: ox + l.x * unit, y: oy + l.y * unit })
  }
  // Place names, the biggest first, never on top of each other.
  ctx.font = '600 12px "DM Sans Variable",system-ui,sans-serif'
  ctx.textAlign = 'center'
  const boxes: [number, number, number][] = []
  for (const l of labels.sort((a, b) => a.rank - b.rank)) {
    const half = ctx.measureText(l.name).width / 2 + 6
    if (l.x < half || l.x > width - half || l.y < 14 || l.y > height - 14 || (l.rank > 3 && view.zoom < 13) || boxes.some(b => Math.abs(b[0] - l.x) < b[2] + half && Math.abs(b[1] - l.y) < 18)) continue
    boxes.push([l.x, l.y, half])
    ctx.lineWidth = 3
    ctx.strokeStyle = color.halo
    ctx.strokeText(l.name, l.x, l.y)
    ctx.fillStyle = color.text
    ctx.fillText(l.name, l.x, l.y)
  }
}
