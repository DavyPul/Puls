import { POST } from './route.js'
import { POST as storage } from './cloud.js'
import { strict as assert } from 'node:assert'
const origin = 'https://cadans.example.test'
function sync(key, file, cursor, metric, live=false) {
  return POST(
    new Request(origin + '/api/garmin', {
      method: 'POST',
      headers: {
        origin,
        'x-cadans': 'sync',
        Accept: live ? 'application/x-ndjson' : 'application/json',
        'content-type': 'application/json',
        'oai-authenticated-user-email': 'mobile@example.test',
      },
      body: JSON.stringify({ date: '2026-12-19', days: metric === 'sleep' || metric === 'delta' ? 1 : metric ? 365 : 7, key, file, cursor, metric, parts:metric==='delta'?(live?['summary','energy','activities']:['summary','energy']):undefined }),
    }),
  )
}
const applicationTest = {
  async test() {
    // No DB or owner account in this isolated worker. Verify the compiled route fails closed.
    const request = (headers) => new Request(origin + '/api/cloud', {
      method:'POST', headers:{origin, 'content-type':'application/json', 'x-puls':'database', ...headers},
      body: JSON.stringify({action:'status'}),
    })
    assert.equal((await storage(request({}))).status, 401)
    const tick=(extra={})=>storage(new Request(origin+'/api/cloud',{
      method:'POST',headers:{'content-type':'application/json','x-puls':'garmin-tick',...extra},body:'{}'}))
    assert.equal((await tick({origin})).status,403)
    assert.equal((await tick()).status,503) // isolated worker has no D1 binding
    const missing = await storage(request({'oai-authenticated-user-id':'test'}))
    assert.equal(missing.status, 503)
    assert.equal((await missing.json()).code, 'setup')
    const session=crypto.randomUUID()
    const fetchSteps=auth=>POST(new Request(origin+'/api/garmin',{
      method:'POST',headers:{origin,'content-type':'application/json','x-cadans':'sync',
        'x-puls-session':session,'oai-authenticated-user-id':'test-only'},
      body:JSON.stringify({date:'2026-12-19',days:1,metric:'sleep',...auth})
    }))
    const grant=await fetchSteps({key:'fixture-normal'})
    const ticket=grant.headers.get('X-Puls-Ticket')
    assert.ok(ticket&&!ticket.includes('fixture-bearer'))
    const second=await fetchSteps({ticket})
    assert.equal(second.status,200)
    assert.equal((await second.json()).days[0].sleepStart,1410)
    const ok = await sync('fixture-normal')
    assert.equal(ok.status, 200)
    const result = await ok.json()
    assert.equal(result.data.days[0].steps, 2026)
    assert.equal(result.data.days[0].fitnessAge,41.5)
    assert.equal(result.data.days[0].ageGoal,39)
    assert.equal(result.data.days[0].unrelated,undefined)
    assert.equal(result.data.days[0].temp, -0.3)
    assert.equal(result.data.days[0].sleep, 460)
    assert.equal(result.warnings.length, 0)
    const delta=await sync('fixture-normal',undefined,undefined,'delta')
    assert.equal(delta.status,200)
    const update=await delta.json()
    assert.equal(update.batteryReports['2026-12-19'].chunks,288)
    assert.equal(update.batteryReports['2026-12-19'].received,2)
    assert.equal(update.batteryReports['2026-12-19'].usable,2)
    assert.equal(update.data.days[0].battery,45)
    assert.deepEqual(update.data.days[0].batteryReadings,[
      {at:Date.parse('2026-12-19T07:11:00Z'),value:52},
      {at:Date.parse('2026-12-19T07:13:00Z'),value:45},
    ])
    assert.equal(update.data.days[0].steps,2026)
    assert.equal(update.data.days[0].sleep,undefined)
    assert.equal(update.data.days[0].fitnessAge,undefined)
    // Exercise the same endpoints as today's live sync. The summary (52)
    // has no measurement time, while the last actual reading (45) is stale.
    const realNow = Date.now
    try {
      const fetched = Date.parse('2026-12-19T10:30:00Z')
      Date.now = () => fetched
      const live = await sync('fixture-normal',undefined,undefined,'delta')
      assert.equal(live.status,200)
      const {data:{days:[today]}} = await live.json()
      assert.equal(today.battery,52)
      assert.equal(today.batteryAt,undefined)
      assert.deepEqual(today.batterySummary,{value:52,receivedAt:fetched})
      assert.deepEqual(today.batterySample,{value:45,at:Date.parse('2026-12-19T07:13:00Z')})
      const streamed = await sync('fixture-normal',undefined,undefined,'delta',true)
      assert.equal(streamed.headers.get('Content-Type'),'application/x-ndjson')
      const chunks = new TextDecoder().decode(await streamed.arrayBuffer()).split('\n').map(s=>JSON.parse(s))
      assert.equal(chunks.length,2)
      assert.equal(chunks[0].battery,52)
      assert.deepEqual(chunks[0].batterySample,today.batterySample)
      assert.deepEqual(chunks[0].batteryReadings,update.data.days[0].batteryReadings)
      assert.deepEqual(chunks[1].data.days[0].batteryReadings,chunks[0].batteryReadings)
      assert.equal(chunks[1].batteryReports['2026-12-19'].usable,2)
      assert.equal(chunks[0].steps,undefined)
      assert.deepEqual(chunks[1].data.days,[today])
      assert.deepEqual(chunks[1].data.acts.map(a=>[a.garminId,a.date]),[['618','2026-12-18']])
    } finally { Date.now = realNow }
    const night = await sync('fixture-normal', undefined, undefined, 'sleep')
    assert.equal(night.status, 200)
    const {days:[d]} = await night.json()
    assert.equal(d.date,'2026-12-19')
    assert.equal(d.sleepStart,1410)
    assert.equal(d.sleepEnd,370)
    assert.equal(d.sleepTimeline.segments[0].stage,'light')
    const oxygen = await sync('fixture-normal', undefined, undefined, 'vo2')
    assert.equal(oxygen.status, 200)
    assert.deepEqual((await oxygen.json()).days, [{date:'2026-03-30',vo2:51,vo2General:47.6}])
    const archive = await sync('fixture-normal', undefined, 0)
    assert.equal(archive.status, 200)
    const page = await archive.json()
    assert.equal(page.data.acts[0].discipline, 'Padel')
    assert.equal(page.data.acts[0].date, '2020-03-20')
    assert.equal(page.next, null)
    const redirect = await sync('fixture-redirect')
    assert.equal(redirect.status, 502)
    assert.match(await redirect.text(), /GC-AUTH-307/)
    const file = await sync('fixture-normal', '123')
    assert.equal(file.status, 502)
    assert.match(await file.text(), /GC-FILE-302/)
  },
}

export default applicationTest
