import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { connector } from '../connector/server'
import type { Data } from '../app/core'

const here = 'https://puls.example.test', key = 'fake-garmin-key-0001', callback = 'https://claude.ai/api/mcp/auth_callback'
const seal = 'test-only-'.repeat(5), env = { PULS_SEAL: seal, PUBLIC_URL: here }
const jwt = (seconds = 86400) => 'x.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + seconds })).toString('base64url') + '.fake-signature'
type Reply = (url: URL, init: RequestInit) => Response | undefined
function garminMock(t: TestContext, answer: Reply = () => undefined, token: () => Response = () => new Response(jwt())) {
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (input: string, init: RequestInit = {}) => {
    const url = new URL(input), auth = new Headers(init.headers).get('authorization')
    calls.push((init.method ?? 'GET') + ' ' + url.pathname)
    if (url.host === 'personal.connectapi.garmin.com') assert.equal(auth, init.method === 'POST' ? 'ApiKey ' + key : auth)
    else assert.equal(auth, null)
    if (init.method === 'POST' && url.pathname.endsWith('/token')) return token()
    return answer(url, init) ?? new Response(null, { status: 204 })
  })
  return { calls, tokens: () => calls.filter(c => c.startsWith('POST')).length }
}
const form = (data: Record<string, string>, path = '/token') => new Request(here + path, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(data) })
const rpc = (method: string, params: object = {}, headers: Record<string, string> = { 'x-api-key': key }) =>
  new Request(here + '/mcp', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ jsonrpc: '2.0', id: 7, method, params }) })
async function call(app: ReturnType<typeof connector>, name: string, args: object = {}, headers?: Record<string, string>) {
  const res = await app(rpc('tools/call', { name, arguments: args }, headers))
  const body = await res.json() as { result?: { isError?: boolean; content: { text: string }[] }; error?: { code: number; message: string } }
  return { status: res.status, error: body.error, failed: !!body.result?.isError, data: body.result && JSON.parse(body.result.content[0].text), headers: res.headers }
}
async function register(app: ReturnType<typeof connector>, uris = [callback]) {
  const res = await app(new Request(here + '/register', { method: 'POST', body: JSON.stringify({ redirect_uris: uris, client_name: 'Claude' }) }))
  return { status: res.status, body: await res.json() as { client_id: string; error?: string } }
}
async function authorize(app: ReturnType<typeof connector>, client: string, verifier: string, redirect = callback) {
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  const query = new URLSearchParams({ response_type: 'code', client_id: client, redirect_uri: redirect, code_challenge: challenge, code_challenge_method: 'S256', state: 'st-1', scope: 'garmin offline_access', resource: here + '/mcp' })
  const res = await app(new Request(here + '/authorize?' + query, { headers: { 'accept-language': 'nl-BE,nl;q=0.9' } }))
  const page = await res.text()
  return { status: res.status, page, headers: res.headers, request: page.match(/name="request" value="([\w-]+)"/)?.[1] ?? '' }
}
const verifier = () => randomBytes(32).toString('base64url')

