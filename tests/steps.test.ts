import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Encoder } from '@garmin/fitsdk'
import { zipSync } from 'fflate'
import { POST } from '../app/api/garmin/route'
import { plan, type Snapshot } from '../app/cloud-model'
import { AppContext, type Context } from '../app/context'
import { combine, initial, type Data, type Day } from '../app/core'
import { fitSteps } from '../app/fit-steps'
import { parseGarmin } from '../app/garmin'
import { parseFile } from '../app/import'
import { backupSchema } from '../app/records'
import { exposed } from '../app/sharing'
import { StepChart } from '../app/step-chart'
import {
  checkHours, detailSlots, exampleSteps, intervalHours, mergeChecks, mergeIntervals, observeSteps,
  stepSummary, timedSteps, workoutHours, type StepInterval,
} from '../app/steps'

const date = '2026-03-26'
const at = (m: number) => Date.parse(date + 'T00:00:00+01:00') + m * 60_000
const data = (d: Day): Data => ({ days: [d], acts: [] })
const read = (m: number, steps: number) => observeSteps(data({ date, steps }), new Date(at(m)))
const graph = (day: Day, demo = false) => {
  const props = { day, demo, date, data: data(day), today: date, connected: true } as Context
  return renderToStaticMarkup(createElement(AppContext.Provider, { value: props },
    createElement(StepChart, { detailed: true })))
}
const minute = (m: number, n: number): StepInterval => [m, 1, n, 60]

test('24 local bins, true zero, unknown, minute 59 and midnight stay distinct', () => {
  const rows = intervalHours([minute(59, 12), minute(60, 0), minute(1439, 14), minute(1380, 3)])
  assert.equal(rows.length, 24)
  assert.deepEqual(rows.slice(0,3).map(r => r.count), [12, 0, undefined])
  assert.deepEqual(stepSummary(rows), {total:29, peak:23, available:3})
  const slots = detailSlots(rows[23])!
  assert.equal(slots.values.length, 60)
  assert.equal(slots.values[59], 14)
  assert.equal(slots.values[1], undefined)
  assert.equal(detailSlots(rows[1])!.values[0], 0)
  assert.equal(stepSummary(intervalHours([minute(0, 0)])).peak, -1)
})

test('only observed quarters appear, never four artificial minutes or an invented hourly split', () => {
  const raw = [{startGMT:'2026-03-26T08:15:00.0',endGMT:'2026-03-26T08:30:00.0',steps:121},
    {startGMT:at(570),endGMT:at(585),steps:0},
    {startGMT:at(595),endGMT:at(605),steps:25}]
  const d = parseGarmin(raw).days[0]
  assert.equal(d.date, date)
  assert.equal(d.steps, undefined)
  const rows = intervalHours(d.stepIntervals!)
  assert.equal(rows[9].count, 121)
  assert.equal(rows[9].minutes, 30)
  assert.deepEqual(detailSlots(rows[9]), {size:15,values:[undefined,121,0,undefined]})
  assert.equal(rows[10].count, undefined)
  assert.match(graph(d), /Per 15 min/)
  assert.doesNotMatch(graph(d), /Per minuut/)
})

test('epoch timestamps use the supplied offset and split calendar days at local midnight', () => {
  const start = Date.parse('2026-03-26T18:29:00Z') / 1000
  const days = parseGarmin({epochs:[0,1].map(i => ({startTimeInSeconds:start + 60*i,
    startTimeOffsetInSeconds:19800,durationInSeconds:60,steps:5+i}))}).days
  assert.deepEqual(days, [{date,stepIntervals:[[1439,1,5,330]]},
    {date:'2026-03-27',stepIntervals:[[0,1,6,330]]}])
})

test('Belgian clock changes skip the missing hour and combine both observed autumn hours once', () => {
  const sample = (s:string) => {
    const start = Date.parse(s)
    return timedSteps(start, start + 60000, 23)!.interval
  }
  const first = sample('2026-10-25T00:10:00Z'), second = sample('2026-10-25T01:10:00Z')
  const fall = intervalHours(mergeIntervals([first], [second, first]))[2]
  assert.equal(fall.count,46)
  assert.equal(fall.repeated,true)
  assert.equal(detailSlots(fall)?.values[10],46)
  const spring = intervalHours([sample('2026-03-29T00:59:00Z'),sample('2026-03-29T01:00:00Z')])
  assert.deepEqual(spring.slice(1,4).map(r => r.count), [23,undefined,23])
})

test('repeated syncs, corrections and overlapping precision never double-count the same steps', () => {
  const quarter: StepInterval = [600,15,270,60]
  const fine = Array.from({length:15}, (_,i) => minute(600+i,17))
  const partial = combine(data({date,steps:1701,stepIntervals:[quarter]}),
    data({date,stepIntervals:fine.slice(1)}))
  assert.equal(intervalHours(partial.days[0].stepIntervals!)[10].count,270)
  const full = combine(partial, data({date,stepIntervals:[...fine,minute(601,8),quarter]}))
  const repeated = combine(full,full)
  assert.deepEqual(repeated,full)
  const hour = intervalHours(repeated.days[0].stepIntervals!)[10]
  assert.equal(hour.count,246)
  assert.equal(hour.minutes,15)
  assert.equal(detailSlots(hour)?.size,1)
  assert.equal(combine(full, data({date,steps:1800})).days[0].stepIntervals?.length,16)
  assert.equal(full.days[0].steps,1701)
})

