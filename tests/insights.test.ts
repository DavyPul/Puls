import test from 'node:test'
import assert from 'node:assert/strict'
import { POST } from '../app/api/garmin/route'
import { parseGarmin } from '../app/garmin'
import { parseFile } from '../app/import'
import { empty, combine, initial, shift, type Data, type Feeling } from '../app/core'
import { open } from '../health/book'
import { readFileSync } from 'node:fs'
const date = '2026-12-19'
const incoming = (cursor: unknown) =>
  new Request('https://test.invalid/api/garmin', {
    method: 'POST',
    headers: {
      origin: 'https://test.invalid',
      'x-cadans': 'sync',
      'content-type': 'application/json',
      'oai-authenticated-user-email': 'user@example.test',
    },
    body: JSON.stringify({ date, days: 7, cursor, key: 'dummy-test-key' }),
  })
const row = (i: number) => ({
  startTimeLocal: shift(date, -i) + ' 13:15:00',
  activityId: i + 1,
  activityName: 'sport ' + i,
  activityType: { typeKey: i % 2 ? 'padel' : 'mountain_biking' },
  duration: i * 2,
  activityTrainingLoad: 50,
  bodyBatteryChange: -10,
  aerobicTrainingEffect: 2.9,
  address: 'private-location',
  startLatitude: 20.81,
})
test('Personal API full archive, including short pages, no date bounds or sport filter', async (t) => {
  const records = Array.from({ length: 1321 }, (_, i) => row(i))
  const offsets: number[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(init.redirect, 'manual')
    if (init.method === 'POST') return new Response('mock-access-test')
    const path = new URL(url)
    assert.ok(path.pathname.endsWith('/search/activities'))
    assert.equal(path.searchParams.get('excludeChildren'), 'false')
    assert.deepEqual([...path.searchParams.keys()].sort(), ['excludeChildren', 'limit', 'start'])
    const start = Number(path.searchParams.get('start'))
    offsets.push(start)
    return Response.json({ activities: records.slice(start, start + 67) })
  })
  let cursor: number | null = 0,
    all: Data = empty
  do {
    const r = await POST(incoming(cursor))
    assert.equal(r.status, 200)
    const txt = await r.text()
    assert.doesNotMatch(txt, /private-location|20\.81|dummy-test-key|mock-access-test/)
    const res = JSON.parse(txt)
    assert.equal(res.skipped, 0)
    all = combine(all, res.data)
    cursor = res.next
    assert.ok(offsets.length < 25)
  } while (cursor != null)
  assert.equal(all.acts.length, 1321)
  assert.equal(offsets.at(-1), 1321)
  assert.equal(all.acts.at(-1)?.date, shift(date, -1320))
  assert.ok(all.acts.some((a) => a.discipline === 'Padel'))
  assert.equal(all.acts.filter((a) => a.discipline === 'Mountainbiken' && a.sport === 'Fietsen').length, 661)
  assert.equal(all.acts[0].load, 50)
  assert.equal(all.acts[0].batteryChange, -10)
  assert.equal(all.acts[0].aerobic, 2.9)
})
test('Validate offsets, pause on rate limit, safe continuation, repeated page guard', async (t) => {
  let mode = 0
  const mock = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (init.method === 'POST') return new Response('mock-access-test')
    const pos = new URL(url).searchParams.get('start')
    if (mode === 0) return new Response('redacted', { status: 429 })
    if (mode === 1 && pos === '401') return Response.json([])
    return Response.json([row(400)])
  })
  for (const x of [-1, 0.5, '100', null, []]) assert.equal((await POST(incoming(x))).status, 400)
  assert.equal(mock.mock.callCount(), 0)
  assert.equal((await POST(incoming(400))).status, 429)
  assert.equal(mock.mock.callCount(), 2)
  mode = 1
  const response = await POST(incoming(400))
  assert.equal(response.status, 200)
  const saved = (await response.json()) as { data: Data; next: number | null }
  assert.equal(saved.data.acts[0].garminId, '401')
  assert.equal(saved.next, null)
  mode = 2
  assert.equal((await POST(incoming(400))).status, 502)
})
const feeling: Feeling = { energy: 6, strength: 7, legs: 5, drive: 8, note: 'Een rit.' }
test('Distinct IDs at same time and unknown disciplines survive resync and backup with local entries', async () => {
  const data = parseGarmin([
    row(0),
    { ...row(0), activityId: 2 },
    { ...row(0), activityId: 3, activityType: { typeKey: 'surprise_sport' } },
  ])
  assert.equal(data.acts.length, 3)
  assert.equal(data.acts[2].discipline, 'Surprise sport')
  data.acts[0].note = 'Test'
  data.acts[0].favorite = true
  data.days.push({ date, feeling })
  const synced = combine(
    data,
    parseGarmin([row(0), { calendarDate: date, bodyBatteryAtWakeTime: 81, bodyBatteryHighestValue: 84 }]),
  )
  const backup = await parseFile(new File([JSON.stringify({ cadans: 1, data: synced })], 'test.json'))
  assert.equal(backup.acts.length, 3)
  assert.equal(backup.acts[0].note, 'Test')
  assert.equal(backup.acts[0].favorite, true)
  assert.equal(backup.acts[0].discipline, 'Mountainbiken')
  assert.equal(backup.days[0].feeling?.strength, 7)
  assert.equal(backup.days[0].wakeBattery, 81)
  assert.equal(backup.days[0].peakBattery, 84)
})
test('Android launch assets and protected manifest', () => {
  const file = JSON.parse(readFileSync('public/cadans.webmanifest', 'utf8'))
  assert.equal(file.name, 'Puls')
  assert.equal(file.short_name, 'Puls')
  assert.equal(file.id, '/')
  assert.equal(file.display, 'standalone')
  assert.equal(file.start_url, '/')
  for (const n of [192, 512]) {
    const icon = file.icons.find((a: { sizes: string }) => a.sizes === n + 'x' + n)
    const png = readFileSync('public' + icon.src)
    assert.equal(png.readUInt32BE(16), n)
    assert.equal(png.readUInt32BE(20), n)
  }
  assert.match(readFileSync('app/layout.tsx', 'utf8'), /crossOrigin="use-credentials"/)
})
test('Multisport legs retained and searchable without duplicate volume', () => {
  const { acts } = parseGarmin([
    { ...row(0), activityType: { typeKey: 'triathlon' }, duration: 5500 },
    { ...row(1), parentId: 1, activityType: { typeKey: 'swimming' }, duration: 500 },
    { ...row(2), parentId: 1, activityType: { typeKey: 'road_biking' }, duration: 3600 },
    { ...row(3), parentId: 1, activityType: { typeKey: 'running' }, duration: 1400 },
  ])
  const sessions = (list: typeof acts) => open({ days: [], acts: list }, initial).sessions(shift(date, -10), date)
  assert.equal(acts.length, 4)
  assert.deepEqual(sessions(acts).map((a) => a.sec), [5500])
  // Legs without their parent still count on their own.
  assert.equal(sessions(acts.filter((a) => a.parentId)).length, 3)
  assert.ok(acts.some((a) => a.discipline === 'Wielrennen'))
})
