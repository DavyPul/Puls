import { gunzipSync } from 'fflate'
import { combine, shift, type Data, type Day } from '../app/core'
import type { Part } from '../app/delta'
import { bytes as decode } from '../health/track'
import { book, noteLimit, read, storeLocal } from '../app/store'
import { LinkError, type Ask, type Gateway, type Host, type Hourly, type Result } from './host'
import { Mirror, type Database } from './mirror'
import { memory, type Repo } from './puls'

// Puls as a private page in Claude: Garmin goes through the owner's own
// connector, data is kept in the page's private database and in this browser,
// and questions go to Claude itself.
type McpError = { code: string; message?: string; retryable?: boolean; retryAfterMs?: number; result?: { content?: { type: string; text?: string }[] } }
export type Mcp = { callTool(server: string, tool: string, input?: unknown, options?: { signal?: AbortSignal }): Promise<{ payload?: unknown }> }
type Sample = ((input: string, options: object) => Promise<{ text: string }>)
type Runtime = { use(name: string): Promise<unknown> }
export const server = 'Puls'

const wait = (ms: number) => new Promise<void>(ok => setTimeout(ok, ms))
const within = <T,>(job: Promise<T>, ms: number) => Promise.race([job.catch(() => undefined), wait(ms).then(() => undefined)])

export function gateway(mcp: Mcp | undefined, delays = [3000, 4000, 5000, 6000, 8000, 10000, 12000, 15000, 20000]): Gateway & { call: <T>(tool: string, input: object) => Promise<T> } {
  let ticket: { ticket: string; until: number } | undefined, ready = 0
  try { ticket = JSON.parse(localStorage.getItem('puls.ticket') ?? 'null') ?? undefined } catch { /* No storage in this view. */ }
  const keep = (next?: { ticket?: string; until?: number }) => {
    if (!next?.ticket || !next.until) return
    ticket = { ticket: next.ticket, until: next.until }
    try { localStorage.setItem('puls.ticket', JSON.stringify(ticket)) } catch { /* The next visit simply asks for a new one. */ }
  }
  function explain(e: McpError): LinkError {
    switch (e?.code) {
      case 'needs_reauth': return new LinkError({ kind: 'reconnect' })
      case 'server_not_connected': case 'server_not_found': return new LinkError({ kind: 'connect' })
      case 'selection_required': return new LinkError({ kind: 'choose' })
      // Declined at the first question, or not answered.
      case 'approval_required': case 'consent_required': case 'not_in_manifest': return new LinkError({ kind: 'approve' })
      case 'not_granted': case 'capability_disabled': case 'capability_removed': case 'blocked_by_policy': case 'held_export': case 'self_only':
        return new LinkError({ kind: 'blocked', code: e.code })
      case 'tool_error': {
        let info: { code?: string; retryInSeconds?: number } = {}
        try { info = JSON.parse(e.result?.content?.find(c => c.type === 'text')?.text ?? '{}') } catch { /* A plain sentence instead of JSON. */ }
        if (/^GC-(AUTH|DATA|FILE)-429$/.test(info.code ?? '')) return new LinkError({ kind: 'pause', code: info.code, until: noteLimit(info.retryInSeconds) })
        if (info.code?.startsWith('GC-AUTH')) return new LinkError({ kind: 'refused', code: info.code, until: Date.now() + 1000 * (info.retryInSeconds ?? 60) })
        return new LinkError({ kind: 'server', code: info.code })
      }
      case 'rate_limited': return new LinkError({ kind: 'pause', code: e.code, until: Date.now() + Math.max(5000, e.retryAfterMs ?? 30000) })
      default: return new LinkError({ kind: typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'server', code: e?.code })
    }
  }
  const sleeping = (e: McpError) => e?.code === 'server_unavailable' || e?.code === 'upstream_error'
  async function call<T>(tool: string, input: object, tries = 2): Promise<T> {
    if (!mcp) throw new LinkError({ kind: 'blocked' })
    for (let i = 0; ; i++) {
      try {
        const own = tool === 'puls_weather' || tool === 'puls_map' ? {} : { app: true, ...(ticket && ticket.until > Date.now() + 60000 ? { ticket: ticket.ticket } : {}) }
        const { payload } = await mcp.callTool(server, tool, { ...input, ...own })
        if (!payload || typeof payload !== 'object') throw { code: 'upstream_error' }
        keep(payload as { ticket?: string; until?: number })
        ready = Date.now()
        return payload as T
      } catch (e) {
        const error = e as McpError
        // A refresh that hits a sleeping server can look like a lapsed sign-in.
        if (i < tries && (sleeping(error) || error.code === 'needs_reauth')) { await wait(Math.max(delays[Math.min(i, delays.length - 1)], error.retryAfterMs ?? 0)); continue }
        if (error?.code === 'response_too_large') throw error
        throw e instanceof LinkError ? e : explain(error)
      }
    }
  }
  const self: Gateway & { call: typeof call } = {
    call,
    async ready() {
      if (Date.now() - ready < 6e5) return
      for (let i = 0; ; i++) {
        try { await call('puls_status', {}, 0); return } catch (e) {
          const link = e instanceof LinkError ? e : undefined
          const maybe = link?.problem.kind === 'reconnect' ? i < 2 : link?.problem.kind === 'server' && !link.problem.code?.startsWith('GC')
          if (!maybe || i >= delays.length) throw e
          self.waiting?.()
          await wait(delays[i])
        }
      }
    },
    async day(date: string, parts: Part[], preview?: (d: Day) => void) {
      const top: Part[] = ['summary', 'energy'], quick = parts.filter(p => top.includes(p)), rest = parts.filter(p => !top.includes(p))
      if (!preview || quick.length < 2 || !rest.length) return call<Result>('puls_day', { date, parts })
      // The numbers on top of the screen first, the slower rest right after.
      const first = await call<Result>('puls_day', { date, parts: quick })
      const day = first.data.days.find(d => d.date === date)
      if (day) preview(day)
      if (first.retryInSeconds != null) return first
      const second = await call<Result>('puls_day', { date, parts: rest })
      return { ...second, data: combine(first.data, second.data), warnings: [...new Set([...first.warnings, ...second.warnings])] }
    },
    async range(end: string, days: number): Promise<Result> {
      try { return await call<Result>('puls_range', { end, days }) } catch (e) {
        if ((e as McpError).code !== 'response_too_large') throw e
        if (days <= 1) throw new LinkError({ kind: 'server', code: 'SIZE' })
        const half = Math.ceil(days / 2)
        const [a, b] = [await self.range(end, half), await self.range(shift(end, -half), days - half)]
        return { data: combine(b.data, a.data), warnings: [...new Set([...a.warnings, ...b.warnings])], retryInSeconds: a.retryInSeconds ?? b.retryInSeconds }
      }
    },
    page: (start: number) => call<{ data: Data; next: number | null; skipped: number }>('puls_activities', { start }),
    zones: async (date: string) => (await call<{ zones: import('../app/garmin').HeartZones[] }>('puls_extra', { kind: 'zones', date })).zones,
    async file(id: string) {
      let length = 400000, at = 0, whole: Uint8Array | undefined
      for (;;) {
        try {
          const part = await call<{ total: number; offset: number; data: string }>('puls_file', { id, offset: at, length }), piece = decode(part.data)
          whole ??= new Uint8Array(part.total)
          whole.set(piece, at)
          at += piece.length
          if (at >= whole.length || !piece.length) return whole
        } catch (e) {
          if ((e as McpError).code !== 'response_too_large' || length < 20000) throw e instanceof LinkError ? e : new LinkError({ kind: 'server', code: 'SIZE' })
          length = Math.floor(length / 2)
        }
      }
    },
  }
  return self
}