test('a calendar day total alone cannot produce a time distribution', () => {
  const d = parseGarmin([{calendarDate:date,steps:{totalSteps:8432}}]).days[0]
  assert.deepEqual(d,{date,steps:8432})
  assert.doesNotMatch(graph(d), /data-reading|Per minuut|Piekuur/)
  assert.match(graph(d), /Alleen een dagtotaal/)
  assert.equal(observeSteps(data(d),new Date(at(1440))).days[0].stepChecks,undefined)
  assert.equal(observeSteps(data({date,rest:60}),new Date(at(1))).days[0].stepChecks,undefined)
})

test('sync fallback uses differences within an hour only and excludes a counter correction', () => {
  const actual = [read(602,5400),read(612,5520),read(653,5580),read(662,5700),
    read(672,5680),read(678,5710),read(834,6200),read(839,6200)].reduce(combine)
  const samples = actual.days[0].stepChecks!
  const rows = checkHours(samples, date)
  assert.equal(rows[10].count,180)
  assert.equal(rows[11].count,undefined)
  assert.equal(rows[12].count,undefined)
  assert.equal(rows[13].count,0)
  assert.equal(stepSummary(rows).total,180)
  assert.equal(checkHours(samples,'2026-03-27')[10].count,undefined)
  const html = graph(actual.days[0])
  assert.match(html,/10:02 – 10:53/)
  assert.match(html,/Toename tussen syncs/)
  assert.doesNotMatch(html,/Per minuut/)
  assert.equal(mergeChecks([[at(602)+500,5410,60]], samples)[0][1],5410)
})

test('invalid, unbounded and cross-hour data are rejected by parser and backup schema', () => {
  const invalid = [[-1,1,5,0],[59,2,7,0],[1440,1,1,0],[40,0,4,0],[1,1,-1,0],
    [1,1,3.8,0],[1,1,3,2000],[1,1,4,0,6]]
  for (const bad of invalid) assert.equal(backupSchema.safeParse({days:[{date,stepIntervals:[bad]}],acts:[]}).success,false)
  assert.equal(backupSchema.safeParse({days:[{date,stepChecks:[[at(0),-1,60]]}],acts:[]}).success,false)
  assert.equal(timedSteps(at(0)+1,at(1),5),undefined)
  assert.equal(timedSteps(at(0),at(61),15),undefined)
  assert.equal(backupSchema.safeParse(data({date,stepIntervals:Array(3001).fill(minute(0,1))})).success,false)
  const malformed = [-1,2.4,null,'',true].map(steps => ({startGMT:at(0),endGMT:at(1),steps}))
  assert.deepEqual(parseGarmin(malformed),{days:[],acts:[]})
})

test('a Garmin monitoring FIT inside a ZIP uses walking/running counters, not cycling cadence', async () => {
  const e = new Encoder()
  const send = (msg:object) => e.writeMesg(msg as Parameters<Encoder['writeMesg']>[0])
  send({mesgNum:0,type:32,manufacturer:'garmin',timeCreated:new Date(at(550))})
  for (const [i,n] of [15,25,25,55].entries()) {
    send({mesgNum:55,timestamp:new Date(at(550+i)),activityType:'walking',cycles:n})
    send({mesgNum:55,timestamp:new Date(at(550+i)),activityType:'running',cycles:5+i})
    send({mesgNum:55,timestamp:new Date(at(550+i)),activityType:'cycling',cycles:100*i})
  }
  const zip = zipSync({'wellness/steps.fit':e.close()})
  const parsed = await parseFile(new File([zip as BlobPart],'monitoring.zip'))
  assert.deepEqual(parsed, data({date, stepIntervals:[minute(550,22),minute(551,2),minute(552,62)]}))
  assert.deepEqual(await parseFile(new File([JSON.stringify({cadans:1,data:parsed})],'backup.json')),parsed)
})

test('FIT compressed seconds can wrap and counter resets do not turn into steps', () => {
  const epoch = Date.UTC(1989,11,31)
  const seconds = (at(0) - epoch) / 1000
  const base = Math.ceil(seconds / 65536) * 65536
  const start = base - (base % 60) - 60
  const rows = fitSteps([200,255,1,10].map((steps,i) => ({
    activityType:'walking',steps,timestamp16:(start + i*60) % 65536,
  })), [{timestamp:new Date(epoch + start*1000)}])
  const counts = rows.flatMap(d => d.stepIntervals!).map(row => row[2])
  assert.deepEqual(counts,[55,9])
  assert.deepEqual(fitSteps([{timestamp16:55,activityType:'walking',steps:7}]),[])
})

