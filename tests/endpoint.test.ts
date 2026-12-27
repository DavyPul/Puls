import type {Data} from '../app/core'
import { POST } from '../app/api/garmin/route'
import test from 'node:test'
import assert from 'node:assert/strict'
const local = 'https://example.test',
  date = '2026-12-19'
const mobileVisitor = { 'oai-authenticated-user-email': 'signed-in@example.test' }
const fullVisitor = { ...mobileVisitor, 'oai-authenticated-user-id': 'site-visitor' }
const request = (origin = local, days = 28, identity: Record<string, string> = fullVisitor) =>
  new Request(local + '/api/garmin', {
    method: 'POST',
    headers: { ...identity, Origin: origin, 'Content-type': 'application/json', 'x-cadans': 'sync' },
    body: JSON.stringify({ date, days, key: 'dummy-input-test' }),
  })
test('Reject anonymous, empty, cross-origin and invalid requests before contacting Garmin', async (t) => {
  const net = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 500 }))
  for (const identity of [
    {},
    { 'oai-authenticated-user-email': ' ' },
    { 'oai-authenticated-user-full-name': 'Example' },
    { 'x-user-id': 'anonymous' },
  ] as Record<string, string>[]) {
    const response = await POST(request(local, 28, identity))
    assert.equal(response.status, 401)
    assert.match(response.headers.get('cache-control')!, /no-store/)
  }
  assert.equal((await POST(request('https://another.test', 28, mobileVisitor))).status, 403)
  assert.equal((await POST(request(local, 200))).status, 400)
  assert.equal(net.mock.callCount(), 0)
})
test('Mobile session with email and no site ID can sync, just like a complete session', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const h = new Headers(init.headers)
    assert.equal(h.get('oai-authenticated-user-email'), null)
    assert.equal(h.get('oai-authenticated-user-id'), null)
    if (init.method === 'POST') return new Response('mock-access-test')
    if (url.includes('/usersummary/daily?')) return Response.json({ calendarDate: date, totalSteps: 4096 })
    return new Response(null, { status: 204 })
  })
  for (const user of [mobileVisitor, fullVisitor, { 'oai-authenticated-user-id': 'site-visitor' }]) {
    const response = await POST(request(local, 7, user))
    assert.equal(response.status, 200)
    const result = await response.text()
    assert.equal(JSON.parse(result).data.days[0].steps, 4096)
    assert.doesNotMatch(result, /signed-in|dummy-input|mock-access/)
  }
  assert.equal(mock.mock.calls.filter((c) => c.arguments[1]?.method === 'POST').length, 3)
})
test('Garmin credential rejection stays distinct from a missing site session', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 401 }))
  const response = await POST(request(local, 28, mobileVisitor))
  assert.equal(response.status, 403)
  assert.match(await response.text(), /Garmin heeft de toegang geweigerd/)
})
test('token exchange, ranges, and data minimization with simulated service', async (t) => {
  const paths: URL[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const path = new URL(url)
    paths.push(path)
    assert.equal(path.origin, 'https://personal.connectapi.garmin.com')
    assert.equal(init.redirect, 'manual')
    const h = new Headers(init.headers)
    if (init.method === 'POST') {
      assert.equal(h.get('Authorization'), 'ApiKey dummy-input-test')
      return new Response('mock-access-test')
    }
    assert.equal(h.get('Authorization'), 'Bearer mock-access-test')
    if (path.pathname.includes('dailysummaries'))
      return Response.json({
        data: [{ calendarDate: date, bodyBattery: { latestValue: 84 }, displayName: 'excluded-profile' }],
      })
    if (path.pathname.includes('activitylist-service'))
      return Response.json([
        {
          startTimeLocal: '2026-12-16 10:15:00',
          activityType: { typeKey: 'cycling' },
          duration: 4000,
          distance: 25000,
          startLatitude: 51.0,
        },
      ])
    if (path.pathname.endsWith('/dailySleep'))
      return Response.json({dailySleepDTO: {skinTempDeviationCelsius: -.28, sleepStartTimestampLocal:'2026-12-18T23:50:00',sleepEndTimestampLocal:'2026-12-19T08:13:00'}})
    if (path.pathname.includes('dailySleep'))
      return Response.json([{ calendarDate: date, sleepTimeSeconds: 28800 }])
    return new Response(null, { status: 204 })
  })
  const response = await POST(request(local, 84))
  assert.equal(response.status, 200)
  assert.match(response.headers.get('cache-control')!, /no-store/)
  const text = await response.text()
  assert.doesNotMatch(text, /dummy-input|mock-access|excluded-profile|startLatitude/)
  const result = JSON.parse(text)
  assert.equal(result.data.acts[0].km, 25)
  assert.equal(result.data.days[0].sleep, 480)
  assert.equal(result.data.days[0].battery, 84)
  assert.equal(result.data.days[0].temp, -.28)
  assert.equal(result.data.days[0].sleepStart, 1430)
  assert.equal(result.data.days[0].sleepEnd, 493)
  assert.equal(paths.filter((x) => x.pathname.endsWith('/dailySleepSummariesByDate')).length, 3)
  assert.equal(paths.filter(x => x.pathname.endsWith('/dailySleep') && x.searchParams.get('date') === date).length, 1)
  assert.deepEqual(result.warnings, [])
})
test('upstream rate limiting does not trigger a retry', async (t) => {
  let count = 0
  t.mock.method(globalThis, 'fetch', async () => {
    count++
    return new Response('no', { status: 429 })
  })
  assert.equal((await POST(request())).status, 429)
  assert.equal(count, 1)
})
test('Do not forward credentials or expose the redirect target', async (t) => {
  const net = t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    assert.equal(init.redirect, 'manual')
    return new Response(null, { status: 307, headers: { Location: 'https://other.example.test' } })
  })
  const response = await POST(request())
  assert.equal(response.status, 502)
  const text = await response.text()
  assert.match(text, /GC-AUTH-307/)
  assert.doesNotMatch(text, /dummy-input|other.example.test/)
  assert.equal(net.mock.callCount(), 1)
})

