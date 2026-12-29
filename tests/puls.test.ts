import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import 'fake-indexeddb/auto'
import { deferred, shift, type Activity } from '../app/core'
import { openRecords, repository } from '../app/local-records'
import { resumeGarmin } from '../app/store'
import { connector } from '../connector/server'
import { gateway, type Mcp } from '../client/claude'
import { LinkError, type Host } from '../client/host'
import { Mirror } from '../client/mirror'
import { memory, Puls, type Repo } from '../client/puls'
import { verdict } from '../health/verdict'
import { FakeDatabase } from './support/database'
import { fakeGarmin, type FakeOptions } from './support/garmin'

const today = '2026-06-16', noon = Date.parse(today + 'T14:00:00Z'), url = 'https://puls.example.test/mcp'
const storage = new Map<string, string>()
Object.assign(globalThis, { localStorage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v), removeItem: (k: string) => storage.delete(k) } })

// The whole chain without a browser: controller, connector and a fake Garmin.
function world(t: TestContext, options: Partial<FakeOptions> = {}) {
  storage.clear()
  resumeGarmin()
  let clock = noon
  t.mock.method(Date, 'now', () => clock)
  const garmin = fakeGarmin({ today, from: '2026-01-05', ...options })
  t.mock.method(globalThis, 'fetch', garmin.fetch)
  const state = { asleep: 0, down: '' }
  const seal = 'test-only-'.repeat(5)
  let app = connector({ PULS_SEAL: seal })
  const mcp: Mcp = {
    async callTool(server, tool, input) {
      assert.equal(server, 'Puls')
      if (state.asleep > 0) { state.asleep--; throw { code: 'server_unavailable', retryable: true } }
      if (state.down) throw { code: state.down }
      const res = await app(new Request(url, { method: 'POST', headers: { 'x-api-key': garmin.key }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: input } }) }))
      if (res.status === 401) throw { code: 'needs_reauth' }
      const { result, error } = await res.json() as { result?: { isError?: boolean; content: { type: string; text: string }[] }; error?: unknown }
      assert.equal(error, undefined, JSON.stringify(error))
      if (result!.isError) throw { code: 'tool_error', result }
      return { payload: JSON.parse(result!.content[0].text) }
    },
  }
  const store = new FakeDatabase()
  function open(repo: Repo, o: { mirror?: boolean; storage?: 'ok' | 'memory' } = {}) {
    const mirror = o.mirror === false ? undefined : new Mirror(store.open(), 'me')
    const host: Host = { kind: 'claude', garmin: gateway(mcp, [1, 1, 1]), mirror, tracks: mirror?.tracks, save: async () => {}, weather: async () => ({}), tiles: async () => new Map() }
    const puls = new Puls(host, repo, o.storage ?? 'ok', () => clock)
    puls.timing = { step: 0, quiet: 1, most: 50, visible: () => true }
    t.after(() => puls.stop())
    return puls
  }
  return { garmin, state, store, open, restart: () => { app = connector({ PULS_SEAL: seal }) }, later: (ms: number) => { clock += ms } }
}
let count = 0
async function disk(name = 'puls-test-' + ++count) {
  const records = repository(await openRecords(name)), notes = new Map<string, unknown>()
  const repo: Repo = { read: () => records.read(), save: s => records.save(s), changed: () => records.changed(), paths: (ids, keep) => records.paths(ids, keep), note: { get: async k => structuredClone(notes.get(k)), set: async (k, v) => { notes.set(k, structuredClone(v)) } } }
  return { repo, notes }
}
async function until(check: () => boolean, what: string, ms = 60000) {
  const end = performance.now() + ms
  while (!check()) {
    if (performance.now() > end) throw Error('Timed out waiting for ' + what)
    await new Promise(ok => setTimeout(ok, 5))
  }
}
const quiet = (p: Puls) => until(() => !p.state.busy && !p.state.behind && !!p.state.saved.pref.history?.done && !p.state.saved.real.acts.some(a => a.date > shift(today, -61) && !a.detailState), 'the background work')

// Opening the page and pressing "I am connected".
const connect = async (p: Puls) => { await p.start(); await p.refresh('manual') }