test('only complete, timed walks and runs inside an hour qualify for the activity fallback', () => {
  const act = {startTimeLocal:date+' 12:45:00',elapsedDuration:900,duration:600,
    activityType:{typeKey:'walking'},steps:1120}
  const parsed = parseGarmin([act, {...act,startTimeLocal:date+' 13:45:01'},
    {...act,startTimeLocal:date+' 14:45:00',activityType:{typeKey:'cycling'}},
    {...act,startTimeLocal:date+' 15:45:00',elapsedDuration:undefined}])
  assert.deepEqual(stepSummary(workoutHours(parsed.acts,date)),{total:1120,peak:12,available:1})
  assert.ok(!JSON.stringify(exposed(parsed.acts.at(-1)!,31)).includes('stepsInHour'))
})

test('cloud reconciliation preserves distinct time buckets and the most recent observed counter', () => {
  const snap = (day:Day):Snapshot => ({real:data(day),last:'',favoriteKeys:[],pref:initial})
  const local = {...read(482,100).days[0],stepIntervals:[minute(481,7)]}
  const remote = {...read(490,120).days[0],stepIntervals:[minute(489,5)]}
  const result = plan(undefined,snap(local),[{key:'d:'+date,value:remote}])
  assert.deepEqual(result.conflicts,[])
  const day = result.merged.real.days[0]
  assert.equal(day.steps,120)
  assert.equal(day.stepChecks?.length,2)
  assert.equal(day.stepIntervals?.length,2)
  assert.deepEqual(backupSchema.shape.days.element.strict().parse(day), day)
})

test('delta sync preserves an explicit interval payload with no additional request or identity fields', async t => {
  const origin = 'https://example.test'
  const net = t.mock.method(globalThis,'fetch',async (url:string, init:RequestInit) => {
    if (init.method === 'POST') return new Response('mock-access-test')
    assert.ok(url.includes('/usersummary/daily?calendarDate='))
    return Response.json({calendarDate:date,totalSteps:901,bodyBatteryMostRecentValue:45,
      stepIntervals:[{startGMT:at(543),endGMT:at(544),steps:21,profile:'excluded'}]})
  })
  const response = await POST(new Request(origin+'/api/garmin', {method:'POST',
    headers:{origin,'content-type':'application/json','x-cadans':'sync','oai-authenticated-user-id':'test-user'},
    body:JSON.stringify({date,days:1,metric:'delta',parts:['summary'],key:'dummy-input-test'})}))
  assert.equal(response.status,200)
  const body = await response.json() as {data:Data}
  assert.equal(net.mock.callCount(),2)
  assert.equal(body.data.days[0].steps,901)
  assert.deepEqual(body.data.days[0].stepIntervals,[minute(543,21)])
  assert.doesNotMatch(JSON.stringify(body),/excluded|test-user|dummy-input/)
})

test('hour and minute bars are accessible and the demo reconciles with the total without saving it', () => {
  const day = {date, steps:8432}
  const example = exampleSteps(day.steps,date)
  assert.equal(stepSummary(intervalHours(example)).total,day.steps)
  const html = graph(day,true)
  assert.equal((html.match(/data-reading=/g) ?? []).length,24+60)
  assert.match(html,/23:00 – 24:00/)
  assert.match(html,/aria-label="Per minuut"/)
  assert.match(html,/aria-label="Stappen per uur"/)
  assert.deepEqual(day,{date,steps:8432})
  const real = graph({date,stepIntervals:[minute(540,0),minute(541,60)]})
  assert.match(real,/09:00 · 0 stappen/)
  assert.match(real,/09:02 · Geen meting/)
  assert.match(real,/2\/60 min gemeten/)
})

test('cloud updates cannot undo a corrected interval when another device added a newer minute', () => {
  const snapshot = (intervals: StepInterval[]): Snapshot => ({
    real: data({date,stepIntervals:intervals}), last:'', favoriteKeys:[], pref:initial,
  })
  const a = minute(600,82), corrected = minute(600,77), b = minute(601,8), c = minute(602,4)
  const base = snapshot([a]), updates = [{key:'d:'+date, value:{date,stepIntervals:[corrected,b]}}]
  assert.deepEqual(plan(base,base,updates).merged.real.days[0].stepIntervals, [corrected,b])
  assert.deepEqual(plan(base,snapshot([a,c]),updates).merged.real.days[0].stepIntervals,[corrected,b,c])
})

test('chart JSON with calendar dates, activity entries and daily summaries keeps totals separate', async () => {
  const input = [{calendarDate:date,steps:1821},
    {calendarDate:date,startTimeInSeconds:at(441)/1000,durationInSeconds:60,steps:21},
    {calendarDate:date,startGMT:at(442),endGMT:at(443),stepCount:11}]
  const parsed = await parseFile(new File([JSON.stringify(input)],'intervals.json'))
  assert.deepEqual(parsed,data({date,steps:1821,stepIntervals:[minute(441,21),minute(442,11)]}))
})
