import test from 'node:test'
import assert from 'node:assert/strict'
import {combine,type Activity,type Day,keys} from '../app/core'
import {dayRead,parseGarmin} from '../app/garmin'
import {categories} from '../app/metrics'
import {backupSchema} from '../app/records'
import {sync} from '../app/sync'
import {batteryView} from '../app/overview'
import {gap,selectParts,needsDetails,nextDetail} from '../app/delta'
import {route,streetGeometry,nearestFix} from '../app/route-data'
import {exposed} from '../app/sharing'

const date='2026-12-19'
const t=Date.parse(date+'T09:32:00Z')
const ride:Activity={id:'g4',garminId:'4',name:'Secret',date,clock:'10:33',sport:'Fietsen',sec:30}
const row={date,startTimestampGMT:t-120000,bodyBatteryValuesArray:[
  [t,'MEASURED',45],[t-120000,'MEASURED',52],[t+120000,'MISSING',95],[t+180000,'MEASURED',null]
]}
test('45 is the most recent Body Battery, even when the summary is 52 and the array is unordered',()=>{
  const values=dayRead(row)!
  assert.equal(values.batteryAt,t)
  assert.equal(values.energy?.[0],49)
  for(const rows of [[row,{date,bodyBatteryMostRecentValue:52}],[{date,bodyBattery:{latestValue:52}},row]]){
    const d=parseGarmin(rows).days[0]
    assert.equal(batteryView(d).value,45)
    const merged=combine({days:[d],acts:[]},{days:[{date,battery:52,batteryAt:t-1,steps:7021}],acts:[]})
    assert.equal(merged.days[0].battery,45)
    assert.equal(merged.days[0].steps,7021)
    assert.equal(backupSchema.parse(merged).days[0].batteryAt,t)
    const later=dayRead({date,bodyBatteryValuesArray:[[(t+120000)/1000,53]]})!
    assert.equal(combine(merged,{days:[later],acts:[]}).days[0].battery,53)
  }
})
test('Body Battery remains available without collecting Cirqa device charge',()=>{
  const day=dayRead({date,bodyBatteryMostRecentValue:55,deviceMetaData:{deviceName:'CIRQA',timestamp:t,batteryPercentage:17}})
  assert.equal(day?.battery,55)
  assert.equal(day?.cirqa,undefined)
  const legacy={date,cirqa:{percent:17,at:t,source:'Garmin'}}
  assert.deepEqual(backupSchema.parse({days:[legacy],acts:[]}).days[0],legacy)
})
test('Only one day is queried on delta. An isolated missing metric asks for no other values',async ctx=>{
  const paths:string[]=[]
  ctx.mock.method(globalThis,'fetch',async(url:string,init:RequestInit)=>{
    if(init.method==='POST')return new Response('mock-access-test')
    paths.push(url)
    if(url.includes('dailySleep?date='))return new Response(null,{status:404})
    if(url.includes('bodyBattery'))return Response.json([row])
    if(url.includes('usersummary/daily'))return Response.json({calendarDate:date,totalSteps:3501,bodyBatteryMostRecentValue:52})
    if(url.includes('activities'))return Response.json([{startTimeLocal:date+' 11:10:00',activityId:405,duration:709}])
    return new Response(null,{status:204})
  })
  const post=(parts:string[])=>sync(new Request('https://puls.test/api/garmin',{method:'POST',
    headers:{origin:'https://puls.test','x-cadans':'sync','content-type':'application/json','oai-authenticated-user-id':'visitor'},
    body:JSON.stringify({date,days:1,metric:'delta',parts,key:'my-dummy-test-key'})}))
  assert.equal((await post(['unknown'])).status,400)
  const result=await post(['energy','summary','activities'])
  const data=await result.json() as {data:{days:Day[];acts:Activity[]}}
  assert.equal(data.data.days[0].battery,45)
  assert.equal(data.data.acts[0].garminId,'405')
  assert.equal(paths.length,3)
  assert.ok(paths.every(path=>path.includes(date)&&!path.includes('download-service')))
  for(const path of paths){
    const url=new URL(path)
    assert.equal(url.searchParams.get('chunks'),url.pathname.endsWith('/bodyBattery/reports/daily')?'288':null)
  }
  paths.length=0
  const night=await post(['night'])
  assert.equal(night.status,200)
  assert.deepEqual(await night.json(),{data:{days:[],acts:[]},warnings:[]})
  assert.equal(paths.length,1)
  assert.ok(paths[0].endsWith('dailySleep?date='+date))
})
test('Foreground work revisits the partial day and skips saved tracks, known indoor sessions and backoff',()=>{
  const a={...ride,id:'g1',garminId:'1'},b={...ride,id:'g2',garminId:'2'}
  assert.equal(needsDetails({...ride,points:[{x:5,y:51,sec:1},{x:5.1,y:51,sec:2}]},t),false)
  assert.equal(needsDetails({...ride,detailState:'no-gps'},t),false)
  assert.equal(needsDetails({...ride,retryAt:t+100},t),false)
  assert.equal(nextDetail([a,b],'g2',t)?.id,'g2')
  const yesterday='2026-12-18'
  const job=gap({days:[{date:yesterday,steps:4502}],acts:[]},{},yesterday+'T06:31:00Z',date,date,false,t)!
  assert.deepEqual([job.kind,job.date],['close',yesterday])
  assert.equal(selectParts({date,steps:5000,rest:62},false).includes('summary'),false)
  assert.equal(selectParts({date,steps:5000,rest:62},true).includes('summary'),true)
})
test('GPS skips outages, honours FIT heart rate limits and selects the nearest point on the track',()=>{
  const model=route([{sec:0,x:5,y:51,hr:98},{sec:8,x:5.02,y:51,hr:102},
    {sec:10,x:5.04,y:51,gap:true,hr:155},{sec:15,x:5.05,y:51,hr:180},{sec:20,x:5.06,y:51}],[110,120,130,150])!
  assert.deepEqual(model.runs.map(r=>r.z),[0,4,5])
  const {locations,paths}=streetGeometry(model)
  assert.deepEqual(paths[0],[[[51,5],[51,5.02]]])
  assert.deepEqual(paths[4],[[[51,5.04],[51,5.05]]])
  assert.equal(nearestFix(locations,51,5.041),2)
  assert.equal(route([{x:0,y:0,sec:0},{x:0,y:0,sec:4}]),undefined)
  assert.equal(route([{x:1,y:98,sec:0},{x:2,y:51,sec:5}]),undefined)
})
test('The measurement categories cover each supported key, including body and nightly values',()=>{
  assert.deepEqual(categories.flatMap(row=>row[1]).sort(),[...keys].sort())
  const day=dayRead({date,weight:80100,muscleMass:42000,bodyFat:19.2,bmi:24.6,averageSpO2:97,
    valueInML:1200,hrvReadings:[{readingTimeGMT:t,hrvValue:54}],moderateIntensityMinutes:5,vigorousIntensityMinutes:4})!
  assert.equal(day.weightKg,80.1)
  assert.deepEqual([day.muscleKg,day.water,day.dayOx,day.active],[42,1200,97,13])
  assert.deepEqual(day.hrvReadings,[{at:t,value:54}])
  assert.deepEqual(backupSchema.parse({days:[day],acts:[]}).days[0],day)
})
test('Selected track fields never include private notes or sensor identifiers',()=>{
  const value={...ride,note:'secret',power:120,hr:130,points:[{x:5,y:50,sec:35,hr:134}]}
  assert.deepEqual(exposed(value,4),{sport:'Fietsen',points:[{x:5,y:50}]})
  assert.deepEqual(exposed(value,8),{sport:'Fietsen',hr:130})
  assert.deepEqual(exposed(value,1),{sport:'Fietsen',sec:30})
})
test('A phone recording cannot replace a shared Garmin route started in the same minute',()=>{
  const phone={...ride,recorded:true,garminId:undefined,id:'puls-local'}
  for(const [a,b] of [[phone,ride],[ride,phone]]){
    const both=combine({days:[],acts:[a]},{days:[],acts:[b]})
    assert.equal(both.acts.length,2)
    assert.equal(combine(both,{days:[],acts:[b]}).acts.length,2)
  }
})
test('Long gaps between GPS fixes are left blank and an off-wrist value is ignored',()=>{
  const m=route([0,5,700,705].map((sec,i)=>({sec,x:5+i/1000,y:51,hr:120})))
  assert.deepEqual(m?.runs.map(r=>r.pts.map(p=>p.sec)),[[0,5],[700,705]])
  assert.equal(dayRead({date,bodyBatteryValuesArray:[[t,'MEASURED',45],[t+1000,'OFF_BODY',52]]})?.battery,45)
})
