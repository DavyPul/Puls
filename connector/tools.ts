import { garmin, privacy, validInput, validSelection, type GarminInput } from '../app/garmin-gateway'
import { parts } from '../app/delta'
import { validDate } from '../app/garmin'
import { iso, shift } from '../app/core'
import { Refused, type garminAccess } from './access'

type Schema = { type: 'object'; properties: Record<string, object>; required?: string[]; additionalProperties: false }
type Context = { key: string; access: ReturnType<typeof garminAccess> }
export type Tool = { name: string; title: string; description: string; inputSchema: Schema; run: (input: Record<string, unknown>, c: Context) => Promise<unknown> }

const date = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'Local calendar date, YYYY-MM-DD' }
// Used by the Puls page only: a sealed Garmin session, unreadable to anyone else.
const app = { ticket: { type: 'string', maxLength: 14000, description: 'Internal to the Puls page. Leave out.' }, app: { type: 'boolean', description: 'Internal to the Puls page. Leave out.' } }
const wrong = (message: string) => new Refused('INPUT', message)

async function ask(input: Record<string, unknown>, c: Context, request: Partial<GarminInput>) {
  if (!validInput(request)) throw wrong('Check the date, the number of days and the parts.')
  const selection = validSelection(request)
  if (selection) throw wrong(selection)
  let access = await c.access.token(c.key, input.ticket)
  let res = await garmin(request, access.token, { ...privacy })
  if (!res.ok && /GC-(DATA|FILE)-401/.test((await res.clone().json().catch(() => ({})) as { code?: string }).code ?? '')) {
    await c.access.drop(c.key)
    access = await c.access.token(c.key)
    res = await garmin(request, access.token, { ...privacy })
  }
  if (!res.ok) {
    const info = await res.json().catch(() => ({})) as { message?: string; code?: string }
    const pause = Number(res.headers.get('X-Puls-Pause'))
    throw new Refused(info.code ?? 'GC-DATA', info.message ?? 'Garmin did not answer.', pause === -1 ? 3600 : pause || undefined)
  }
  const session = input.app === true && (access.fresh || !input.ticket)
    ? { ticket: await c.access.ticket(c.key, access.token, access.until), until: access.until } : {}
  return { res, session }
}
async function json(input: Record<string, unknown>, c: Context, request: Partial<GarminInput>) {
  const { res, session } = await ask(input, c, request)
  return { ...(await res.json() as object), ...session }
}
const base64 = (b: Uint8Array) => {
  let s = ''
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192))
  return btoa(s)
}
async function outside(url: string, limit: number) {
  let res: Response
  try {
    res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(12000), headers: { 'User-Agent': 'Puls (personal health dashboard)' } })
  } catch { throw new Refused('OUTSIDE', 'The weather or map service did not answer.', 60) }
  if (res.status === 204) return new Uint8Array()
  if (!res.ok) throw new Refused('OUTSIDE-' + res.status, 'The weather or map service did not answer.', 60)
  const bytes = new Uint8Array(await res.arrayBuffer())
  if (bytes.length > limit) throw new Refused('OUTSIDE', 'The answer was too large.')
  return bytes
}
const number = (v: unknown, low: number, high: number, name: string) => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < low || v > high) throw wrong('Check ' + name + '.')
  return v
}

