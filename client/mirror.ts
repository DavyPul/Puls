import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate'
import { deferred, type Activity, type Sample } from '../app/core'
import { documents, equal, plan, snapshot, type Change, type Entry, type Snapshot } from '../app/cloud-model'
import { base64, bytes, pack, unpack } from '../health/track'
import type { TrackStore } from './host'

// The private database of a page in Claude. Days and activities live in one
// compressed document per month, so a phone reads a year of history in a few
// small requests. Recordings have their own document and are read when opened.
export type Doc = { get(): Promise<{ exists: boolean; data(): Record<string, unknown> | undefined; metadata: { fromCache: boolean } }>
  set(data: Record<string, unknown>): Promise<void>; delete(): Promise<void>
  acquire(o: { holder: string; ttlMs?: number }): Promise<{ acquired: boolean; expiresAt?: string }>
  onSnapshot(next: (s: { exists: boolean; data(): Record<string, unknown> | undefined; metadata: { fromCache: boolean; hasPendingWrites: boolean } }) => void, error?: (e: { code: string }) => void): () => void }
type Query = { limit(n: number): Query; get(): Promise<{ docs: { id: string }[] }> }
export type Database = { doc(path: string): Doc; collection(path: string): Query & { doc(id: string): Doc } }
export type Mark = { generation: string; revision: number }
// `shards` lists every month document with the revision that last changed it,
// so a device only reads the months it has not seen yet.
export type Status = Mark & { updated: string; days: number; acts: number; shards: Record<string, number> }
export type Saved = { mark: Mark; pending: [string, Entry | null][] }
type Shard = Record<string, [revision: number, value: Entry | null]>

const zip = (value: unknown) => base64(deflateSync(strToU8(JSON.stringify(value)), { level: 6 }))
const unzip = <T,>(text: unknown) => JSON.parse(strFromU8(inflateSync(bytes(String(text))))) as T

// Recordings are stored apart, so an activity compares equal with or without one.
const lean = new WeakMap<Activity, Activity>()
export function bare(a: Activity): Activity {
  if (!a.points && !a[deferred]) return a
  let b = lean.get(a)
  if (!b) {
    b = { ...a }
    delete b.points
    delete b[deferred]
    lean.set(a, b)
  }
  return b
}
export const slim = (s: Snapshot): Snapshot => ({ pref: s.pref, favoriteKeys: s.favoriteKeys, last: s.last, real: { days: s.real.days, acts: s.real.acts.map(bare) } })
// The days in a record decide its document. A person edits this month most.
const place = (key: string, value: Entry | null) =>
  key.startsWith('d:') ? 'd-' + key.slice(2, 9) : key.startsWith('p:') ? 'profile' : value ? 'a-' + (value as Activity).date.slice(0, 7) : undefined
// Never build on a copy that the database has not confirmed: writing it back
// could undo what another device saved in the meantime.
async function confirmed(doc: Doc) {
  for (let i = 0; ; i++) {
    const snap = await doc.get()
    if (!snap.metadata.fromCache) return snap.exists ? snap.data() : undefined
    if (i >= 3) throw Object.assign(Error('The database is not reachable.'), { code: 'unavailable' })
    await new Promise(ok => setTimeout(ok, 300 * (i + 1)))
  }
}
async function parallel<T>(jobs: T[], work: (job: T) => Promise<void>, width: number) {
  const list = jobs.slice()
  const worker = async () => { for (let job = list.shift(); job !== undefined; job = list.shift()) await work(job) }
  await Promise.all(Array.from({ length: width }, worker))
}
const safe = (id: string) => (/^[\w.~:@+-]{1,150}$/.test(id) && !/^\.+$/.test(id) ? id : 'x' + base64(strToU8(id)).replace(/[^\w]/g, '-').slice(0, 150))

export class Mirror {
  base?: Snapshot
  mark?: Mark
  private holder = crypto.randomUUID()
  constructor(private db: Database, private user: string) {}
  private get root() { return 'data/users/' + this.user + '/puls' }
  private get months() { return this.db.collection(this.root + '/months') }

  // What was already stored online, rebuilt from the local copy plus the
  // values that had not been sent yet.
  restore(saved: Saved | undefined, local: Snapshot) {
    if (!saved?.mark) return
    const docs = documents(slim(local))
    for (const [key, before] of saved.pending) { if (before == null) docs.delete(key); else docs.set(key, before) }
    this.base = snapshot(docs, local)
    this.mark = saved.mark
  }
  saved(local: Snapshot): Saved | undefined {
    if (!this.mark || !this.base) return
    const now = documents(slim(local)), before = documents(this.base), pending: Saved['pending'] = []
    for (const key of new Set([...now.keys(), ...before.keys()])) if (!equal(now.get(key), before.get(key))) pending.push([key, before.get(key) ?? null])
    return { mark: this.mark, pending }
  }
  dirty(local: Snapshot) { return !this.mark || !!this.saved(local)?.pending.length }

