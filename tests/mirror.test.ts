import test from 'node:test'
import assert from 'node:assert/strict'
import { deferred, demo, initial, range, type Activity, type Day } from '../app/core'
import type { Snapshot } from '../app/cloud-model'
import { bare, Mirror, slim } from '../client/mirror'
import { FakeDatabase } from './support/database'

const today = '2026-06-16'
// The demo set holds explicit undefined values; JSON does not.
const plain = <T,>(v: T): T => JSON.parse(JSON.stringify(v))
const make = (days: Day[] = [], acts: Activity[] = [], last = ''): Snapshot => ({ real: { days, acts }, pref: initial, favoriteKeys: ['rest', 'sleep', 'hrv', 'stress'], last })
const act = (id: string, date: string, over: Partial<Activity> = {}): Activity => ({ id, garminId: id, date, clock: '10:00', sport: 'Hardlopen', name: 'Loop ' + id, sec: 3000, ...over })
const edit = (s: Snapshot, date: string, patch: Partial<Day>): Snapshot => ({ ...s, real: { ...s.real, days: s.real.days.map(d => (d.date === date ? { ...d, ...patch } : d)) } })

test('two devices end up with the same data and only read what changed', async () => {
  const store = new FakeDatabase(), phone = new Mirror(store.open(), 'u1'), laptop = new Mirror(store.open(), 'u1')
  const mine = plain(demo(today))
  const first = await phone.sync(make(mine.days, mine.acts, '2026-06-16T08:00:00.000Z'))
  assert.equal(first.real.days.length, mine.days.length)
  const other = await laptop.sync(make())
  assert.deepEqual(other.real.days, first.real.days)
  assert.equal(other.real.acts.length, mine.acts.length)
  assert.equal(other.last, '2026-06-16T08:00:00.000Z')
  assert.ok(other.real.acts.every(a => !a.points))
  // One check-in later, the laptop reads the status and one month.
  const changed = edit(first, today, { labCheck: 4 })
  store.writes = []
  await phone.sync(changed)
  assert.deepEqual(store.writes, ['data/users/u1/puls/months/d-2026-06', 'data/users/u1/puls'])
  store.reads = []
  const seen = await laptop.sync(other)
  assert.equal(seen.real.days.at(-1)!.labCheck, 4)
  assert.deepEqual(store.reads, ['data/users/u1/puls', 'data/users/u1/puls/months/d-2026-06'])
  store.reads = []
  store.writes = []
  await laptop.sync(seen)
  assert.deepEqual([store.reads.length, store.writes.length], [1, 0])
})
test('edits on both sides of the same day are merged per field', async () => {
  const store = new FakeDatabase(), a = new Mirror(store.open(), 'u1'), b = new Mirror(store.open(), 'u1')
  const start = await a.sync(make([{ date: today, rest: 50 }]))
  const there = await b.sync(make())
  await a.sync(edit(start, today, { labCheck: 5 }))
  const merged = await b.sync(edit(there, today, { weightKg: 71 }))
  assert.deepEqual(merged.real.days[0], { date: today, rest: 50, labCheck: 5, weightKg: 71 })
  assert.deepEqual((await a.sync(edit(start, today, { labCheck: 5 }))).real.days[0], merged.real.days[0])
})
test('a deleted activity disappears everywhere, also after a restart', async () => {
  const store = new FakeDatabase(), a = new Mirror(store.open(), 'u1'), b = new Mirror(store.open(), 'u1')
  const start = await a.sync(make([], [act('1', '2026-06-10'), act('2', '2026-05-10')]))
  const there = await b.sync(make())
  const left = make([], start.real.acts.filter(x => x.id !== '2'))
  // The change is made offline and survives closing the page.
  store.offline = true
  await assert.rejects(a.sync(left), (e: { code?: string }) => e.code === 'unavailable')
  const kept = a.saved(left)!
  assert.deepEqual(kept.pending.map(([k, v]) => [k, (v as Activity).name]), [['a:g2', 'Loop 2']])
  store.offline = false
  const restarted = new Mirror(store.open(), 'u1')
  restarted.restore(structuredClone(kept), left)
  assert.equal(restarted.dirty(left), true)
  await restarted.sync(left)
  assert.deepEqual((await b.sync(there)).real.acts.map(x => x.id), ['1'])
  assert.deepEqual((await new Mirror(store.open(), 'u1').sync(make())).real.acts.map(x => x.id), ['1'])
})
test('simultaneous saves wait for each other and lose nothing', async () => {
  const store = new FakeDatabase()
  store.delay = 2
  const base = make(range(today, 60).map(date => ({ date, rest: 50 })))
  const devices = [1, 2, 3].map(() => new Mirror(store.open(), 'u1'))
  const start = await devices[0].sync(base)
  for (const d of devices.slice(1)) await d.sync(make())
  await Promise.all(devices.map((d, i) => d.sync(edit(start, range(today, 60)[i * 5], { labCheck: i + 1 }))))
  const all = await new Mirror(store.open(), 'u1').sync(make())
  assert.deepEqual([0, 5, 10].map(i => all.real.days[i].labCheck), [1, 2, 3])
})
test('an unconfirmed copy is never written back', async () => {
  const store = new FakeDatabase(), a = new Mirror(store.open(), 'u1')
  const start = await a.sync(make([{ date: today, rest: 50 }]))
  store.cached = true
  store.writes = []
  await assert.rejects(a.sync(edit(start, today, { rest: 51 })), (e: { code?: string }) => e.code === 'unavailable')
  assert.equal(store.writes.length, 0)
})
test('erasing online keeps the local data and can start again', async () => {
  const store = new FakeDatabase(), a = new Mirror(store.open(), 'u1'), b = new Mirror(store.open(), 'u1')
  const start = await a.sync(make([{ date: today, rest: 50 }], [act('1', today)]))
  await a.tracks.put('a:g1', [{ sec: 0, hr: 100 }, { sec: 1, hr: 101 }])
  const there = await b.sync(make())
  await a.clear()
  assert.equal(store.docs.size, 0)
  const again = await b.sync(there)
  assert.deepEqual(again.real.days, start.real.days)
  assert.equal(b.mark!.revision, 1)
})
test('recordings are stored apart, compact, under a safe name', async () => {
  const store = new FakeDatabase(), a = new Mirror(store.open(), 'u1')
  const points = Array.from({ length: 2400 }, (_, i) => ({ sec: i, hr: 120 + (i % 30), speed: 11.5, x: 5.1 + i * 1e-5, y: 50.8, d: i * 3 }))
  await a.tracks.put('a:lf2026-06-1010:00Hardlopen', points)
  assert.deepEqual((await a.tracks.get('a:lf2026-06-1010:00Hardlopen'))![2399], points[2399])
  await a.tracks.put('a:lvréémd / id', points)
  assert.equal((await a.tracks.get('a:lvréémd / id'))!.length, 2400)
  assert.equal(await a.tracks.get('a:g404'), undefined)
  const with_ = act('1', today, { points }), held = act('1', today, { [deferred]: true })
  assert.deepEqual(bare(with_), bare(held))
  assert.equal(slim(make([], [with_])).real.acts[0].points, undefined)
  assert.equal(bare(with_), bare(with_))
})
