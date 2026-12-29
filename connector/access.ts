import { exchangeKey } from '../app/garmin-gateway'
import { digest, type Sealer } from './seal'

export class Refused extends Error {
  constructor(public code: string, message: string, public retry?: number, public status = 0) { super(message) }
}
type Held = { token?: string; until: number; retryAt: number; failures: number; error?: Refused }
export type Relay = { url: string; secret?: string }
export type Reach = { garmin: 'open' | 'refused' | 'busy'; code?: string }

// A Garmin token lasts 24 hours and may be requested only a limited number of
// times. It lives in memory here and, sealed, in the page that asked for it,
// so a sleeping server does not need a new one each time it wakes up.
export function garminAccess(box: Sealer, relay?: Relay) {
  const held = new Map<string, Held>()
  const busy = new Map<string, Promise<Held>>()
  let probe: { until: number; result: Promise<Reach> } | undefined
  async function exchange(key: string, h: Held) {
    const result = await exchangeKey(key, relay)
    if (!(result instanceof Response)) {
      const seconds = Math.min(result.ttl ?? expiry(result.token, result.start) ?? 86400, 86400)
      return { token: result.token, until: result.start + (seconds - 300) * 1000, retryAt: 0, failures: 0 }
    }
    const info = await result.json() as { message: string; code?: string }
    const pause = Number(result.headers.get('X-Puls-Pause'))
    const failures = h.failures + 1
    const wait = pause === -1 ? 3600 : Math.max(pause || 0, result.status === 403 ? 600 : Math.min(3600, 60 * 2 ** Math.min(5, failures - 1)))
    const upstream = Number(info.code?.match(/^GC-AUTH-(\d+)$/)?.[1]) || 0
    return { until: 0, failures, retryAt: Date.now() + wait * 1000, error: new Refused(info.code ?? 'GC-AUTH', info.message, wait, upstream) }
  }
  return {
    async token(key: string, ticket?: unknown): Promise<{ token: string; until: number; fresh: boolean }> {
      const id = await digest(key), now = Date.now()
      const h = held.get(id) ?? { until: 0, retryAt: 0, failures: 0 }
      if (h.token && h.until > now) return { token: h.token, until: h.until, fresh: false }
      const own = await box.open<{ t: string; k: string; u: number }>('ticket', ticket)
      if (own && own.k === id && own.u > now) {
        held.set(id, { token: own.t, until: own.u, retryAt: 0, failures: 0 })
        return { token: own.t, until: own.u, fresh: false }
      }
      if (h.error && h.retryAt > now) throw new Refused(h.error.code, h.error.message, Math.ceil((h.retryAt - now) / 1000), h.error.status)
      let job = busy.get(id)
      if (!job) {
        job = exchange(key, h).finally(() => busy.delete(id))
        busy.set(id, job)
      }
      const next = await job
      if (held.size > 200) held.clear()
      held.set(id, next)
      if (!next.token) throw next.error
      return { token: next.token, until: next.until, fresh: true }
    },
    async ticket(key: string, token: string, until: number) {
      return box.seal('ticket', { t: token, k: await digest(key), u: until }, Math.max(1, Math.floor((until - Date.now()) / 1000)))
    },
    // Does Garmin talk to this server at all? Asked with a key that cannot
    // exist: "unknown key" means yes. Garmin turns many data centres away with
    // an empty error, whatever the key. Asked once an hour at most.
    reach() {
      if (!probe || probe.until < Date.now()) probe = { until: Date.now() + 36e5, result: exchangeKey('puls-reach-test', relay).then(async (r): Promise<Reach> => {
        if (!(r instanceof Response)) return { garmin: 'open' }
        const code = (await r.json() as { code?: string }).code ?? ''
        return { garmin: /-40[013]$/.test(code) ? 'open' : /-429$/.test(code) ? 'busy' : 'refused', code }
      }) }
      return probe.result
    },
    // Garmin rejected a token before its time: forget it, so the next call asks anew.
    async drop(key: string) { held.delete(await digest(key)) },
  }
}
// The token is a JWT. Read only its expiry, never trust anything else in it.
function expiry(token: string, start: number) {
  try {
    const body = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: number }
    if (body.exp && Number.isFinite(body.exp)) return Math.max(60, body.exp - Math.floor(start / 1000))
  } catch { /* An opaque token simply uses the documented 24 hours. */ }
}