// Keep only the map layers that Puls draws. Buildings and shops are most of a tile.
const layers = new Set(['water', 'waterway', 'landcover', 'landuse', 'park', 'transportation', 'transportation_name', 'mountain_peak', 'place'])
export function trimTile(tile: Uint8Array) {
  const kept: Uint8Array[] = []
  let at = 0
  const uint = () => {
    let n = 0, factor = 1
    for (let i = 0; i < 6; i++) {
      const b = tile[at++]
      if (b == null) throw Error('tile')
      n += (b & 127) * factor
      if (b < 128) return n
      factor *= 128
    }
    throw Error('tile')
  }
  while (at < tile.length) {
    const start = at, tag = uint(), length = uint(), body = at
    if (tag !== 26 || body + length > tile.length) throw Error('tile')
    // The layer name is the first field with number 1 inside the layer.
    let name = ''
    while (at < body + length && !name) {
      const field = uint()
      if (field % 8 === 0) uint()
      else if (field % 8 === 2) {
        const size = uint()
        if (field === 10) name = new TextDecoder().decode(tile.subarray(at, at + size))
        at += size
      } else at += field % 8 === 1 ? 8 : 4
    }
    at = body + length
    if (layers.has(name)) kept.push(tile.subarray(start, at))
  }
  const out = new Uint8Array(kept.reduce((n, k) => n + k.length, 0))
  let n = 0
  for (const k of kept) { out.set(k, n); n += k.length }
  return out
}
const gzip = async (b: Uint8Array) => new Uint8Array(await new Response(new Blob([b as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer())

export const tools: Tool[] = [
  {
    name: 'puls_status', title: 'Check the Garmin connection',
    description: 'Checks whether this server can reach the Garmin account. Returns ready:true, or the reason why not. Reads no health data.',
    inputSchema: { type: 'object', properties: { ...app }, additionalProperties: false },
    async run(input, c) {
      const access = await c.access.token(c.key, input.ticket)
      return { ready: true, server: 1, until: access.until,
        ...(input.app === true && (access.fresh || !input.ticket) ? { ticket: await c.access.ticket(c.key, access.token, access.until) } : {}) }
    },
  },
  {
    name: 'puls_day', title: 'Read one day from Garmin',
    description: 'Reads one day of the user\'s own Garmin Connect data: sleep (minutes per stage, score), overnight HRV (ms), resting heart rate, breathing, SpO2, skin temperature deviation, stress, Body Battery with what charged or drained it, steps, calories, weight and activities. All durations are minutes, clock times are minutes after local midnight. Missing fields were not measured. Not medical data.',
    inputSchema: { type: 'object', properties: { date, parts: { type: 'array', items: { enum: [...parts] }, description: 'Optional subset. Leave out for everything.' }, ...app }, required: ['date'], additionalProperties: false },
    run: (input, c) => json(input, c, { date: String(input.date), days: 1, metric: 'delta', parts: (input.parts as GarminInput['parts']) ?? [...parts] }),
  },
  {
    name: 'puls_range', title: 'Read a period from Garmin',
    description: 'Reads up to 28 days of daily summaries and all activities in that period from the user\'s own Garmin Connect account. For a longer period, call it again with an earlier end date.',
    inputSchema: { type: 'object', properties: { end: { ...date, description: 'Last day of the period, YYYY-MM-DD' }, days: { type: 'integer', minimum: 1, maximum: 28 }, ...app }, required: ['end', 'days'], additionalProperties: false },
    run: (input, c) => json(input, c, { date: String(input.end), days: Number(input.days), metric: 'window' }),
  },
  {
    name: 'puls_activities', title: 'Read older activities from Garmin',
    description: 'Reads activities from newest to oldest, up to 400 per call, starting at position "start" (0 is the newest). "next" in the answer is the start of the next call, or null at the end.',
    inputSchema: { type: 'object', properties: { start: { type: 'integer', minimum: 0 }, ...app }, required: ['start'], additionalProperties: false },
    run: (input, c) => json(input, c, { date: shift(iso(new Date()), 0), days: 3, cursor: Number(input.start) }),
  },
  {
    name: 'puls_extra', title: 'Read zones, VO2 max, steps or one night',
    description: 'Reads one specific thing from Garmin: "zones" (heart rate zones per sport), "vo2" (VO2 max history, days 28, 84, 182 or 365), "steps" (daily steps, days 1 to 7) or "sleep" (one night in detail, days 1).',
    inputSchema: { type: 'object', properties: { kind: { enum: ['zones', 'vo2', 'steps', 'sleep'] }, date, days: { type: 'integer', minimum: 1, maximum: 365 }, ...app }, required: ['kind', 'date'], additionalProperties: false },
    run: (input, c) => json(input, c, { date: String(input.date), days: input.days == null ? 1 : Number(input.days), metric: input.kind as GarminInput['metric'] }),
  },
  {
    name: 'puls_file', title: 'Read the original file of an activity',
    description: 'For the Puls page: the original recording (FIT, zipped) of one activity as base64, in slices. Use puls_day or puls_range to read activity results instead.',
    inputSchema: { type: 'object', properties: { id: { type: 'string', pattern: '^\\d{1,20}$' }, offset: { type: 'integer', minimum: 0 }, length: { type: 'integer', minimum: 1000, maximum: 3000000 }, ...app }, required: ['id'], additionalProperties: false },
    async run(input, c) {
      const { res, session } = await ask(input, c, { date: iso(new Date()), days: 3, file: String(input.id) })
      const all = new Uint8Array(await res.arrayBuffer())
      if (all.length > 24000000) throw new Refused('GC-FILE-SIZE', 'This recording is too large.')
      const offset = Math.min(all.length, Number(input.offset ?? 0)), length = Number(input.length ?? 400000)
      return { total: all.length, offset, data: base64(all.subarray(offset, offset + length)), ...session }
    },
  },
  {
    name: 'puls_weather', title: 'Read the weather for a place and day',
    description: 'Hourly temperature, wind, rain and sunshine from Open-Meteo for a place rounded to about 10 km. Sends no health data.',
    inputSchema: { type: 'object', properties: { lat: { type: 'number', minimum: -90, maximum: 90 }, lon: { type: 'number', minimum: -180, maximum: 180 }, start: date, end: date }, required: ['lat', 'lon', 'start', 'end'], additionalProperties: false },
    async run(input) {
      const lat = number(input.lat, -90, 90, 'lat').toFixed(1), lon = number(input.lon, -180, 180, 'lon').toFixed(1)
      const start = String(input.start), end = String(input.end)
      if (!validDate(start) || !validDate(end) || end < start || end > shift(start, 8)) throw wrong('Check the dates.')
      const recent = Date.now() - Date.parse(start) < 9 * 864e5
      const query = new URLSearchParams({ latitude: lat, longitude: lon, start_date: start, end_date: end, timeformat: 'unixtime', timezone: 'GMT',
        hourly: 'temperature_2m,wind_speed_10m,wind_direction_10m,rain,sunshine_duration' })
      const raw = await outside((recent ? 'https://api.open-meteo.com/v1/forecast?' : 'https://archive-api.open-meteo.com/v1/archive?') + query, 400000)
      return { hourly: (JSON.parse(new TextDecoder().decode(raw)) as { hourly: unknown }).hourly }
    },
  },
  {
    name: 'puls_map', title: 'Read street map tiles',
    description: 'For the Puls page: up to 12 OpenStreetMap vector tiles (OpenFreeMap), gzipped and as base64, to draw streets behind a route. Sends no health data.',
    inputSchema: { type: 'object', properties: { tiles: { type: 'array', minItems: 1, maxItems: 12, items: { type: 'string', pattern: '^\\d{1,2}/\\d{1,5}/\\d{1,5}$' } } }, required: ['tiles'], additionalProperties: false },
    async run(input) {
      const list = Array.isArray(input.tiles) ? input.tiles.slice(0, 12).map(String) : []
      for (const key of list) {
        const [z, x, y] = key.split('/').map(Number)
        if (!/^\d{1,2}\/\d{1,5}\/\d{1,5}$/.test(key) || z > 14 || x >= 2 ** z || y >= 2 ** z) throw wrong('Check the tiles.')
      }
      if (!list.length) throw wrong('Check the tiles.')
      const found = await Promise.allSettled(list.map(key => outside('https://tiles.openfreemap.org/planet/latest/' + key + '.pbf', 2500000)))
      const tiles: Record<string, string> = {}
      for (const [i, f] of found.entries()) {
        if (f.status !== 'fulfilled') continue
        try { tiles[list[i]] = base64(await gzip(trimTile(f.value))) } catch { /* An unreadable tile counts as missing. */ }
      }
      if (!Object.keys(tiles).length) throw new Refused('OUTSIDE', 'The map service did not answer.', 60)
      return { tiles }
    },
  },
]
