import test,{type TestContext} from 'node:test'
import assert from 'node:assert/strict'
import {type Activity,type Data,empty,initial} from '../app/core'
import {type Part,mergeLive,needsDetails,recentActivityStart,selectParts} from '../app/delta'
import {liveFormat,readLiveSync} from '../app/live-sync'
import {sync} from '../app/sync'
import {open} from '../health/book'

const today='2025-02-14', yesterday='2025-02-13'
const now=Date.parse('2025-02-14T16:24:00+01:00')
const origin='https://puls.test'
const activity=(id:number,date=yesterday)=>({
  activityId:id,startTimeLocal:date+' 12:34:00',activityType:{typeKey:'walking'},duration:740,distance:1200
})

function mock(t:TestContext,activities:(url:URL)=>unknown) {
  const calls:URL[]=[]
  t.mock.method(Date,'now',()=>now)
  t.mock.method(globalThis,'fetch',async(input:string,init:RequestInit)=>{
    if (init.method==='POST') return new Response('mock-access-test')
    const url=new URL(input)
    calls.push(url)
    if(url.pathname.endsWith('/search/activities')){
      const result=activities(url)
      return result instanceof Response ? result : Response.json(result)
    }
    if(url.pathname.endsWith('/usersummary/daily'))return Response.json({
      calendarDate:url.searchParams.get('calendarDate'),totalSteps:9100,bodyBatteryMostRecentValue:40
    })
    if(url.pathname.endsWith('/bodyBattery/reports/daily'))return Response.json([{
      date:today,bodyBatteryValuesArray:[[now-60000,'MEASURED',40]]
    }])
    return new Response(null,{status:204})
  })
  return calls
}
async function request(parts:Part[],date=today,preview?:(d:Data['days'][number])=>void) {
  const res=await sync(new Request(origin+'/api/garmin',{
    method:'POST',headers:{origin,'content-type':'application/json','x-cadans':'sync',
      'oai-authenticated-user-id':'test',accept:preview?liveFormat:'application/json'},
    body:JSON.stringify({key:'dummy-test-only',metric:'delta',date,days:1,parts}),
  }))
  assert.equal(res.status,200)
  return readLiveSync(res,date,preview??(()=>assert.fail('unexpected preview')))
}

test('A walk approved today appears on yesterday after an ordinary sync, even on a previously complete day',async t=>{
  let approved=false
  const calls=mock(t,()=>[activity(11),...(approved?[activity(12)]:[])])
  const existing:Activity={id:'local-id',garminId:'11',name:'Eigen titel',sport:'Wandelen',
    date:yesterday,clock:'12:34',sec:760,detailState:'done',favorite:true,note:'Eigen notitie',
    points:[{sec:0,x:4,y:50},{sec:5,x:4.01,y:50.01}]}
  const past={date:yesterday,steps:7020,battery:57,rest:58,sleep:430}
  const present={date:today,steps:20,rest:54,energy:[48],battery:48}
  let local:Data={days:[past,present],acts:[existing]}
  const parts=selectParts(present,true).filter(p=>['summary','energy','activities'].includes(p))
  assert.ok(parts.includes('activities'))
  let previews=0
  for(const expected of [1,2,2]){
    const {data,warnings}=await request(parts,today,d=>{previews++;assert.equal(d.battery,40)})
    assert.deepEqual(warnings,[])
    assert.deepEqual(data.days.map(d=>d.date),[today])
    local=mergeLive(local,data,today)
    assert.equal(local.acts.length,expected)
    assert.deepEqual(local.days[0],past)
    assert.deepEqual(local.acts.find(a=>a.garminId==='11'),existing)
    approved=true
  }
  assert.equal(previews,3)
  assert.equal(local.days[1].battery,40)
  assert.deepEqual(open(local,initial).on(yesterday).map(a=>a.garminId).sort(),['11','12'])
  const added=local.acts.find(a=>a.garminId==='12')!
  assert.equal(added.date,yesterday)
  assert.equal(added.sport,'Wandelen')
  assert.deepEqual(local.acts.filter(a=>needsDetails(a,now)).map(a=>a.garminId),['12'])
  assert.ok(!local.acts.some(a=>needsDetails({...a,detailState:'done'},now)))
  const lists=calls.filter(u=>u.pathname.endsWith('/search/activities'))
  assert.equal(lists.length,3)
  assert.ok(lists.every(u=>u.searchParams.get('startDate')==='2025-02-07' &&
    u.searchParams.get('endDate')===today && u.searchParams.get('excludeChildren')==='false'))
  assert.ok(calls.filter(u=>!lists.includes(u)).every(u=>u.href.includes(today) && !u.href.includes('2025-02-07')))
  assert.equal(calls.length,9)
})

