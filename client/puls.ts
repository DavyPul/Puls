import { combine, defined, deferred, demo as example, empty, iso, shift, type Activity, type Data, type Day, type Pref, type Sample } from '../app/core'
import { activityKey, rebase, type Snapshot } from '../app/cloud-model'
import { exchange, Overlap, removeOnline, SyncProblem } from '../app/cloud-client'
import { hasTrack, mergeLive, needsDetails, selectParts, type Part } from '../app/delta'
import { hydrate, TabConflict } from '../app/local-records'
import { observeSteps } from '../app/steps'
import { freshState, garminUntil, noteLimit, resumeGarmin, type Saved } from '../app/store'
import { open as index, type Book } from '../health/book'
import { LinkError, type Host, type Problem, type Result } from './host'
import { slim, type Saved as Mirrored } from './mirror'

// The one place where data changes. Screens call these methods and re-render
// when the state object changes; they never store or fetch anything themselves.
export type Repo = {
  read(): Promise<Saved | undefined>
  save(state: Saved): Promise<{ review: boolean }>
  changed(): Promise<boolean>
  paths(ids: string[], remember?: boolean): Promise<Map<string, Sample[]>>
  note?: { get(key: string): Promise<unknown>; set(key: string, value?: unknown): Promise<void> }
}
export type Busy = { step: 'today' | 'recent' | 'history' | 'recording' | 'archive' | 'import' | 'backup' | 'online'; done?: number; total?: number }
export type Notice = { id: number; code: string; vars?: Record<string, string | number>; bad?: boolean }
export type State = {
  ready: boolean
  saved: Saved
  demo?: Data
  today: string
  connected: boolean
  busy?: Busy
  // Work that continues quietly while you read.
  behind?: Busy
  problem?: Problem
  missing: string[]
  storage: 'ok' | 'memory' | 'full'
  online: { mode: 'none' | 'auto' | 'off' | 'on'; active?: boolean; at?: string; error?: string; clash?: Overlap }
  notice?: Notice
}
const days = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5)
const pause = (ms: number) => new Promise<void>(ok => setTimeout(ok, ms))
const optional = ['weging', 'vocht', 'zuurstof', 'HRV', 'HRV-overzicht', 'fitnessleeftijd', 'nachtdetails', 'VO₂max']
export const depth = 365

// Used when a browser offers no lasting storage, as some app views do.
export function memory(): Repo {
  let state: Saved | undefined
  const notes = new Map<string, unknown>()
  return {
    read: async () => state, changed: async () => false,
    save: async next => { state = next; return { review: false } },
    paths: async ids => new Map(ids.flatMap(id => { const p = state?.real.acts.find(a => a.id === id)?.points; return p ? [[id, p] as const] : [] })),
    note: { get: async k => notes.get(k), set: async (k, v) => { if (v === undefined) notes.delete(k); else notes.set(k, v) } },
  }
}
// New fields from Garmin complete an activity you already have. What you
// changed yourself always stays.
export function enrich(original: Data, patch: Data): Data {
  const known = new Map(original.acts.flatMap(a => (a.garminId ? [[a.garminId, a] as const] : [])))
  const fresh: Activity[] = [], better = new Map<string, Activity>()
  for (const a of patch.acts) {
    const old = a.garminId ? known.get(a.garminId) : undefined
    if (!old) fresh.push(a)
    else {
      const next = { ...defined(a), ...defined(old), id: old.id } as Activity
      if (old[deferred]) next[deferred] = old[deferred]
      if (Object.keys(next).length > Object.keys(defined(old)).length) better.set(old.id, next)
    }
  }
  const base = better.size ? { ...original, acts: original.acts.map(a => better.get(a.id) ?? a) } : original
  return fresh.length || patch.days.length ? combine(base, { days: patch.days, acts: fresh }) : base
}
export function withRecording(current: Activity, file: Activity): Activity {
  const next: Activity = { ...defined(file), ...defined(current), id: current.id, sec: current.sec || file.sec,
    points: file.points?.length ? file.points : current.points,
    fitSets: file.fitSets?.length ? file.fitSets : current.fitSets,
    zones: current.zones?.some(z => z > 0) ? current.zones : file.zones ?? current.zones }
  if (file.hrLimits) next.hrLimits = file.hrLimits
  if (current[deferred] && !next.points) next[deferred] = current[deferred]
  else delete next[deferred]
  return defined(next)
}