test('Distinguish timeouts, format errors and rejected data without disclosing keys', async (t) => {
  const failures = [
    () => {
      throw new DOMException('private input', 'TimeoutError')
    },
    () => new Response('<html>unexpected content</html>'),
    () => new Response('mock-access-test'),
  ]
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    if (init.method === 'POST') return failures.shift()!()
    return new Response('do not expose', { status: 503 })
  })
  for (const [status, code] of [
    [504, 'GC-AUTH-TIMEOUT'],
    [502, 'GC-AUTH-FORMAT'],
    [502, 'GC-DATA-503'],
  ] as const) {
    const res = await POST(request())
    const body = await res.text()
    assert.equal(res.status, status)
    assert.ok(body.includes(code))
    assert.doesNotMatch(body, /private input|unexpected content|do not expose|dummy-input|mock-access/)
  }
})

test('VO₂max history asks only for the chosen window and no other health data',async t=>{
  const paths:string[]=[]
  t.mock.method(globalThis,'fetch',async(url:string,init:RequestInit)=>{
    if(init.method==='POST') return new Response('mock-access-test')
    paths.push(new URL(url).pathname)
    return Response.json([
      {calendarDate:'2025-12-19',generic:{vo2MaxValue:72}},
      {calendarDate:'2025-12-20',cycling:{vo2MaxValue:51}},
      {calendarDate:date,totalSteps:5080,generic:{vo2MaxPreciseValue:49.3},cycling:{vo2MaxValue:50}},
      {calendarDate:'2026-12-20',cycling:{vo2MaxValue:70}},
    ])
  })
  const oxygenRequest=(overrides:Record<string,unknown>={})=>new Request(local+'/api/garmin',{
    method:'POST',headers:{...fullVisitor,Origin:local,'Content-type':'application/json','x-cadans':'sync'},
    body:JSON.stringify({date,days:365,key:'dummy-input-test',metric:'vo2',...overrides}),
  })
  for(const fields of [{days:366},{days:7},{cursor:0},{file:'123'},{metric:'different'}])
    assert.equal((await POST(oxygenRequest(fields))).status,400)
  const result=await POST(oxygenRequest())
  assert.equal(result.status,200)
  assert.deepEqual(paths,['/metrics-service/metrics/maxmet/daily/2025-12-20/2026-12-19'])
  assert.deepEqual(await result.json(),{days:[
    {date:'2025-12-20',vo2:51},{date,vo2:50,vo2General:49.3},
  ]})
})

