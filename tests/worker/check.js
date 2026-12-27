import { POST } from './route.js'
import { POST as storage } from './cloud.js'
import { strict as assert } from 'node:assert'
const origin = 'https://cadans.example.test'
function sync(key, file, cursor, metric) {
  return POST(
    new Request(origin + '/api/garmin', {
      method: 'POST',
      headers: {
        origin,
        'x-cadans': 'sync',
        'content-type': 'application/json',
        'oai-authenticated-user-email': 'mobile@example.test',
      },
      body: JSON.stringify({ date: '2026-12-19', days: metric === 'sleep' || metric === 'delta' ? 1 : metric ? 365 : 7, key, file, cursor, metric, parts:metric==='delta'?['summary','energy']:undefined }),
    }),
  )
}
const applicationTest = {
  async test() {
    // No DB/secrets in this isolated worker. Verify the compiled route fails closed.
    const request = (headers) => new Request(origin + '/api/cloud', {
      method:'POST', headers:{origin, 'content-type':'application/json', 'x-puls':'database', ...headers},
      body: JSON.stringify({action:'status'}),
    })
    assert.equal((await storage(request({}))).status, 401)
    const missing = await storage(request({'oai-authenticated-user-id':'test'}))
    assert.equal(missing.status, 503)
    assert.equal((await missing.json()).code, 'setup')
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
    assert.equal(update.data.days[0].battery,45)
    assert.equal(update.data.days[0].steps,2026)
    assert.equal(update.data.days[0].sleep,undefined)
    assert.equal(update.data.days[0].fitnessAge,undefined)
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