export async function claude(runtime: Runtime | undefined, connector?: string): Promise<{ host: Host; repo: Repo; lasting: boolean }> {
  const ability = <T,>(name: string, ms: number) => (runtime ? within(runtime.use(name) as Promise<T | null>, ms) : Promise.resolve(undefined))
  const [mcp, db, user] = await Promise.all([ability<Mcp>('mcp', 15000), ability<Database>('db', 12000), ability<{ id(): Promise<string | null> }>('user', 12000)])
  const id = user ? await within(user.id(), 5000) : undefined
  const garmin = gateway(mcp ?? undefined)
  const mirror = db && id ? new Mirror(db, id) : undefined
  const host: Host = {
    kind: 'claude', garmin, mirror, tracks: mirror?.tracks, connector,
    async ask() {
      const sample = await ability<Sample>('sample', 15000)
      if (!sample) return
      const ask: Ask = async (prompt, { onText, signal }) => (await sample(prompt, { onText: ({ text }: { text: string }) => onText(text), signal, modelTier: 'default', cache: false })).text
      return ask
    },
    async save(name, file) {
      const downloads = await ability<{ save(o: { filename: string; data: Blob }): Promise<unknown> }>('downloads', 8000)
      if (!downloads) throw Object.assign(Error('No downloads here.'), { code: 'unavailable' })
      await downloads.save({ filename: name, data: file })
    },
    weather: async (lat, lon, start, end) => (await garmin.call<{ hourly: Hourly }>('puls_weather', { lat, lon, start, end })).hourly,
    async tiles(keys, signal) {
      const out = new Map<string, Uint8Array>()
      for (let i = 0; i < keys.length && !signal.aborted; i += 6) {
        const part = await garmin.call<{ tiles: Record<string, string> }>('puls_map', { tiles: keys.slice(i, i + 6) }).catch(() => undefined)
        for (const [k, v] of Object.entries(part?.tiles ?? {})) out.set(k, gunzipSync(decode(v)))
      }
      return out
    },
  }
  try {
    const records = await Promise.race([book(), wait(6000).then(() => { throw Error('IndexedDB did not answer.') })])
    return { host, lasting: true, repo: { read: () => records.read(), save: s => records.save(s), changed: () => records.changed(), paths: (ids, keep) => records.paths(ids, keep), note: { get: k => read(k), set: (k, v) => storeLocal(k, v) } } }
  } catch { return { host, repo: memory(), lasting: false } }
}