test('discovery tells Claude where to sign in, and an unknown visitor learns nothing else', async () => {
  const app = connector(env)
  const denied = await app(rpc('tools/list', {}, {}))
  assert.equal(denied.status, 401)
  assert.match(denied.headers.get('www-authenticate')!, /^Bearer resource_metadata="https:\/\/puls\.example\.test\/\.well-known\/oauth-protected-resource\/mcp"/)
  const meta = await (await app(new Request(here + '/.well-known/oauth-protected-resource/mcp'))).json() as { resource: string; authorization_servers: string[] }
  assert.equal(meta.resource, here + '/mcp')
  assert.deepEqual(meta.authorization_servers, [here])
  const server = await (await app(new Request(here + '/.well-known/oauth-authorization-server'))).json() as Record<string, unknown>
  assert.equal(server.issuer, here)
  assert.deepEqual(server.code_challenge_methods_supported, ['S256'])
  for (const k of ['authorization_endpoint', 'token_endpoint', 'registration_endpoint']) assert.match(String(server[k]), /^https:\/\/puls\.example\.test\//)
  assert.equal((await app(new Request(here + '/unknown'))).status, 404)
})
test('the front page says how to connect and whether Garmin talks to this server', async t => {
  for (const [status, garmin, text] of [[401, 'open', /Garmin antwoordt deze server/], [500, 'refused', /Garmin weigert deze server/], [429, 'busy', /even te wachten/]] as const) {
    let calls = 0
    t.mock.method(globalThis, 'fetch', async (_: string, init: RequestInit) => { calls++; assert.match(new Headers(init.headers).get('authorization')!, /^ApiKey puls-reach-test$/); return new Response(null, { status }) })
    const app = connector(env), home = await app(new Request(here + '/', { headers: { 'accept-language': 'nl' } })), page = await home.text()
    assert.equal(home.status, 200)
    assert.match(page, /De Puls-server is wakker[\s\S]*https:\/\/puls\.example\.test\/mcp/)
    assert.match(page, text)
    const health = await (await app(new Request(here + '/healthz?garmin'))).json() as { garmin: string; code: string }
    assert.deepEqual([health.garmin, health.code], [garmin, 'GC-AUTH-' + status])
    // The answer is kept for an hour, so visitors cannot make Garmin angry.
    assert.equal(calls, 1)
    assert.equal((await app(new Request(here + '/', { method: 'HEAD' }))).status, 200)
  }
})
test('without its own secret the server refuses to do anything', async () => {
  const app = connector({ PULS_SEAL: seal.slice(0, 5) })
  assert.equal((await app(rpc('tools/list'))).status, 503)
  assert.equal((await app(new Request(here + '/'))).status, 503)
  assert.deepEqual(await (await app(new Request(here + '/healthz'))).json(), { ok: true, ready: false, relay: false })
})
test('the published identity of Claude works without registering, and only towards Claude itself', async t => {
  garminMock(t)
  const app = connector(env), id = 'https://claude.ai/oauth/claude-client-metadata', code_verifier = verifier()
  const page = await authorize(app, id, code_verifier)
  assert.equal(page.status, 200)
  const done = await app(form({ request: page.request, key }, '/authorize')), code = new URL(done.headers.get('location')!).searchParams.get('code')!
  const answer = await (await app(form({ grant_type: 'authorization_code', code, code_verifier, client_id: id, redirect_uri: callback }))).json() as { access_token: string; refresh_token: string }
  assert.equal((await call(app, 'puls_status', {}, { authorization: 'Bearer ' + answer.access_token })).status, 200)
  assert.equal((await app(form({ grant_type: 'refresh_token', refresh_token: answer.refresh_token, client_id: 'https://claude.ai/oauth/other' }))).status, 400)
  assert.equal((await authorize(app, id, verifier(), 'https://evil.example/cb')).status, 400)
  for (const bad of ['https://claude.ai.evil.example/id', 'http://claude.ai/id', 'https://claude.ai/', 'https://claude.ai/id?x=1']) assert.equal((await authorize(app, bad, verifier())).status, 400, bad)
})
test('only Claude may register an address that receives codes', async () => {
  const app = connector(env)
  assert.equal((await register(app)).status, 201)
  assert.equal((await register(app, ['http://localhost:51234/callback'])).status, 201)
  for (const bad of ['https://evil.example/cb', 'https://claude.ai.evil.example/api/mcp/auth_callback', 'https://claude.ai/other', 'javascript:alert(1)', 'http://10.0.0.8/callback'])
    assert.equal((await register(app, [bad])).body.error, 'invalid_redirect_uri', bad)
})

test('the whole sign-in: paste the key once, get a sealed connection, read data', async t => {
  const net = garminMock(t, url => url.pathname.endsWith('/usersummary/daily') ? Response.json({ calendarDate: '2026-12-01', totalSteps: 4321 }) : undefined)
  const app = connector(env), code_verifier = verifier()
  const { body: client } = await register(app)
  const page = await authorize(app, client.client_id, code_verifier)
  assert.equal(page.status, 200)
  assert.match(page.page, /Koppel je Garmin/)
  assert.match(page.headers.get('content-security-policy')!, /default-src 'none'.*frame-ancestors 'none'/)
  const done = await app(form({ request: page.request, key }, '/authorize'))
  assert.equal(done.status, 303)
  const target = new URL(done.headers.get('location')!)
  assert.equal(target.origin + target.pathname, callback)
  assert.equal(target.searchParams.get('state'), 'st-1')
  const code = target.searchParams.get('code')!
  assert.ok(!done.headers.get('location')!.includes(key))
  const swap = { grant_type: 'authorization_code', code, client_id: client.client_id, redirect_uri: callback }
  assert.equal((await (await app(form({ ...swap, code_verifier: verifier() }))).json() as { error: string }).error, 'invalid_grant')
  // A code works once, also when the first attempt was wrong.
  assert.equal((await app(form({ ...swap, code_verifier }))).status, 400)

  const second = await authorize(app, client.client_id, code_verifier)
  const again = new URL((await app(form({ request: second.request, key }, '/authorize'))).headers.get('location')!).searchParams.get('code')!
  const res = await app(form({ ...swap, code: again, code_verifier }))
  assert.equal(res.status, 200)
  const tokens = await res.json() as { access_token: string; refresh_token: string; expires_in: number; token_type: string }
  assert.equal(tokens.token_type, 'Bearer')
  assert.ok(!JSON.stringify(tokens).includes(key))
  const bearer = { authorization: 'Bearer ' + tokens.access_token }
  const day = await call(app, 'puls_day', { date: '2026-12-01', parts: ['summary'] }, bearer)
  assert.equal(day.failed, false)
  assert.equal((day.data as { data: Data }).data.days[0].steps, 4321)
  assert.equal(net.tokens(), 1)
  // A refresh token is no access token, and the other way around.
  assert.equal((await app(rpc('tools/list', {}, { authorization: 'Bearer ' + tokens.refresh_token }))).status, 401)
  const refreshed = await app(form({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: client.client_id }))
  assert.equal(refreshed.status, 200)
  assert.equal((await app(form({ grant_type: 'refresh_token', refresh_token: tokens.access_token, client_id: client.client_id }))).status, 400)
  const other = await register(app)
  assert.equal((await app(form({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: other.body.client_id }))).status, 400)
  // Another server secret cannot open these tokens.
  assert.equal((await connector({ ...env, PULS_SEAL: [...seal].reverse().join('') })(rpc('tools/list', {}, bearer))).status, 401)
})
test('the form explains a wrong key, a refused server and a pause, and never repeats the key', async t => {
  let status = 401
  garminMock(t, undefined, () => new Response(null, { status }))
  const { body: client } = await register(connector(env))
  const submit = async (data: Record<string, string>) => {
    const app = connector(env), page = await authorize(app, client.client_id, verifier())
    const res = await app(form({ request: page.request, ...data }, '/authorize'))
    return { status: res.status, text: await res.text() }
  }
  const refused = await submit({ key })
  assert.match(refused.text, /does not accept this key/)
  assert.ok(!refused.text.includes(key))
  assert.doesNotMatch(refused.text, /name="anyway"/)
  status = 500
  assert.match((await submit({ key })).text, /refusing this server[\s\S]*name="anyway"/)
  assert.equal((await submit({ key, anyway: '1' })).status, 303)
  status = 429
  assert.match((await submit({ key })).text, /asks you to wait/)
  assert.match((await submit({ key: 'with a space' })).text, /no spaces/)
  assert.equal((await submit({ request: 'x'.repeat(60), key })).status, 400)
})
test('a sign-in request cannot be sent to another address or forged from another site', async t => {
  garminMock(t)
  const app = connector(env), { body: client } = await register(app)
  assert.equal((await authorize(app, client.client_id, verifier(), 'https://claude.com/api/mcp/auth_callback')).status, 400)
  assert.equal((await authorize(app, 'x'.repeat(80), verifier())).status, 400)
  const local = await register(app, ['http://localhost:4000/callback'])
  assert.equal((await authorize(app, local.body.client_id, verifier(), 'http://localhost:4999/callback')).status, 200)
  const page = await authorize(app, client.client_id, verifier())
  const forged = new Request(here + '/authorize', { method: 'POST', headers: { origin: 'https://evil.example' }, body: new URLSearchParams({ request: page.request, key }) })
  assert.equal((await app(forged)).status, 403)
  let last = 0
  for (let i = 0; i < 14; i++) last = (await app(form({ request: page.request, key }, '/authorize'))).status
  assert.equal(last, 429)
})

test('the protocol: handshake, tool list and clear errors', async t => {
  garminMock(t)
  const app = connector(env)
  const hello = await (await app(rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'x', version: '1' } }))).json() as { result: { protocolVersion: string; serverInfo: { name: string } } }
  assert.equal(hello.result.protocolVersion, '2025-06-18')
  assert.equal(hello.result.serverInfo.name, 'puls')
  const note = await app(new Request(here + '/mcp', { method: 'POST', headers: { 'x-api-key': key }, body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) }))
  assert.equal(note.status, 202)
  const list = await (await app(rpc('tools/list'))).json() as { result: { tools: { name: string; annotations: { readOnlyHint: boolean }; inputSchema: { additionalProperties: boolean } }[] } }
  assert.deepEqual(list.result.tools.map(x => x.name), ['puls_status', 'puls_day', 'puls_range', 'puls_activities', 'puls_extra', 'puls_file', 'puls_weather', 'puls_map'])
  assert.ok(list.result.tools.every(x => x.annotations.readOnlyHint && x.inputSchema.additionalProperties === false))
  assert.equal((await app(new Request(here + '/mcp', { headers: { 'x-api-key': key } }))).status, 405)
  assert.equal((await call(app, 'missing')).error!.code, -32602)
  assert.match((await call(app, 'puls_day', { date: '2026-12-01', extra: 1 })).error!.message, /Unknown: extra/)
  assert.match((await call(app, 'puls_day')).error!.message, /Missing: date/)
  assert.equal((await call(app, 'puls_day', { date: '2026-02-31' })).data.code, 'INPUT')
  assert.equal((await call(app, 'puls_range', { end: '2026-12-01', days: 29 })).data.code, 'INPUT')
  assert.equal((await app(new Request(here + '/mcp', { method: 'POST', headers: { 'x-api-key': key }, body: '{' }))).status, 400)
})
test('one Garmin token serves many calls, also after the server slept', async t => {
  const net = garminMock(t)
  const first = connector(env)
  const status = await call(first, 'puls_status', { app: true })
  assert.equal(status.data.ready, true)
  assert.ok(status.data.ticket.length > 40)
  await call(first, 'puls_day', { date: '2026-12-01', parts: ['summary'] })
  assert.equal(net.tokens(), 1)
  // A new process has an empty memory; the page hands back its sealed ticket.
  const awake = connector(env)
  const day = await call(awake, 'puls_day', { date: '2026-12-01', parts: ['summary'], app: true, ticket: status.data.ticket })
  assert.equal(day.failed, false)
  assert.equal(day.data.ticket, undefined)
  assert.equal(net.tokens(), 1)
  // Someone else's ticket is worthless with your key.
  garminMock(t)
  const stranger = connector(env)
  const res = await stranger(rpc('tools/call', { name: 'puls_status', arguments: { ticket: status.data.ticket } }, { 'x-api-key': key }))
  assert.equal(res.status, 200)
  // Claude in a chat never sees the ticket.
  assert.equal((await call(connector(env), 'puls_status')).data.ticket, undefined)
})
test('a refused data centre is reported with a pause and not asked again at once', async t => {
  const net = garminMock(t, undefined, () => new Response(null, { status: 500 }))
  const app = connector(env)
  const a = await call(app, 'puls_status')
  assert.equal(a.failed, true)
  assert.equal(a.data.code, 'GC-AUTH-500')
  assert.ok(a.data.retryInSeconds >= 50)
  const b = await call(app, 'puls_day', { date: '2026-12-01' })
  assert.equal(b.data.code, 'GC-AUTH-500')
  assert.equal(net.tokens(), 1)
})
test('a key that Garmin rejects asks to connect again', async t => {
  garminMock(t, undefined, () => new Response(null, { status: 401 }))
  const res = await connector(env)(rpc('tools/call', { name: 'puls_status', arguments: {} }))
  assert.equal(res.status, 401)
  assert.match(res.headers.get('www-authenticate')!, /invalid_token/)
})
test('the relay stands in for the token address and gets the key in the body only', async t => {
  const seen: string[] = []
  t.mock.method(globalThis, 'fetch', async (input: string, init: RequestInit = {}) => {
    seen.push(input)
    if (input.startsWith('https://script.google.example/')) {
      assert.deepEqual(JSON.parse(String(init.body)), { key, secret: 'relay-secret' })
      assert.equal(new Headers(init.headers).get('authorization'), null)
      return Response.json({ status: 200, token: jwt() })
    }
    return new Response(null, { status: 204 })
  })
  const app = connector({ ...env, GARMIN_RELAY_URL: 'https://script.google.example/exec', GARMIN_RELAY_SECRET: 'relay-secret' })
  assert.equal((await call(app, 'puls_status')).data.ready, true)
  assert.ok(!seen.some(u => u.includes('personal-api-key')))
  t.mock.method(globalThis, 'fetch', async () => Response.json({ status: 500 }))
  assert.equal((await call(connector({ ...env, GARMIN_RELAY_URL: 'https://script.google.example/exec' }), 'puls_status')).data.code, 'GC-AUTH-500')
})

