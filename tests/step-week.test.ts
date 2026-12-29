import test from 'node:test'
import assert from 'node:assert/strict'
import { stepWeek } from '../app/step-week'
import { POST } from '../app/api/garmin/route'

const today = '2027-01-01'
const monday = '2026-12-28'
const tuesday = '2026-12-29'
const records = [
  {date:'2026-12-27',steps:9000},
  {date:monday,steps:0},
  {date:tuesday,steps:8500},
  {date:'2026-12-31',steps:10000},
  {date:today,steps:1500},
  {date:'2027-01-02',steps:4000},
]

test('calendar week crosses a year and still includes later measured days when Monday is selected', () => {
  const week = stepWeek(records,monday,today)
  assert.equal(week.start,monday)
  assert.equal(week.end,'2027-01-03')
  assert.deepEqual(week.rows.map(r => r.steps),[0,8500,undefined,10000,1500,undefined,undefined])
  assert.deepEqual([week.total,week.average,week.measured,week.missing],[20000,18500/3,4,1])
  assert.equal(week.canAdvance,false)
  assert.equal(week.rows.filter(r => r.future).length,2)
})

test('an empty week has no total or average, a recorded zero is valid, negative and fractional counts are not', () => {
  const none = stepWeek([{date:monday,steps:-1},{date:tuesday,steps:1.75}],today,today)
  assert.equal(none.total,undefined)
  assert.equal(none.average,undefined)
  assert.equal(none.missing,5)
  const zero = stepWeek([{date:today,steps:0}],today,today)
  assert.equal(zero.total,0)
  assert.equal(zero.average,undefined)
  assert.equal(stepWeek([{date:monday,steps:0}],today,today).average,0)
  assert.equal(zero.measured,1)
  assert.equal(zero.missing,4)
})

test('a calendar week contains seven distinct dates even with a daylight-saving change or leap day', () => {
  for (const [anchor,first,last] of [
    ['2026-03-29','2026-03-23','2026-03-29'],
    ['2026-10-25','2026-10-19','2026-10-25'],
    ['2024-02-29','2024-02-26','2024-03-03'],
  ]) {
    const week = stepWeek([],anchor,today)
    assert.equal(week.start,first)
    assert.equal(week.end,last)
    assert.equal(new Set(week.rows.map(r=>r.date)).size,7)
    assert.equal(week.canAdvance,true)
  }
})


const origin = 'https://example.test'
function request(extra: Record<string,unknown> = {}) {
  return new Request(origin+'/api/garmin', {method:'POST',
    headers:{origin,'content-type':'application/json','x-cadans':'sync','oai-authenticated-user-id':'test-user'},
    body:JSON.stringify({date:tuesday,days:2,metric:'steps',key:'dummy-input-test',...extra})})
}
test('step history uses a single bounded Garmin daily request and returns only dates and totals', async t => {
  const net = t.mock.method(globalThis,'fetch',async (url:string, init:RequestInit) => {
    if (init.method === 'POST') return new Response('mock-access-test')
    assert.equal(new URL(url).pathname,'/usersummary-service/stats/steps/daily/'+monday+'/'+tuesday)
    return Response.json([
      {calendarDate:monday,totalSteps:0,restingHeartRate:58,profile:'excluded'},
      {calendarDate:tuesday,totalSteps:4301,stepGoal:8500},
      {calendarDate:today,totalSteps:50},
    ])
  })
  const response = await POST(request())
  assert.equal(response.status,200)
  assert.deepEqual(await response.json(),{days:[{date:monday,steps:0},{date:tuesday,steps:4301}]})
  assert.equal(net.mock.callCount(),2)
  assert.match(response.headers.get('cache-control')!,/no-store/)
})

test('malformed step requests are blocked before contacting Garmin and missing days stay unknown', async t => {
  const net = t.mock.method(globalThis,'fetch',async (_url:string, init:RequestInit) =>
    init.method === 'POST' ? new Response('mock-access-test') : new Response(null,{status:204}))
  for (const extra of [{days:8},{days:0},{days:2.4},{file:'5'},{cursor:0},{parts:['summary']}])
    assert.equal((await POST(request(extra))).status,400)
  assert.equal(net.mock.callCount(),0)
  assert.deepEqual(await (await POST(request())).json(),{days:[]})
})