test('Daily fitness age uses one date, minimises data and does not break sync on unsupported devices',async t=>{
  let count=0
  t.mock.method(globalThis,'fetch',async(url:string,init:RequestInit)=>{
    if(init.method==='POST')return new Response('mock-access-test')
    const path=new URL(url).pathname
    if(path.endsWith('/usersummary/daily'))return Response.json({calendarDate:date,totalSteps:344})
    if(path.includes('/fitnessage/')){
      assert.equal(path,'/fitnessage-service/fitnessage/v2/'+date)
      count++
      if(count===1)return Response.json({fitnessAge:41.5,achievableFitnessAge:40,userId:'never-sent'})
      if(count===2)return new Response(null,{status:404})
      return Response.json({calendarDate:'2026-12-17',fitnessAge:38})
    }
    return new Response(null,{status:204})
  })
  for(let i=0;i<3;i++){
    const response=await POST(request())
    const body=await response.json() as {data:{days:object[]}}
    assert.equal(response.status,200)
    assert.deepEqual(body.data.days,[{date,steps:344,...(i===0?{fitnessAge:41.5,ageGoal:40}:{})}])
  }
  assert.equal(count,3)
})

test('One selected night uses only dailySleep, validates its date and excludes raw device data',async t=>{
  const paths:string[]=[]
  const start='2026-12-18T22:30:00Z',end='2026-12-19T05:30:00Z'
  const night={dailySleepDTO:{sleepStartTimestampGMT:start,sleepEndTimestampGMT:end,awakeCount:0,userProfilePK:'private'},
    sleepLevels:[{startGMT:start,endGMT:end,activityLevel:1,deviceId:'private'}]}
  const answers=[
    Response.json(night),Response.json({...night,calendarDate:'2026-12-18'}),
    new Response(null,{status:204}),new Response(null,{status:404}),new Response(null,{status:429})
  ]
  t.mock.method(globalThis,'fetch',async(url:string,init:RequestInit)=>{
    if (init.method==='POST')return new Response('mock-access-test')
    paths.push(url)
    return answers.shift()!
  })
  const oneNight=(fields:Record<string,unknown>={})=>new Request(local+'/api/garmin',{
    method:'POST',headers:{...fullVisitor,Origin:local,'Content-type':'application/json','x-cadans':'sync'},
    body:JSON.stringify({date,days:1,key:'dummy-input-test',metric:'sleep',...fields})
  })
  for(const fields of [{days:7},{cursor:0},{file:'123'}]) assert.equal((await POST(oneNight(fields))).status,400)
  const response=await POST(oneNight())
  const json=await response.text()
  assert.match(response.headers.get('cache-control')!,/no-store/)
  assert.doesNotMatch(json,/private|mock-access|dummy-input/)
  const {days:[d]}=JSON.parse(json)
  assert.deepEqual([d.date,d.awakeCount,d.sleep,d.sleepTimeline.segments[0].stage],[date,0,420,'light'])
  for(let i=0;i<3;i++) assert.deepEqual(await (await POST(oneNight())).json(),{days:[]})
  assert.equal((await POST(oneNight())).status,429)
  assert.deepEqual(paths,Array(5).fill('https://personal.connectapi.garmin.com/sleep-service/sleep/dailySleep?date='+date))
})

test('An ordinary sync also requests levels when the summary already contains both clocks and temperature',async t=>{
  let details=0
  t.mock.method(globalThis,'fetch',async(url:string,init:RequestInit)=>{
    if(init.method==='POST') return new Response('mock-access-test')
    if(url.includes('dailySleepSummariesByDate')) return Response.json([{calendarDate:date,skinTempDeviationCelsius:.2,
      sleepStartTimestampLocal:'2026-12-18T23:30:00',sleepEndTimestampLocal:'2026-12-19T06:30:00'}])
    if(url.includes('/dailySleep?')) {
      details++
      return Response.json({data:{sleepLevels:[
        {startGMT:'2026-12-18T22:30:00Z',endGMT:'2026-12-19T05:30:00Z',activityLevel:1}]}})
    }
    return new Response(null,{status:204})
  })
  const result=await (await POST(request())).json() as {data:Data}
  assert.equal(details,1)
  assert.equal(result.data.days[0].temp,.2)
  assert.equal(result.data.days[0].sleepTimeline!.segments[0].stage,'light')
})