test('a period reads every range once: nested summaries, weigh-ins, battery curve and activities', async t => {
  const end = '2026-11-28', date = '2026-11-20'
  const net = garminMock(t, url => {
    if (url.pathname.endsWith('/v2/dailysummaries')) return Response.json({ data: [{ calendarDate: date,
      movement: { steps: { value: 9123, goal: 8000 }, floorsAscended: { value: 7 } }, intensityMinutes: { moderate: 20, vigorous: 15 },
      heartRate: { restingValue: 47, minValue: 44, maxValue: 161 }, stress: { avgLevel: 26, restDurationInMillis: 36000000, highStressDurationInMillis: 1800000 },
      calories: { burnedActive: 600, burnedTotal: 2500 }, hydration: { consumedInMl: 1500 }, pulseOx: { avgValue: 96 }, bodyBattery: { chargedValue: 55, drainedValue: 50 } }] })
    if (url.pathname.endsWith('/dailySleepSummariesByDate')) return Response.json([{ calendarDate: date, sleepTimeSeconds: 27000, avgHeartRate: 49, avgSleepStress: 14,
      nextSleepNeed: { actual: 480, recommendedBedtimeStartMins: -90, recommendedBedtimeEndMins: -60 }, breathingDisruptionSeverity: 'LOW' }])
    if (url.pathname.includes('/hrv/daily/')) return Response.json({ hrvSummaries: [{ calendarDate: date, lastNightAvg: 61, weeklyAvg: 60, status: 'BALANCED' }] })
    if (url.pathname.includes('/weight/range/')) {
      assert.equal(url.searchParams.get('includeAll'), 'true')
      return Response.json({ dailyWeightSummaries: [{ summaryDate: date, latestWeight: { date: Date.parse(date), weight: 78400, bodyFat: 17.2, muscleMass: 36500 } }] })
    }
    if (url.pathname.includes('/bodyBattery/reports/daily')) return Response.json([{ date, charged: 55, drained: 50,
      bodyBatteryValuesArray: [[Date.parse(date + 'T06:00:00Z'), 'MEASURED', 90]],
      bodyBatteryActivityEvent: [{ eventType: 'SLEEP', eventStartTimeGmt: date + 'T00:00:00', durationInMilliseconds: 27000000, bodyBatteryImpact: 52 },
        { eventType: 'ACTIVITY', eventStartTimeGmt: date + 'T17:00:00', durationInMilliseconds: 3000000, bodyBatteryImpact: -12, activityId: 555, activityName: 'Loop' }] }])
    if (url.pathname.endsWith('/activities/search/activities')) return Response.json([{ activityId: 555, activityName: 'Loop', startTimeLocal: date + ' 18:00:00', activityType: { typeKey: 'running' },
      duration: 3000, distance: 10000, averageRunningCadenceInStepsPerMinute: 171, fastestSplit_5000: 1440.4, avgStrideLength: 117, vO2MaxValue: 51, locationName: 'Testdorp', trainingEffectLabel: 'TEMPO' },
      { activityId: 556, activityName: 'Buiten de periode', startTimeLocal: '2026-10-01 18:00:00', activityType: { typeKey: 'running' }, duration: 100 }])
  })
  const { data, failed } = await call(connector(env), 'puls_range', { end, days: 28 })
  assert.equal(failed, false)
  const [day] = (data as { data: Data }).data.days
  assert.deepEqual({ steps: day.steps, floors: day.floors, moderate: day.moderate, vigorous: day.vigorous, rest: day.rest, stress: day.stress, water: day.water, sleep: day.sleep, sleepHr: day.sleepHr,
    sleepStress: day.sleepStress, hrv: day.hrv, hrvStatus: day.hrvStatus, weightKg: day.weightKg, bedFrom: day.bedFrom, bedTo: day.bedTo, nextNeed: day.nextNeed, stressHigh: day.stressHigh, stressRest: day.stressRest, charged: day.charged },
  { steps: 9123, floors: 7, moderate: 20, vigorous: 15, rest: 47, stress: 26, water: 1500, sleep: 450, sleepHr: 49, sleepStress: 14, hrv: 61, hrvStatus: 'BALANCED', weightKg: 78.4, bedFrom: 1350, bedTo: 1380, nextNeed: 480, stressHigh: 30, stressRest: 600, charged: 55 })
  assert.deepEqual(day.batteryEvents!.map(e => [e.kind, e.impact, e.activity]), [['SLEEP', 52, undefined], ['ACTIVITY', -12, '555']])
  const acts = (data as { data: Data }).data.acts
  assert.equal(acts.length, 1)
  assert.deepEqual([acts[0].spm, acts[0].best!['5'], acts[0].stride, acts[0].vo2, acts[0].place, acts[0].effect], [171, 1440, 1.17, 51, 'Testdorp', 'TEMPO'])
  assert.ok(!net.calls.some(c => c.includes('/weight/all/')))
  assert.equal(net.calls.length, 8, net.calls.join('\n'))
})
test('files come in slices, weather and map requests carry no health data', async t => {
  const file = randomBytes(5000)
  const net = garminMock(t, url => {
    if (url.pathname.includes('/download-service/')) return new Response(file)
    if (url.host.endsWith('open-meteo.com')) {
      assert.equal(url.searchParams.get('latitude'), '50.8')
      return Response.json({ hourly: { time: [1], temperature_2m: [8] }, other: 1 })
    }
    if (url.host === 'tiles.openfreemap.org') return url.pathname.endsWith('/1.pbf') ? new Response(null, { status: 404 }) : new Response(new Uint8Array([26, 7, 120, 2, 10, 3, 112, 111, 105, 26, 9, 10, 5, 119, 97, 116, 101, 114, 40, 1]))
  })
  const app = connector(env)
  const a = await call(app, 'puls_file', { id: '123', length: 3000 }), b = await call(app, 'puls_file', { id: '123', offset: 3000, length: 3000 })
  assert.equal(a.data.total, 5000)
  assert.ok(Buffer.concat([Buffer.from(a.data.data, 'base64'), Buffer.from(b.data.data, 'base64')]).equals(file))
  assert.deepEqual((await call(app, 'puls_weather', { lat: 50.8123, lon: 5.18, start: '2026-11-01', end: '2026-11-02' })).data, { hourly: { time: [1], temperature_2m: [8] } })
  assert.equal((await call(app, 'puls_weather', { lat: 50.8, lon: 5.1, start: '2026-11-01', end: '2026-12-02' })).data.code, 'INPUT')
  // Only the layers that Puls draws travel, gzipped: the shops stay behind.
  const { tiles } = (await call(app, 'puls_map', { tiles: ['14/8429/5494', '14/8429/1'] })).data as { tiles: Record<string, string> }
  assert.deepEqual(Object.keys(tiles), ['14/8429/5494'])
  assert.deepEqual([...gunzipSync(Buffer.from(tiles['14/8429/5494'], 'base64'))], [26, 9, 10, 5, 119, 97, 116, 101, 114, 40, 1])
  assert.equal((await call(app, 'puls_map', { tiles: ['15/1/1'] })).data.code, 'INPUT')
  assert.equal(net.tokens(), 1)
})
test('a token that expired early is replaced once, without bothering the user', async t => {
  let first = true
  const net = garminMock(t, url => {
    if (!url.pathname.includes('/download-service/')) return
    if (first) { first = false; return new Response(null, { status: 401 }) }
    return new Response('file')
  })
  const { data } = await call(connector(env), 'puls_file', { id: '9' })
  assert.equal(data.total, 4)
  assert.equal(net.tokens(), 2)
})
test('heart rate zones come from the athlete\'s own settings', async t => {
  garminMock(t, url => url.pathname.endsWith('/heartRateZones/v2') ? Response.json([
    { sport: 'RUNNING', zone1Floor: 100, zone2Floor: 120, zone3Floor: 140, zone4Floor: 155, zone5Floor: 170, maxHeartRateUsed: 186, restingHeartRateUsed: 47, lactateThresholdHeartRateUsed: 168 },
    { sport: 'CYCLING', zone1Floor: 100, zone2Floor: 90, zone3Floor: 140, zone4Floor: 155, zone5Floor: 170 }]) : undefined)
  const { data } = await call(connector(env), 'puls_extra', { kind: 'zones', date: '2026-12-01' })
  assert.deepEqual(data.zones, [{ sport: 'RUNNING', floors: [100, 120, 140, 155, 170], max: 186, rest: 47, threshold: 168 }])
})