// One file with all days, activities and recordings, in the format that every
// version of Puls reads. Settings and keys are never part of it.
export async function backupFile(data: Data, paths: (id: string) => Promise<Sample[] | undefined>, demo = false) {
  const { backup } = await import('../app/lab-backup.js')
  let missing = 0
  const file: Blob = await backup({ days: data.days, acts: data.acts, meta: { demo } }, async (id: string, a: Activity) => {
    const held = a[deferred]
    if (a.points || !held) return a.points
    const points = held instanceof Blob ? JSON.parse(await held.text()) as Sample[] : await paths(id).catch(() => undefined)
    if (!points) missing++
    return points
  }, async () => {})
  return { file, missing }
}

export class Puls {
  state: State
  private listeners = new Set<() => void>()
  private tracks = new Map<string, Sample[]>()
  private queue: Promise<void> = Promise.resolve()
  private changes: ((s: Saved) => Saved)[] = []
  private running?: Promise<void>
  private lastRun = 0
  private background = false
  private mirroring?: Promise<void>
  private followUp?: Promise<void>
  private mirrorTimer?: ReturnType<typeof setTimeout>
  private collecting = new Map<string, Promise<void>>()
  private stopped = false
  private stops: (() => void)[] = []
  private notices = 0
  // Tests replace these to run without waiting.
  timing = { step: 900, quiet: 1500, most: 8000, visible: () => typeof document === 'undefined' || !document.hidden }