test('Activity dates are bounded locally and a seven-day search does not import historical health records',async t=>{
  mock(t,()=>({activities:[
    activity(1,'2025-02-06'),activity(2,'2025-02-07'),activity(3,today),activity(4,'2025-02-15'),
    {activityId:5,startTimeGMT:'2025-02-06T23:15:00Z',duration:120},
    {calendarDate:today,totalSteps:999999},{calendarDate:yesterday,totalSteps:999999},
  ]}))
  const {data}=await request(['activities'])
  assert.deepEqual(data.days,[])
  assert.deepEqual(data.acts.map(a=>a.garminId),['3','2','5'])
  assert.equal(data.acts[2].date,'2025-02-07')
  assert.equal(data.acts[2].clock,'00:15')
  assert.equal(recentActivityStart('2024-01-03'),'2023-12-27')
  assert.equal(recentActivityStart('2026-03-30'),'2026-03-23')
  assert.equal(recentActivityStart('2026-10-26'),'2026-10-19')
})

test('Historical day checks remain single-day requests, and a health-only sync skips activities',async t=>{
  const paths=mock(t,()=>[activity(1,today),activity(2),activity(3,'2025-02-12')])
  const {data}=await request(['activities'],yesterday)
  assert.deepEqual(data.acts.map(a=>a.garminId),['2'])
  assert.equal(paths[0].searchParams.get('startDate'),yesterday)
  assert.equal(paths[0].searchParams.get('endDate'),yesterday)
  const health=await request(['summary'])
  assert.equal(health.data.acts.length,0)
  assert.equal(paths.length,2)
  assert.ok(paths[1].pathname.endsWith('/usersummary/daily'))
})

test('A late activity on the next page is retained once, including when a page overlaps',async t=>{
  const calls=mock(t,url=>url.searchParams.get('start')==='0'
    ? Array.from({length:100},(_,i)=>activity(100+i,today)) : [activity(199,today),activity(200)])
  const {data}=await request(['activities'])
  assert.deepEqual(calls.map(u=>u.searchParams.get('start')),['0','100'])
  assert.ok(calls.every(u=>u.searchParams.get('startDate')==='2025-02-07'))
  assert.equal(data.acts.length,101)
  assert.equal(data.acts.at(-1)?.garminId,'200')
  assert.equal(mergeLive(mergeLive(empty,data,today),data,today).acts.length,101)
})

test('A Garmin pause keeps saved activities and allows a later successful refresh',async t=>{
  let limited=true
  const paths=mock(t,()=>limited?new Response(null,{status:429}):[activity(48)])
  const result=await request(['summary','activities'])
  assert.ok(result.warnings.includes('Garmin-limiet bereikt'))
  assert.equal(paths.length,2)
  const saved:Data={days:[],acts:[{id:'g41',garminId:'41',name:'Rit',date:yesterday,clock:'09:45',sport:'Fietsen',sec:1300}]}
  const preserved=mergeLive(saved,result.data,today)
  assert.deepEqual(preserved.acts,saved.acts)
  limited=false
  const retry=await request(['summary','activities'])
  assert.equal(mergeLive(preserved,retry.data,today).acts.length,2)
})
