import test from 'node:test'
import assert from 'node:assert/strict'
import { parseFile } from '../app/import'
import type { Sample } from '../app/core'
import { along, bestDistances, bestPowers, bestStretch, climbing, drift, pack, splits, unpack, zoneTimes } from '../health/track'
import { activityFile, run } from './support/fit'

const near = (a: number | undefined, b: number, margin: number, what = '') => assert.ok(a != null && Math.abs(a - b) <= margin, what + ' ' + a + ' is not within ' + margin + ' of ' + b)
const samples = (o: Parameters<typeof run>[1] = {}, seconds = 3000): Sample[] => run(seconds, o).map(p => ({ sec: p.sec, hr: p.hr, alt: p.alt, speed: p.speed, d: p.d, rpm: p.cadence, x: p.lon, y: p.lat, power: p.power }))

test('a FIT file gives load, training effect, laps, form, VO2 max and recovery time', async () => {
  const start = Date.UTC(2026, 5, 10, 16, 30)
  const file = activityFile({ start, sport: 'running', points: run(3000, { fast: [1200, 1800, 4] }), load: 123, vo2: 51.3, recovery: 1500, laps: 5 })
  const { acts: [a] } = await parseFile(new File([file as Uint8Array<ArrayBuffer>], 'loop.fit'))
  assert.equal(a.sport, 'Hardlopen')
  assert.deepEqual({ load: a.load, aerobic: a.aerobic, anaerobic: a.anaerobic, spm: a.spm, vo2: a.vo2, rest: a.recoveryHours, laps: a.laps?.length }, { load: 123, aerobic: 3.4, anaerobic: 1.2, spm: 170, vo2: 51.3, rest: 25, laps: 5 })
  near(a.km, 10.4, 0.01)
  // One kilometre inside the 600 seconds at 4 m/s takes 250 seconds.
  near(a.best!['1'], 250, 1)
  near(a.best!['5'], 600 + (5000 - 2400) / (1000 / 300), 2)
  assert.ok(a.points!.length <= 2400)
  assert.ok(a.points!.every(p => p.d != null))
})
test('a ride keeps its best power per duration', async () => {
  const points = run(4000, { pace: 120, power: t => (t >= 1000 && t < 2200 ? 280 : 180) })
  const { acts: [a] } = await parseFile(new File([activityFile({ start: Date.UTC(2026, 5, 10, 8), sport: 'cycling', points, load: 90 }) as Uint8Array<ArrayBuffer>], 'rit.fit'))
  assert.equal(a.sport, 'Fietsen')
  assert.deepEqual([a.powerBest!['60'], a.powerBest!['1200']], [280, 280])
  near(a.powerBest!['3600'], 180 + 100 / 3, 1)
  assert.equal(a.spm, undefined)
  assert.equal(a.best, undefined)
})

test('splits use the measured distance and end with the remainder', () => {
  const a = along(samples({ fast: [600, 900, 4] }), 10.2)!
  assert.equal(a.measured, true)
  const list = splits(a)
  assert.equal(list.length, 11)
  near(list.reduce((s, x) => s + x.sec, 0), 3000, 0.5)
  near(list.at(-1)!.km, 0.2, 0.01)
  near(list[0].pace, 300, 1)
  near(list[2].pace, 250, 2)
  near(list[0].hr, 145, 0.1)
  // A remainder under five percent joins the last split.
  assert.deepEqual(splits(a, 5).map(x => Math.round(x.km * 10) / 10), [5, 5.2])
})
test('without a measured distance speed is used, and a wrong total gives nothing', () => {
  const plain = samples().map(p => ({ ...p, d: undefined }))
  near(along(plain, 10)!.total, 10, 1e-9)
  assert.equal(along(plain, 20), undefined)
  assert.equal(along([{ sec: 0 }, { sec: 1 }, { sec: 2 }]), undefined)
  assert.equal(along(undefined), undefined)
  const gps = plain.map(p => ({ ...p, speed: undefined }))
  assert.ok(along(gps)!.total > 5)
})
test('pauses stop the clock for pace but count in a best effort', () => {
  const pts = samples().map((p, i) => (i > 1500 ? { ...p, sec: p.sec + 600, ...(i === 1501 ? { gap: true } : {}) } : p))
  const a = along(pts, 10)!
  near(a.moving.at(-1), 2999, 1)
  near(splits(a).reduce((s, x) => s + x.sec, 0), 2999, 1)
  near(bestStretch(a, 5)!.sec, 1500, 2)
  near(bestStretch(a, 10)!.sec, 3600, 1)
  assert.equal(bestStretch(a, 11), undefined)
  assert.deepEqual(Object.keys(bestDistances(a)!), ['1', '5', '10'])
})
test('best power ignores gaps and drift needs a steady effort', () => {
  assert.equal(bestPowers(samples()), undefined)
  const watts = Array.from({ length: 900 }, (_, i): Sample => ({ sec: i < 450 ? i : i + 300, power: 200, gap: i === 450 }))
  assert.deepEqual(bestPowers(watts), { 5: 200, 60: 200, 300: 200 })
  const tired = drift(along(samples({ hr: t => 140 + (t > 1800 ? 8 : 0) }), 10)!)!
  near(tired.percent, (148 / 140 - 1) * 100, 0.4)
  assert.equal(tired.steady, true)
  assert.equal(drift(along(samples({ fast: [500, 1500, 5.5] }))!)!.steady, false)
  assert.equal(drift(along(samples({}, 900))!), undefined)
})
test('climbing ignores barometer noise and zones follow your own limits', () => {
  const flat = Array.from({ length: 500 }, (_, i): Sample => ({ sec: i, alt: 100 + (i % 2) }))
  assert.equal(climbing(flat).up, 0)
  const hill = Array.from({ length: 101 }, (_, i): Sample => ({ sec: i, alt: i, hr: 100 + i }))
  near(climbing(hill).up, 100, 2)
  assert.deepEqual(zoneTimes(hill, [100, 120, 140, 160, 180]), [19, 20, 20, 20, 21])
})
test('a packed recording comes back the same and stays small', () => {
  const pts = samples({ hr: t => 140 + Math.round(10 * Math.sin(t / 50)) }).slice(0, 2400)
  pts[100].gap = true
  pts[50].pauseUntil = 60
  pts[7].hr = undefined
  const text = pack(pts), back = unpack(text)
  assert.equal(back.length, pts.length)
  assert.equal(back[7].hr, undefined)
  assert.equal(back[100].gap, true)
  assert.equal(back[50].pauseUntil, 60)
  near(back[2000].x, pts[2000].x!, 1e-5)
  near(back[2000].alt, pts[2000].alt!, 0.11)
  near(back[2399].d, pts[2399].d!, 0.51)
  assert.ok(text.length < 40000, String(text.length))
  assert.throws(() => unpack('AAAA'))
})
