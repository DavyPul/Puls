import type { Data } from '../app/core'
import { send } from '../app/cloud-client'
import { readLiveSync } from '../app/live-sync'
import { book, clearTicket, forget, GarminError, read, recall, remember, remote, resumeGarmin, SiteSessionExpired, storeLocal } from '../app/store'
import type { GarminInput } from '../app/garmin-gateway'
import { LinkError, type Host, type Hourly, type Result } from './host'
import { memory, type Repo } from './puls'

// Puls as a ChatGPT Site: Garmin goes through the site's own route, the key
// stays encrypted in this browser and the online copy is the owner's choice.
export async function sites(): Promise<{ host: Host; repo: Repo; lasting: boolean }> {
  let key = ''
  const translate = (e: unknown): never => {
    if (e instanceof SiteSessionExpired) throw new LinkError({ kind: 'session' })
    if (e instanceof GarminError) {
      const code = e.message.match(/\((GC-[A-Z0-9-]+)\)/)?.[1]
      if (e.status === 403) throw new LinkError({ kind: 'reconnect', code })
      if (e.status === 429) throw new LinkError({ kind: 'pause', until: e.until, code })
      if (code?.startsWith('GC-AUTH-5')) throw new LinkError({ kind: 'refused', until: e.until, code })
      throw new LinkError({ kind: 'server', code: code ?? String(e.status) })
    }
    throw new LinkError({ kind: navigator.onLine === false || e instanceof TypeError ? 'offline' : 'server' })
  }
  async function ask(o: { date: string; days?: number; metric?: GarminInput['metric']; parts?: GarminInput['parts']; file?: string; cursor?: number; live?: boolean }) {
    if (!key) throw new LinkError({ kind: 'connect' })
    try { return await remote(key, o.date, o.days ?? 1, o.file, o.cursor, o.metric, o.parts, o.live) } catch (e) { return translate(e) }
  }
  const body = async <T,>(res: Response) => { try { return await res.json() as T } catch (e) { return translate(e) } }
  const today = () => new Date().toLocaleDateString('sv')
  const host: Host = {
    kind: 'sites', online: send,
    garmin: {
      ready: async () => { if (!key) throw new LinkError({ kind: 'connect' }) },
      async day(date, parts, preview) {
        const res = await ask({ date, metric: 'delta', parts, live: !!preview })
        try { return await readLiveSync(res, date, d => preview?.(d)) } catch (e) { return translate(e) }
      },
      range: async (end, days) => body<Result>(await ask({ date: end, days, metric: 'window' })),
      page: async start => body<{ data: Data; next: number | null; skipped: number }>(await ask({ date: today(), days: 7, cursor: start })),
      zones: async date => (await body<{ zones: import('../app/garmin').HeartZones[] }>(await ask({ date, metric: 'zones' }))).zones,
      file: async id => new Uint8Array(await (await ask({ date: today(), days: 3, file: id })).arrayBuffer()),
    },
    keys: {
      known: () => !!key,
      async connect(next, keep) {
        resumeGarmin()
        const before = key
        key = next.trim()
        // One cheap question proves the key before it replaces the old one.
        try { await ask({ date: today(), days: 1, metric: 'steps' }) } catch (e) { key = before; clearTicket(); throw e }
        await forget().catch(() => {})
        if (keep) await remember(key).catch(() => {})
      },
      async forget() { key = ''; clearTicket(); await forget().catch(() => {}) },
    },
    async save(name, file) {
      const url = URL.createObjectURL(file), a = document.createElement('a')
      a.href = url
      a.download = name
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 60000)
    },
    async weather(lat, lon, start, end) {
      const recent = Date.now() - Date.parse(start) < 9 * 864e5
      const query = new URLSearchParams({ latitude: lat.toFixed(1), longitude: lon.toFixed(1), start_date: start, end_date: end, timeformat: 'unixtime', timezone: 'GMT',
        hourly: 'temperature_2m,wind_speed_10m,wind_direction_10m,rain,sunshine_duration' })
      const res = await fetch((recent ? 'https://api.open-meteo.com/v1/forecast?' : 'https://archive-api.open-meteo.com/v1/archive?') + query,
        { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(14000) })
      if (!res.ok) throw Error('weather')
      return (await res.json() as { hourly: Hourly }).hourly
    },
    async tiles(keys, signal) {
      const out = new Map<string, Uint8Array>()
      await Promise.all(keys.map(async k => {
        const res = await fetch('https://tiles.openfreemap.org/planet/latest/' + k + '.pbf', { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', signal }).catch(() => undefined)
        if (res?.ok) out.set(k, res.status === 204 ? new Uint8Array() : new Uint8Array(await res.arrayBuffer()))
      }))
      return out
    },
  }
  try {
    const records = await book()
    key = await recall().catch(() => '')
    return { host, lasting: true, repo: { read: () => records.read(), save: s => records.save(s), changed: () => records.changed(), paths: (ids, keep) => records.paths(ids, keep), note: { get: k => read(k), set: (k, v) => storeLocal(k, v) } } }
  } catch { return { host, repo: memory(), lasting: false } }
}
