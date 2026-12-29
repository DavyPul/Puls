import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { StepWeek } from '../app/step-chart'
import { changeStepWeek, newStepDays, stepGap, stepWeek } from '../app/step-week'
import { AppContext, type Context } from '../app/context'
import { type Day, initial } from '../app/core'
import { gap } from '../app/delta'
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
function render(days: Day[], date=today, demo=false, detailed=false) {
  const value: Partial<Context> = { today, date, data:{days,acts:[]}, pref: {...initial,steps:10000},
    day:days.find(d=>d.date===date) ?? {date}, demo, connected:true }
  return renderToStaticMarkup(createElement(AppContext.Provider, {value:value as Context},
    createElement(StepWeek, {detailed})))
}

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

test('week navigation preserves the weekday and clamps a future selection to today', () => {
  assert.equal(changeStepWeek(today,-1,today),'2026-12-25')
  assert.equal(changeStepWeek('2026-12-27',1,today),today)
  assert.equal(changeStepWeek('2026-12-21',1,today),monday)
  assert.equal(changeStepWeek(today,1,today),today)
})

test('day totals override incomplete activity details and between-sync changes on the home graph', () => {
  const day:Day = {date:today,steps:3800,stepChecks:[[Date.parse(today+'T08:01Z'),2000,60],[Date.parse(today+'T08:40Z'),3500,60]]}
  const html = render([day])
  assert.equal((html.match(/data-value=/g) ?? []).length,7)
  assert.match(html,/Stappen per dag/)
  assert.match(html,/3\.800 stappen/)
  assert.doesNotMatch(html,/Stappen per uur|1\.500 stappen|Per minuut|Tussen syncs/)
  assert.match(html,/Volgende week[^>]*disabled/)
  assert.match(render([day],today,false,true),/Tussen syncs/)
})

test('seven date buttons distinguish missing and future readings, with true hour detail available on demand', () => {
  const html = render(records)
  assert.equal((html.match(/data-value="future"/g) ?? []).length,2)
  assert.equal((html.match(/data-value="missing"/g) ?? []).length,1)
  assert.equal((html.match(/data-value="zero"/g) ?? []).length,1)
  assert.match(html,/20\.000/)
  assert.match(html,/6\.167/)
  assert.match(html,/4\/7/)
  assert.match(render([{date:today,stepIntervals:[[540,1,80,60]]}]),/Stappen per uur/)
  assert.match(render([],today),/Nog geen dagtotaal ontvangen/)
  assert.match(render(records,today,true),/Stappen per uur/)
})

test('incremental loading requests only one missing block and skips today, known zeroes and recently checked gaps', () => {
  const now = Date.parse(today+'T12:00Z')
  const days = [{date:'2026-12-30',steps:0}]
  assert.deepEqual(stepGap(days,today,today), {dates:[monday,tuesday],end:tuesday})
  const checked = {[monday]:now,[tuesday]:now}
  assert.deepEqual(stepGap(days,today,today,checked,now),{dates:['2026-12-31'],end:'2026-12-31'})
  assert.deepEqual(stepGap(days,today,today,checked,now+86400000),{dates:[monday,tuesday],end:tuesday})
  assert.equal(stepGap([],monday,monday),undefined)
  assert.equal(stepGap([],'2026-12-24',today)?.dates.length,7)
  assert.equal(stepGap(records,monday,today,{'2026-12-30':now},now),undefined)
})

test('a steps-only update leaves missing daily health data eligible for the regular sync', () => {
  const yesterday = '2026-12-31'
  const now = Date.parse(today+'T12:00Z')
  const result = gap({days:[{date:yesterday, steps:400}],acts:[]},
    {steps:{[yesterday]:now}},'',today,today,false,now)
  assert.equal(result?.date,yesterday)
  assert.ok(result?.parts.includes('night'))
})

test('late server data cannot overwrite another sync or bring unrelated measurements into a step update', () => {
  const result = newStepDays([{date:monday,steps:0}], [monday,tuesday], [
    {date:monday,steps:500}, {date:tuesday,steps:4100,rest:75}, {date:today,steps:4200}, {date:tuesday,steps:4100},
  ])
  assert.deepEqual(result,[{date:tuesday,steps:4100}])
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