  // One device writes at a time. Everyone who saves asks for this lease first.
  private lease(ttlMs: number) { return this.db.doc(this.root).acquire({ holder: this.holder, ttlMs }) }
  private async status(): Promise<Status | undefined> {
    const s = await confirmed(this.db.doc(this.root)) as Status | undefined
    return s && typeof s.generation === 'string' && Number.isInteger(s.revision) ? { ...s, shards: s.shards ?? {} } : undefined
  }
  private async shard(id: string): Promise<Shard> {
    const body = await confirmed(this.months.doc(id))
    return body?.z ? unzip<Shard>(body.z) : {}
  }
  private async changes(status: Status, since: number, progress?: (done: number, total: number) => void): Promise<Change[]> {
    const newest = new Map<string, [number, Entry | null]>(), ids = Object.keys(status.shards).filter(id => status.shards[id] > since)
    let done = 0
    await parallel(ids, async id => {
      for (const [key, row] of Object.entries(await this.shard(id)))
        if (row[0] > since && (newest.get(key)?.[0] ?? -1) < row[0]) newest.set(key, row)
      progress?.(++done, ids.length)
    }, 6)
    return [...newest].map(([key, [, value]]) => ({ key, value }))
  }
  // Pull what changed elsewhere, merge field by field, push what is new here.
  async sync(local: Snapshot, progress?: (done: number, total: number) => void): Promise<Snapshot> {
    const mine = slim(local)
    for (let round = 0; ; round++) {
      let status = await this.status()
      if (this.mark && (!status || status.generation !== this.mark.generation || status.revision < this.mark.revision)) {
        // Erased or restored elsewhere: start again from what this device has.
        this.mark = this.base = undefined
      }
      if (this.mark && status!.revision === this.mark.revision && !this.dirty(local)) return this.base!
      const received = status && status.revision > (this.mark?.revision ?? 0) ? await this.changes(status, this.mark?.revision ?? 0, progress) : []
      const { merged, changes } = plan(this.base, mine, received, 'device')
      if (changes.length || !status) {
        const lease = await this.lease(15000)
        const latest = lease.acquired ? await this.status() : undefined
        if (!lease.acquired || (latest?.revision ?? 0) !== (status?.revision ?? 0) || latest?.generation !== status?.generation) {
          if (round >= 8) throw Object.assign(Error('Another device is saving.'), { code: 'busy' })
          const left = lease.acquired ? 0 : Date.parse(lease.expiresAt ?? '') - Date.now()
          await new Promise(ok => setTimeout(ok, lease.acquired ? 20 : Math.min(4000, Math.max(150, left || 1000)) + Math.random() * 100))
          continue
        }
        status = await this.write(changes, status, merged, progress)
        // There is no release call: renewing for the shortest time does it.
        await this.lease(1000).catch(() => {})
      }
      this.base = merged
      this.mark = { generation: status.generation, revision: status.revision }
      return merged
    }
  }
  private async write(changes: Change[], status: Status | undefined, merged: Snapshot, progress?: (done: number, total: number) => void) {
    const revision = (status?.revision ?? 0) + 1, groups = new Map<string, Change[]>(), shards = { ...status?.shards }
    let found: Map<string, string> | undefined
    for (const c of changes) {
      let id = place(c.key, c.value)
      if (!id) {
        // A deleted activity no longer says which month it was in.
        if (!found) {
          const map = found = new Map<string, string>()
          await parallel(Object.keys(shards).filter(k => k.startsWith('a-')), async k => {
            for (const [key, row] of Object.entries(await this.shard(k))) if (row[1]) map.set(key, k)
          }, 6)
        }
        id = found.get(c.key)
      }
      if (id) groups.set(id, [...(groups.get(id) ?? []), c])
    }
    let done = 0, renewed = Date.now()
    await parallel([...groups], async ([id, list]) => {
      if (Date.now() - renewed > 5000) { renewed = Date.now(); await this.lease(15000) }
      const shard = shards[id] == null ? {} : await this.shard(id)
      for (const { key, value } of list) shard[key] = [revision, value]
      await this.months.doc(id).set({ z: zip(shard) })
      shards[id] = revision
      progress?.(++done, groups.size)
    }, 4)
    const next: Status = { generation: status?.generation ?? crypto.randomUUID(), revision, updated: new Date().toISOString(), days: merged.real.days.length, acts: merged.real.acts.length, shards }
    await this.db.doc(this.root).set(next)
    return next
  }
  // Tells when another device saved something. Never fires for this device.
  watch(changed: () => void) {
    return this.db.doc(this.root).onSnapshot(s => {
      if (s.metadata.fromCache || s.metadata.hasPendingWrites) return
      const revision = (s.data() as Status | undefined)?.revision
      if (revision != null && this.mark && revision > this.mark.revision) changed()
    }, () => {})
  }
  async clear() {
    const status = await this.status()
    await parallel(Object.keys(status?.shards ?? {}), id => this.months.doc(id).delete(), 4)
    const tracks = this.db.collection(this.root + '/tracks')
    for (;;) {
      const { docs } = await tracks.limit(20).get()
      if (!docs.length) break
      await parallel(docs, d => tracks.doc(d.id).delete(), 4)
    }
    await this.db.doc(this.root).delete()
    this.base = this.mark = undefined
  }
  tracks: TrackStore = {
    get: async key => {
      const body = (await this.db.collection(this.root + '/tracks').doc(safe(key)).get()).data()
      return body?.z ? unpack(String(body.z)) : undefined
    },
    put: async (key: string, points: Sample[]) => {
      const z = pack(points)
      // One recording must fit in one document of 256 kB.
      if (z.length < 240000) await this.db.collection(this.root + '/tracks').doc(safe(key)).set({ z })
    },
  }
}
