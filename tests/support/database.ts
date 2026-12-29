import type { Database, Doc } from '../../client/mirror'

// An in-memory stand-in for the page database in Claude: last writer wins,
// leases are cooperative, documents are capped and reads return copies.
type Body = Record<string, unknown>
export class FakeDatabase {
  docs = new Map<string, Body>()
  leases = new Map<string, { holder: string; until: number }>()
  watchers = new Map<string, Set<() => void>>()
  writes: string[] = []
  reads: string[] = []
  offline = false
  cached = false
  delay = 0
  private async turn() {
    await new Promise(ok => setTimeout(ok, this.delay))
    if (this.offline) throw Object.assign(Error('unavailable'), { code: 'unavailable' })
  }
  private snap(path: string) {
    const body = this.docs.get(path)
    return { id: path.split('/').at(-1)!, exists: !!body, data: () => (body ? structuredClone(body) : undefined), metadata: { fromCache: this.cached, hasPendingWrites: false } }
  }
  open(): Database {
    const check = (path: string, even: boolean) => {
      const parts = path.split('/')
      if ((parts.length % 2 === 0) !== even || parts.some(p => !/^[\w.~:@+-]{1,200}$/.test(p) || p === '.' || p === '..')) throw new TypeError('Bad path ' + path)
      return path
    }
    const doc = (raw: string): Doc => {
      const path = check(raw, true)
      return {
        get: async () => { this.reads.push(path); await this.turn(); return this.snap(path) },
        set: async data => {
          await this.turn()
          if (JSON.stringify(data).length > 256 * 1024) throw Object.assign(Error('too large'), { code: 'invalid_argument' })
          this.docs.set(path, structuredClone(data))
          this.writes.push(path)
          for (const fn of this.watchers.get(path) ?? []) fn()
        },
        delete: async () => { await this.turn(); this.docs.delete(path) },
        acquire: async ({ holder, ttlMs = 30000 }) => {
          await this.turn()
          const held = this.leases.get(path), now = performance.now()
          if (held && held.until > now && held.holder !== holder) return { acquired: false, expiresAt: new Date(Date.now() + held.until - now).toISOString() }
          // The real minimum is one second; shorter here to keep the tests quick.
          this.leases.set(path, { holder, until: now + (ttlMs === 1000 ? 15 : ttlMs) })
          return { acquired: true }
        },
        onSnapshot: next => {
          const fn = () => next(this.snap(path)), set = this.watchers.get(path) ?? new Set()
          this.watchers.set(path, set.add(fn))
          setTimeout(fn, 0)
          return () => { set.delete(fn) }
        },
      }
    }
    const collection = (raw: string) => {
      const path = check(raw, false)
      const query = (n = 100) => ({ limit: (m: number) => query(m), get: async () => { await this.turn(); return { docs: [...this.docs.keys()].filter(k => k.startsWith(path + '/') && !k.slice(path.length + 1).includes('/')).slice(0, n).map(k => this.snap(k)) } } })
      return { ...query(), doc: (id: string) => doc(path + '/' + id) }
    }
    return { doc, collection } as Database
  }
}