  constructor(readonly host: Host, private repo: Repo, storage: State['storage'] = 'ok', readonly now: () => number = Date.now) {
    this.state = { ready: false, saved: freshState(), today: iso(new Date(now())), connected: false, missing: [], storage,
      online: { mode: host.mirror ? 'auto' : host.online ? 'off' : 'none' } }
    host.garmin.waiting = () => this.set({ problem: { kind: 'asleep' } })
  }
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn) } }
  snapshot = () => this.state
  private set(patch: Partial<State>) {
    const next = { ...this.state, ...patch }
    // Another device that already fetched from Garmin proves the connection.
    if (!this.host.keys && next.saved.pref.history) next.connected = true
    this.state = next
    for (const fn of this.listeners) fn()
  }
  get data() { return this.state.demo ?? this.state.saved.real }
  get book(): Book { return index(this.data, this.state.saved.pref, this.state.saved.pref.zones) }
  notice(code: string, vars?: Notice['vars'], bad = false) { this.set({ notice: { id: ++this.notices, code, vars, bad } }) }
  dismiss() { this.set({ notice: undefined }) }
  private example() { const d = new Date(this.now()); return example(this.state.today, d.getHours() * 60 + d.getMinutes()) }

  async start() {
    let saved: Saved | undefined
    try { saved = await this.repo.read() } catch { this.repo = memory(); this.set({ storage: 'memory' }) }
    if (saved) this.set({ saved, demo: saved.demo ? this.example() : undefined })
    const connected = this.host.keys ? this.host.keys.known() : saved?.ledger?.linked === true
    this.set({ connected, online: { ...this.state.online, ...(this.host.online && saved?.cloud ? { mode: 'on', at: saved.cloud.checked } : {}) } })
    if (this.host.mirror) {
      const kept = await this.repo.note?.get('mirror').catch(() => undefined) as Mirrored | undefined
      this.host.mirror.restore(kept, this.copy())
      // With an empty cache, wait for the online copy before showing anything.
      const first = this.syncOnline()
      if (!saved?.real.days.length && !saved?.real.acts.length) await Promise.race([first, pause(12000)])
      this.stops.push(this.host.mirror.watch(() => void this.syncOnline()))
    } else if (this.state.online.mode === 'on') void this.syncOnline()
    this.set({ ready: true })
    void this.refresh('open')
  }
  // Back in front of this page: another window or device may have saved.
  async returned() {
    if (!this.state.ready || this.stopped) return
    if (await this.repo.changed().catch(() => false)) { await this.queue; await this.adopt() }
    void this.syncOnline()
    await this.refresh('return')
    void this.work()
  }
  stop() { this.stopped = true; clearTimeout(this.mirrorTimer); for (const fn of this.stops) fn() }

  // ---------------------------------------------------------------- storage
  private copy(s = this.state.saved): Snapshot { return { real: s.real, pref: s.pref, favoriteKeys: s.favoriteKeys, last: s.last } }
  // Applies a change at once on screen and stores it in order. When another
  // window saved in between, the change is repeated on top of that version.
  private commit(change: (s: Saved) => Saved, quiet = false) {
    const next = change(this.state.saved)
    if (next === this.state.saved) return this.queue
    this.changes.push(change)
    this.set({ saved: next })
    this.queue = this.queue.then(() => this.persist())
    if (!quiet) this.later()
    return this.queue
  }
  private async persist() {
    if (!this.changes.length) return
    const batch = this.changes.length, state = this.state.saved
    try {
      const { review } = await this.repo.save(state)
      this.changes.splice(0, batch)
      if (review) await this.adopt()
    } catch (e) {
      if (e instanceof TabConflict) {
        const stored = await this.repo.read()
        const mine = this.changes.splice(0)
        this.set({ saved: mine.reduce((s, fn) => fn(s), stored ?? freshState()) })
        try { await this.repo.save(this.state.saved) } catch { this.notice('storage-clash', undefined, true) }
      } else {
        this.changes.splice(0, batch)
        if (this.state.storage !== 'full') { this.set({ storage: 'full' }); this.notice('storage-full', undefined, true) }
        return
      }
    }
    this.release()
    await this.remember()
  }
  private async adopt() {
    const stored = await this.repo.read()
    if (stored) this.set({ saved: this.changes.reduce((s, fn) => fn(s), stored) })
  }
  // Once stored, a recording leaves the memory of the page.
  private release() {
    if (this.state.storage !== 'ok' || this.state.saved.cloud) return
    const { saved } = this.state
    if (!saved.real.acts.some(a => a.points)) return
    this.set({ saved: { ...saved, real: { ...saved.real, acts: saved.real.acts.map(a => {
      if (!a.points) return a
      this.keep(a.id, a.points)
      const light = { ...a, [deferred]: true as const }
      delete light.points
      return light
    }) } } })
  }
  private keep(id: string, points: Sample[]) {
    this.tracks.delete(id)
    this.tracks.set(id, points)
    if (this.tracks.size > 16) this.tracks.delete(this.tracks.keys().next().value!)
  }
  private async remember() {
    if (this.host.mirror) await this.repo.note?.set('mirror', this.host.mirror.saved(this.copy())).catch(() => {})
  }

  // ----------------------------------------------------------- online copies
  private pendingSince?: number
  // Waits for a quiet moment, but never long: history that keeps coming in
  // would otherwise postpone the copy until everything is there.
  private later() {
    if (this.state.online.mode !== 'auto' && this.state.online.mode !== 'on') return
    const now = Date.now(), first = this.pendingSince ??= now
    clearTimeout(this.mirrorTimer)
    this.mirrorTimer = setTimeout(() => this.flush(), Math.max(0, Math.min(this.timing.quiet, first + this.timing.most - now)))
  }
  // Copies waiting changes now. Also called when the page goes to the background.
  flush() {
    clearTimeout(this.mirrorTimer)
    if (this.pendingSince == null) return
    this.pendingSince = undefined
    void this.syncOnline()
  }
  syncOnline(choice?: 'device' | 'online'): Promise<void> {
    if (this.stopped || this.state.demo) return Promise.resolve()
    // A copy already under way may have missed the newest edit: do one more.
    if (this.mirroring) return this.followUp ??= this.mirroring.then(() => { this.followUp = undefined; return this.syncOnline(choice) })
    const job = this.host.mirror ? this.mirrorOnce() : this.state.saved.cloud || choice ? this.exchangeOnce(choice) : Promise.resolve()
    this.mirroring = job.finally(() => { this.mirroring = undefined })
    return this.mirroring
  }
  private async mirrorOnce() {
    const mirror = this.host.mirror!, before = this.copy()
    this.set({ online: { ...this.state.online, active: true } })
    try {
      const merged = await mirror.sync(before, (done, total) => { if (total > 6) this.set({ behind: { step: 'online', done, total } }) })
      this.take(before, merged)
      await this.remember()
      this.set({ behind: this.state.behind?.step === 'online' ? undefined : this.state.behind, online: { mode: 'auto', at: new Date(this.now()).toISOString() } })
    } catch (e) {
      const code = (e as { code?: string }).code ?? 'unavailable'
      this.set({ behind: this.state.behind?.step === 'online' ? undefined : this.state.behind, online: { ...this.state.online, active: false, error: code } })
      if (code === 'busy' || code === 'unavailable') { clearTimeout(this.mirrorTimer); if (!this.stopped) this.mirrorTimer = setTimeout(() => void this.syncOnline(), 30000) }
    }
  }
  // Puts a merged copy in place without touching recordings or later edits.
  private take(before: Snapshot, merged: Snapshot) {
    const now = this.copy(), next = now.real === before.real && now.pref === before.pref && now.last === before.last ? merged : rebase(slim(before), slim(now), merged)
    const old = new Map(now.real.acts.map(a => [a.id, a])), lean = new Map(slim(now).real.acts.map(a => [a.id, a]))
    let same = next.real.days.length === now.real.days.length && next.real.acts.length === now.real.acts.length && next.pref === now.pref && next.last === now.last
    const byDate = new Map(now.real.days.map(d => [d.date, d]))
    if (same) same = next.real.days.every(d => byDate.get(d.date) === d)
    const acts = next.real.acts.map(a => {
      const mine = old.get(a.id)
      if (!mine) { same = false; return a }
      if (lean.get(a.id) === a) return mine
      same = false
      return { ...a, ...(mine.points ? { points: mine.points } : {}), ...(mine[deferred] ? { [deferred]: mine[deferred] } : {}) }
    })
    if (same) return
    void this.commit(s => ({ ...s, real: { days: next.real.days, acts }, pref: next.pref, favoriteKeys: next.favoriteKeys, last: next.last }), true)
  }
  private async exchangeOnce(choice?: 'device' | 'online') {
    this.set({ online: { ...this.state.online, active: true, error: undefined } })
    try {
      await this.queue
      const waiting = this.state.saved.real.acts.filter(a => a[deferred] && !a.points).map(a => a.id)
      if (waiting.length) {
        const map = await this.repo.paths(waiting)
        this.set({ saved: { ...this.state.saved, real: hydrate(this.state.saved.real, map) } })
      }
      const before = this.copy(), clash = this.state.online.clash
      const result = await exchange(before, this.state.saved.cloud, { transport: this.host.online, activate: !this.state.saved.cloud,
        resolve: choice && clash ? { status: clash.status, choice } : undefined })
      await this.commit(s => {
        const merged = this.copy(s).real === before.real ? result.base : rebase(before, this.copy(s), result.base)
        return { ...s, real: merged.real, pref: merged.pref, favoriteKeys: merged.favoriteKeys, last: merged.last, cloud: result }
      }, true)
      this.set({ online: { mode: 'on', at: result.checked } })
    } catch (e) {
      if (e instanceof Overlap) this.set({ online: { ...this.state.online, active: false, clash: e } })
      else this.set({ online: { ...this.state.online, active: false, error: e instanceof SyncProblem ? e.code : 'offline' } })
    }
  }
  turnOn() { return this.host.online ? this.exchangeOnce() : Promise.resolve() }
  turnOff() {
    this.set({ online: { mode: 'off' } })
    return this.commit(s => { const next = { ...s }; delete next.cloud; return next }, true)
  }
  async eraseOnline() {
    if (this.host.mirror) await this.host.mirror.clear()
    else if (this.state.saved.cloud) { await removeOnline(this.state.saved.cloud.status, this.host.online); await this.turnOff() }
    this.notice('online-erased')
  }

  // ----------------------------------------------------------------- Garmin
  private fail(e: unknown) {
    const problem: Problem = e instanceof LinkError ? e.problem : { kind: typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'server' }
    if (problem.kind === 'pause' && !problem.until) problem.until = noteLimit()
    // Claude also says "not connected" when the server slept while it looked.
    // After an earlier success that is far more likely than a removed connector.
    if (!this.host.keys && (problem.kind === 'connect' ? this.state.connected : problem.code === 'server_unavailable' || problem.code === 'upstream_error')) problem.kind = 'away'
    this.set({ problem })
  }
  // Garmin can answer partly and ask to wait. What arrived is kept.
  private limited(r: Result) {
    if (r.retryInSeconds == null && !r.warnings.includes('Garmin-limiet bereikt')) return false
    this.set({ problem: { kind: 'pause', until: noteLimit(r.retryInSeconds) } })
    return true
  }
  refresh(reason: 'open' | 'return' | 'timer' | 'manual' = 'manual'): Promise<void> {
    if (!this.state.ready || this.state.saved.demo || this.stopped) return Promise.resolve()
    if (this.running) return this.running
    const today = iso(new Date(this.now()))
    if (today !== this.state.today) this.set({ today })
    if (reason === 'manual' && this.state.problem?.kind !== 'pause') resumeGarmin()
    const until = garminUntil()
    if (until > this.now()) { this.set({ problem: { kind: 'pause', until } }); return Promise.resolve() }
    if (reason !== 'manual' && this.now() - this.lastRun < 60000) return Promise.resolve()
    // The first call makes Claude ask for permission. That question belongs to
    // the moment you press the button, not to the first look at the page.
    if (reason !== 'manual' && !this.state.connected) return Promise.resolve()
    this.lastRun = this.now()
    this.running = this.update(today).finally(() => { this.running = undefined })
    return this.running
  }
  private async update(today: string) {
    this.set({ busy: { step: 'today' }, problem: undefined })
    try {
      await this.host.garmin.ready()
      if (this.state.problem?.kind === 'asleep') this.set({ problem: undefined })
      const day = this.state.saved.real.days.find(d => d.date === today), ledger = this.state.saved.ledger ?? {}
      // A finished night does not change every ten minutes.
      const parts = selectParts(day, true).filter(p => !['night', 'hrv', 'age'].includes(p) || !day?.sleep || this.now() - (ledger.sleep?.[today] ?? 0) > 3 * 36e5)
      const result = await this.host.garmin.day(today, parts, early => void this.commit(s => ({ ...s, real: combine(s.real, { days: [early], acts: [] }) }), true))
      const stop = this.limited(result), at = new Date(this.now())
      this.set({ connected: true, missing: result.warnings.filter(w => !optional.includes(w)) })
      await this.commit(s => ({ ...s, real: mergeLive(s.real, observeSteps(result.data, at), today), last: stop ? s.last : at.toISOString(),
        ledger: { ...s.ledger, linked: true, sleep: parts.includes('night') && !stop ? { ...s.ledger?.sleep, [today]: this.now() } : s.ledger?.sleep } }))
      if (stop) return
      await this.recent(today)
      await this.ownZones(today)
      this.set({ busy: undefined })
      void this.work()
    } catch (e) {
      this.fail(e)
    } finally {
      if (this.state.busy) this.set({ busy: undefined })
    }
  }
  // Every day gets one final read after midnight. Late uploads from a band
  // that was offline are picked up by looking back a week several times a day.
  private async recent(today: string) {
    const yesterday = shift(today, -1), ledger = this.state.saved.ledger ?? {}
    if (ledger.closed === yesterday && this.now() - (ledger.recentAt ?? 0) < 6 * 36e5) return
    const gap = ledger.closed && ledger.closed < yesterday ? days(yesterday, ledger.closed) : 0
    const span = this.state.saved.pref.history ? Math.min(28, Math.max(7, gap + 1)) : 28
    this.set({ busy: { step: 'recent' } })
    const result = await this.host.garmin.range(yesterday, span)
    const stop = this.limited(result)
    await this.commit(s => {
      const covered = shift(yesterday, 1 - span), before = s.pref.history
      return { ...s, real: enrich(s.real, result.data), ledger: stop ? s.ledger : { ...s.ledger, closed: yesterday, recentAt: this.now() },
        pref: stop || (before && before.to <= covered) ? s.pref : { ...s.pref, history: { to: covered } } }
    })
    // More than four weeks away: walk back to the last closed day.
    for (let end = shift(yesterday, -span), left = gap - span; left > 0 && !stop && left < 400; end = shift(end, -28), left -= 28) {
      const more = await this.host.garmin.range(end, 28)
      await this.commit(s => ({ ...s, real: enrich(s.real, more.data) }))
      if (this.limited(more)) return
    }
  }
  private async ownZones(today: string) {
    if (this.now() - (this.state.saved.pref.zonesAt ?? 0) < 7 * 864e5 || this.state.problem) return
    const zones = await this.host.garmin.zones(today).catch(() => undefined)
    if (zones) await this.commit(s => ({ ...s, pref: { ...s.pref, zones: zones.length ? zones : s.pref.zones, zonesAt: this.now() } }))
  }
  // Quiet work after the day is up to date: a year of history, then the
  // recordings of the last weeks, one at a time, only while the page is visible.
  private async work() {
    if (this.background) return
    this.background = true
    try {
      let nothing = 0
      while (!this.stopped && !this.state.saved.demo && !this.state.problem && this.timing.visible()) {
        if (this.running) { await pause(this.timing.step); continue }
        const history = this.state.saved.pref.history, today = this.state.today
        if (history && !history.done && days(today, history.to) < depth) {
          this.set({ behind: { step: 'history', done: days(today, history.to), total: depth } })
          const end = shift(history.to, -1), result = await this.host.garmin.range(end, 28)
          if (this.limited(result)) { await this.commit(s => ({ ...s, real: enrich(s.real, result.data) })); break }
          nothing = result.data.days.length || result.data.acts.length ? 0 : nothing + 1
          const to = shift(end, -27), done = nothing >= 3 || days(today, to) >= depth
          await this.commit(s => ({ ...s, real: enrich(s.real, result.data), pref: { ...s.pref, history: { to, ...(done ? { done } : {}) } } }))
        } else {
          const from = shift(today, -60), next = this.state.saved.real.acts.find(a => a.date >= from && needsDetails(a, this.now()))
          if (!next) break
          const left = this.state.saved.real.acts.filter(a => a.date >= from && needsDetails(a, this.now())).length
          this.set({ behind: { step: 'recording', total: left } })
          await this.collect(next)
        }
        await pause(this.timing.step)
      }
    } catch (e) {
      this.fail(e)
    } finally {
      this.background = false
      if (this.state.behind && this.state.behind.step !== 'online') this.set({ behind: undefined })
    }
  }
  private collect(a: Activity) {
    let job = this.collecting.get(a.id)
    if (!job) {
      job = this.record(a).finally(() => this.collecting.delete(a.id))
      this.collecting.set(a.id, job)
    }
    return job
  }
  private async record(a: Activity) {
    const mark = (patch: Partial<Activity>) => this.commit(s => ({ ...s, real: { ...s.real, acts: s.real.acts.map(old => (old.id === a.id ? { ...old, ...patch, ...(old[deferred] ? { [deferred]: old[deferred] } : {}) } : old)) } }))
    try {
      const bytes = await this.host.garmin.file(a.garminId!)
      const { parseFile } = await import('../app/import')
      const head = new TextDecoder().decode(bytes.subarray(0, 1000))
      const kind = /<gpx[\s>]/i.test(head) ? 'gpx' : /<TrainingCenterDatabase/i.test(head) ? 'tcx' : 'fit'
      const parsed = await parseFile(new File([bytes as Uint8Array<ArrayBuffer>], 'garmin.' + kind))
      const file = parsed.acts.find(p => p.sport === a.sport && p.clock === a.clock) ?? parsed.acts.find(p => p.sport === a.sport) ?? parsed.acts[0]
      const intervals = parsed.days.flatMap(({ date, stepIntervals }) => (stepIntervals && (date === a.date || date === shift(a.date, 1)) ? [{ date, stepIntervals }] : []))
      if (file?.points?.length) {
        this.keep(a.id, file.points)
        void this.host.tracks?.put(activityKey(a), file.points).catch(() => {})
      }
      await this.commit(s => ({ ...s, real: { days: intervals.length ? combine({ days: s.real.days, acts: [] }, { days: intervals, acts: [] }).days : s.real.days,
        acts: s.real.acts.map(old => {
          if (old.id !== a.id) return old
          const next = file && (file.points?.length || file.fitSets?.length) ? withRecording(old, file) : { ...old }
          next.detailState = hasTrack(next) ? 'done' : 'no-gps'
          delete next.retryAt
          return next
        }) } }))
    } catch (e) {
      const code = e instanceof LinkError ? e.problem.code ?? '' : ''
      if (e instanceof LinkError && !/404|SIZE|413/.test(code)) {
        if (e.problem.kind === 'server') await mark({ detailState: 'failed', retryAt: this.now() + 36e5 })
        else throw e
      } else await mark({ detailState: 'unavailable', retryAt: this.now() + 7 * 864e5 })
    }
  }
  // The recording of one activity: from memory, this device, the online copy
  // or Garmin, in that order.
  async track(id: string): Promise<Sample[] | undefined> {
    const find = () => this.data.acts.find(x => x.id === id)
    const a = find()
    if (!a) return
    if (a.points?.length) return a.points
    const known = this.tracks.get(id)
    if (known) return known
    if (this.state.demo) return
    await this.queue
    if (a[deferred]) {
      for (let i = 0; i < 2; i++) {
        try {
          const points = (await this.repo.paths([id], false)).get(id)
          if (points?.length) { this.keep(id, points); return points }
          break
        } catch { await this.adopt() }
      }
    }
    const online = await this.host.tracks?.get(activityKey(a)).catch(() => undefined)
    if (online?.length) {
      this.keep(id, online)
      void this.commit(s => ({ ...s, real: { ...s.real, acts: s.real.acts.map(old => (old.id === id ? { ...old, points: online } : old)) } }), true)
      return online
    }
    if (a.garminId && this.state.connected && needsDetails(a, this.now()) && garminUntil() <= this.now()) {
      try { await this.collect(a) } catch (e) { this.fail(e) }
      return this.tracks.get(id)
    }
  }
  // Details of an earlier day (heart rate through the day, HRV per reading)
  // are only fetched when someone looks at that day.
  async openDay(date: string) {
    const { saved, connected, demo, today } = this.state
    if (demo || !connected || date >= today || this.running || garminUntil() > this.now()) return
    const day = saved.real.days.find(d => d.date === date), last = saved.ledger?.checked?.[date] ?? 0
    const parts = selectParts(day, false).filter((p): p is Part => p !== 'activities')
    if (!parts.length || this.now() - last < 864e5) return
    try {
      const result = await this.host.garmin.day(date, parts)
      await this.commit(s => ({ ...s, real: combine(s.real, { days: result.data.days, acts: [] }), ledger: { ...s.ledger, checked: { ...s.ledger?.checked, [date]: this.now() } } }))
      this.limited(result)
    } catch (e) { if (!(e instanceof LinkError && e.problem.kind === 'server')) this.fail(e) }
  }
  // All activities ever, 400 at a time. Stops and resumes where it was.
  async archive() {
    if (this.running || this.state.busy) return
    let rec = this.state.saved.archive?.next != null ? this.state.saved.archive : { next: 0 as number | null, seen: 0, skipped: 0, updated: '', tail: undefined as string | undefined }
    try {
      await this.host.garmin.ready()
      while (rec.next != null && !this.stopped) {
        this.set({ busy: { step: 'archive', done: rec.seen } })
        const part = await this.host.garmin.page(rec.next), tail = part.data.acts.at(-1)?.id
        if (part.next != null && (part.next <= rec.next || !tail || tail === rec.tail)) throw new LinkError({ kind: 'server', code: 'PAGE' })
        rec = { next: part.next, seen: rec.seen + part.data.acts.length, skipped: rec.skipped + part.skipped, updated: new Date(this.now()).toISOString(), tail }
        const checkpoint = rec
        await this.commit(s => ({ ...s, real: enrich(s.real, part.data), archive: checkpoint }))
        await pause(this.timing.step)
      }
      this.notice('archive-done', { n: rec.seen })
    } catch (e) { this.fail(e) } finally { this.set({ busy: undefined }) }
  }
  // Fetch another year of days, for a longer comparison.
  deeper() {
    void this.commit(s => (s.pref.history ? { ...s, pref: { ...s.pref, history: { to: s.pref.history.to } } } : s))
    void this.work()
  }
  async connect(key: string, keep: boolean) {
    if (!this.host.keys) return
    this.set({ busy: { step: 'today' }, problem: undefined })
    try {
      await this.host.keys.connect(key, keep)
      this.set({ connected: true, demo: undefined })
      if (this.state.saved.demo) await this.commit(s => ({ ...s, demo: false }), true)
      this.set({ busy: undefined })
      this.lastRun = 0
      await this.refresh('manual')
    } catch (e) { this.fail(e); this.set({ busy: undefined }) }
  }
  async disconnect() {
    await this.host.keys?.forget()
    await this.commit(s => ({ ...s, ledger: { ...s.ledger, linked: false } }), true)
    this.set({ connected: false, problem: undefined })
  }

  // ------------------------------------------------------------ your own input
  editDay(date: string, change: (d: Day) => Day) {
    return this.commit(s => {
      const old = s.real.days.find(d => d.date === date) ?? { date }, next = defined(change(old))
      const list = s.real.days.filter(d => d.date !== date)
      if (Object.keys(next).length > 1) list.push(next)
      return { ...s, real: { ...s.real, days: list.sort((a, b) => a.date.localeCompare(b.date)) } }
    })
  }
  editActivity(id: string, change: (a: Activity) => Activity) {
    return this.commit(s => ({ ...s, real: { ...s.real, acts: s.real.acts.map(a => {
      if (a.id !== id) return a
      const next = defined(change(a))
      if (a[deferred]) next[deferred] = a[deferred]
      return next
    }) } }))
  }
  addActivity(a: Activity) { return this.commit(s => ({ ...s, real: combine(s.real, { days: [], acts: [a] }) })) }
  removeActivity(id: string) { return this.commit(s => ({ ...s, real: { ...s.real, acts: s.real.acts.filter(a => a.id !== id) } })) }
  setPref(patch: Partial<Pref>) { return this.commit(s => ({ ...s, pref: defined({ ...s.pref, ...patch }) })) }
  async show(demo: boolean) {
    this.set({ demo: demo ? this.example() : undefined })
    await this.commit(s => ({ ...s, demo }), true)
    if (!demo) { this.lastRun = 0; void this.refresh('open') }
  }
  async importFiles(files: File[]) {
    this.set({ busy: { step: 'import', done: 0, total: files.length } })
    let all: Data = empty, bad = 0
    try {
      const { parseFile } = await import('../app/import')
      for (const [i, file] of files.entries()) {
        this.set({ busy: { step: 'import', done: i, total: files.length } })
        try { all = combine(all, await parseFile(file, this.state.storage === 'ok')) } catch { bad++ }
        await pause(0)
      }
      if (all.days.length || all.acts.length) {
        this.set({ demo: undefined })
        await this.commit(s => ({ ...s, demo: false, real: combine(s.real, all) }))
        await this.shareTracks(all.acts)
        this.notice('imported', { days: all.days.length, acts: all.acts.length, bad })
      } else this.notice('import-empty', { bad }, true)
    } finally { this.set({ busy: undefined }) }
  }
  // Recordings from a backup are not at Garmin, so they need an online copy too.
  private async shareTracks(acts: Activity[]) {
    if (!this.host.tracks) return
    for (const a of acts) {
      try {
        const held = a[deferred], points = a.points ?? (held instanceof Blob ? JSON.parse(await held.text()) as Sample[] : undefined)
        if (points?.length) await this.host.tracks.put(activityKey(a), points)
      } catch { return }
    }
  }
  async backup() {
    this.set({ busy: { step: 'backup' } })
    try {
      await this.queue
      const { real } = this.state.saved
      const { file, missing } = await backupFile(real, async id => this.tracks.get(id) ?? (await this.repo.paths([id], false)).get(id))
      await this.host.save('puls-' + this.state.today + '.json', file)
      if (missing) this.notice('backup-partial', { n: missing }, true)
    } catch (e) {
      if ((e as { code?: string }).code !== 'declined') this.notice('save-failed', undefined, true)
    } finally { this.set({ busy: undefined }) }
  }
  // Start over on this device and, in Claude, in the private online copy.
  async reset() {
    if (this.host.mirror) await this.host.mirror.clear().catch(() => {})
    this.tracks.clear()
    this.set({ demo: undefined, problem: undefined, missing: [] })
    await this.commit(s => ({ ...freshState(), epoch: crypto.randomUUID(), pref: s.pref.ui ? { ...freshState().pref, ui: s.pref.ui } : freshState().pref }), true)
    this.lastRun = 0
  }
}