test('first visit: today at once, then a year of history and the recent recordings', async t => {
  const w = world(t), { repo } = await disk(), puls = w.open(repo)
  await puls.start()
  // Claude asks for permission at the first call, so nothing is asked unasked.
  await puls.refresh('timer')
  await puls.returned()
  assert.equal(w.garmin.calls.length, 0)
  assert.equal(puls.state.connected, false)
  void puls.refresh('manual')
  await until(() => !!puls.state.saved.last, 'today')
  const day = puls.book.day(today)
  assert.ok(day.steps! > 4000 && day.battery! > 20 && day.sleep! > 380 && day.hrv! > 50 && day.rest! > 40, JSON.stringify(day))
  assert.equal(puls.state.connected, true)
  await quiet(puls)
  const { real, pref } = puls.state.saved
  assert.equal(puls.state.problem, undefined)
  assert.equal(real.days[0].date, '2026-01-05')
  assert.ok(real.days.filter(d => d.steps && d.rest && d.sleep && d.hrv && d.wakeBattery).length >= 160)
  assert.ok(real.days.some(d => d.weightKg! > 77))
  assert.equal(pref.zones![0].max, 188)
  assert.equal(real.acts.length, w.garmin.acts.length)
  const runs = real.acts.filter(a => a.sport === 'Hardlopen' && a.date > shift(today, -30))
  assert.ok(runs.every(a => a.load! > 40 && a.vo2 === 49.5 && a.recoveryHours && a.laps?.length && a[deferred] === true && !a.points), JSON.stringify(runs[0]).slice(0, 600))
  assert.equal(w.garmin.tokens(), 1)
  // Nothing is asked twice for the same weeks.
  const windows = w.garmin.calls.filter(c => c.includes('/v2/dailysummaries'))
  assert.equal(new Set(windows).size, windows.length)
  const v = verdict(puls.book, today)
  assert.equal(v.confidence, 'high')
  assert.notEqual(v.state, 'unknown')
  const points = await puls.track(runs[0].id)
  assert.ok(points!.length > 1000 && points![5].d != null)
})
test('the next visit starts from this device and asks only for what is new', async t => {
  const w = world(t), { repo } = await disk(), first = w.open(repo)
  await connect(first)
  await quiet(first)
  await first.syncOnline()
  first.stop()
  w.garmin.calls.length = 0
  w.later(20 * 60000)
  const again = w.open(repo)
  await again.start()
  assert.ok(again.state.saved.real.days.length > 160)
  await again.refresh('manual')
  assert.ok(!w.garmin.calls.some(c => c.includes('/v2/dailysummaries') || c.includes('/download-service/') || c.includes('dailySleep')), w.garmin.calls.join('\n'))
  assert.ok(w.garmin.calls.length <= 9, String(w.garmin.calls.length))
})
test('a second device gets everything from the private copy, recordings included', async t => {
  const w = world(t), one = w.open((await disk()).repo)
  await connect(one)
  await quiet(one)
  await one.editDay(today, d => ({ ...d, labCheck: 4 }))
  await one.syncOnline()
  await until(() => one.state.online.active !== true && !!one.state.online.at, 'the online copy')
  w.garmin.calls.length = 0
  const two = w.open((await disk()).repo)
  await two.start()
  assert.equal(two.state.saved.real.days.length, one.state.saved.real.days.length)
  assert.equal(two.book.day(today).labCheck, 4)
  assert.equal(two.state.saved.pref.history!.done, true)
  // What the first device fetched proves the connection: no button here.
  assert.equal(two.state.connected, true)
  await until(() => !two.state.busy && !two.state.behind, 'the second device')
  const run = two.state.saved.real.acts.find((a: Activity) => a.sport === 'Hardlopen')!
  const points = await two.track(run.id)
  assert.ok(points!.length > 1000)
  assert.ok(!w.garmin.calls.some(c => c.includes('/download-service/')), 'recordings come from the copy')
  // A later edit travels to the open page of the other device.
  await two.editDay(today, d => ({ ...d, habits: { alcohol: true } }))
  await two.syncOnline()
  await until(() => one.book.day(today).habits?.alcohol === true, 'the edit on the first device')
  assert.equal(one.book.day(today).labCheck, 4)
})
test('without lasting storage the private copy is enough', async t => {
  const w = world(t), one = w.open((await disk()).repo)
  await connect(one)
  await quiet(one)
  await one.syncOnline()
  const guest = w.open(memory(), { storage: 'memory' })
  await guest.start()
  assert.equal(guest.state.saved.real.days.length, one.state.saved.real.days.length)
  const run = guest.state.saved.real.acts.find(a => a.sport === 'Fietsen')!
  assert.ok((await guest.track(run.id))!.length > 1000)
})
test('a sleeping server is given time, a missing connector is explained', async t => {
  const w = world(t), puls = w.open((await disk()).repo), seen: string[] = []
  puls.subscribe(() => { const k = puls.state.problem?.kind; if (k && seen.at(-1) !== k) seen.push(k) })
  w.state.asleep = 2
  await connect(puls)
  await until(() => !!puls.state.saved.last, 'the server to wake')
  assert.deepEqual(seen, ['asleep'])
  await until(() => !puls.state.busy, 'the first update')
  assert.equal(puls.state.problem, undefined)
  puls.stop()
  for (const [code, kind] of [['server_not_connected', 'connect'], ['needs_reauth', 'reconnect'], ['selection_required', 'choose'], ['approval_required', 'approve'], ['not_in_manifest', 'approve'], ['held_export', 'blocked']] as const) {
    const other = w.open((await disk()).repo, { mirror: false })
    w.state.down = code
    await other.start()
    await other.refresh('manual')
    assert.equal(other.state.problem?.kind, kind)
    assert.equal(other.state.connected, false)
    w.state.down = ''
    await other.refresh('manual')
    assert.equal(other.state.problem, undefined)
    // Once it has worked, "not connected" means that the server cannot be reached.
    if (kind === 'connect') {
      w.state.down = code
      w.later(6e5 + 1)
      await other.refresh('manual')
      assert.equal(other.snapshot().problem?.kind, 'away')
      w.state.down = ''
    }
    other.stop()
  }
})
test('when Garmin refuses the server the reason and the pause are shown, data stays', async t => {
  let refused = true
  const good = () => new Response('x.' + btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 86400 })) + '.fake-signature')
  const w = world(t, { token: () => (refused ? new Response(null, { status: 500 }) : good()) }), puls = w.open((await disk()).repo)
  await puls.start()
  await puls.refresh('manual')
  assert.equal(puls.state.problem?.kind, 'refused')
  assert.equal(puls.state.problem?.code, 'GC-AUTH-500')
  assert.ok(puls.state.problem!.until! > noon)
  const asked = w.garmin.tokens()
  await puls.refresh('manual')
  assert.equal(w.garmin.tokens(), asked)
  refused = false
  w.later(4000000)
  await puls.refresh('manual')
  assert.equal(puls.state.problem, undefined)
  assert.ok(puls.state.saved.last)
})
test('days you were away are filled in, and late activities are found', async t => {
  const w = world(t), { repo } = await disk(), puls = w.open(repo)
  await connect(puls)
  await quiet(puls)
  // Pretend the last visit was 12 days ago.
  const cut = shift(today, -12)
  await puls['commit'](s => ({ ...s, real: { days: s.real.days.filter(d => d.date <= cut), acts: s.real.acts.filter(a => a.date <= cut) }, ledger: { ...s.ledger, closed: cut } }))
  w.later(3600000)
  await puls.refresh('manual')
  await until(() => !puls.state.busy && !puls.state.behind, 'the gap')
  assert.equal(puls.state.saved.real.days.filter(d => d.date > cut).length, 12)
  assert.equal(puls.state.saved.real.acts.length, w.garmin.acts.length)
  assert.equal(puls.state.saved.ledger!.closed, shift(today, -1))
})
test('your own edits survive every later sync', async t => {
  const w = world(t), puls = w.open((await disk()).repo)
  await connect(puls)
  await quiet(puls)
  const a = puls.state.saved.real.acts[0]
  await puls.editActivity(a.id, x => ({ ...x, name: 'Mijn naam', rpe: 7, note: 'zwaar' }))
  await puls.editDay(shift(today, -2), d => ({ ...d, weightKg: 77.7, scale: { weightKg: 77.7 } }))
  w.later(7 * 3600000)
  await puls.refresh('manual')
  const b = puls.state.saved.real.acts.find(x => x.id === a.id)!
  assert.deepEqual([b.name, b.rpe, b.note, b.load, b[deferred]], ['Mijn naam', 7, 'zwaar', a.load, a[deferred]])
  assert.equal(puls.book.day(shift(today, -2)).weightKg, 77.7)
  await puls.removeActivity(a.id)
  assert.ok(!puls.state.saved.real.acts.some(x => x.id === a.id))
})
test('two windows of the same browser never undo each other', async t => {
  const w = world(t), one = w.open((await disk('shared-window')).repo, { mirror: false }), two = w.open((await disk('shared-window')).repo, { mirror: false })
  await connect(one)
  await quiet(one)
  await two.start()
  await until(() => !two.state.busy && !two.state.behind, 'the second window')
  await one.returned()
  await until(() => !one.state.busy && !one.state.behind, 'the first window')
  await Promise.all([one.editDay('2026-06-10', d => ({ ...d, labCheck: 2 })), two.editDay('2026-06-11', d => ({ ...d, labCheck: 5 }))])
  await one.editDay('2026-06-10', d => ({ ...d, labCheck: 3 }))
  await two.returned()
  await one.returned()
  for (const p of [one, two]) assert.deepEqual([p.book.day('2026-06-10').labCheck, p.book.day('2026-06-11').labCheck], [3, 5])
})
test('the example never mixes with your own data and a backup comes back whole', async t => {
  const w = world(t), puls = w.open((await disk()).repo)
  let file: Blob | undefined
  puls.host.save = async (_, b) => { file = b }
  await connect(puls)
  await quiet(puls)
  await puls.show(true)
  assert.ok(puls.data.acts.some(a => a.id.startsWith('demo')))
  assert.ok(!puls.state.saved.real.acts.some(a => a.id.startsWith('demo')))
  await puls.show(false)
  await puls.backup()
  const other = w.open((await disk()).repo, { mirror: false })
  other.host.garmin.ready = async () => { throw new LinkError({ kind: 'connect' }) }
  await other.start()
  await other.importFiles([new File([file!], 'puls.json')])
  assert.equal(other.state.saved.real.days.length, puls.state.saved.real.days.length)
  assert.equal(other.state.saved.real.acts.length, puls.state.saved.real.acts.length)
  const run = other.state.saved.real.acts.find(a => a.sport === 'Hardlopen')!
  assert.ok((await other.track(run.id))!.length > 1000)
  assert.equal(other.state.notice!.code, 'imported')
  await other.reset()
  assert.equal(other.state.saved.real.days.length, 0)
})
