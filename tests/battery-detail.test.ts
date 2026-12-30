import {test,type TestContext} from 'node:test'
import assert from 'node:assert/strict'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {AppContext,type Context} from '../app/context'
import {EnergyToday} from '../app/day-detail'
import {batteryPlot,checkPlot} from '../app/battery-plot'
import {combine,shift,type Data} from '../app/core'
import {gap} from '../app/delta'
import {parseGarmin} from '../app/garmin'
import {sync} from '../app/sync'
import type {SyncResult} from '../app/live-sync'

const date='2025-01-15', today=shift(date,1)
const at=(minute:number)=>Date.parse(date+'T00:00:00+01:00')+minute*60000
const point=(minute:number)=>[at(minute),'MEASURED',58+Math.round(20*Math.sin(minute/180))]
const payload=(times:number[])=>[{date,bodyBatteryValuesArray:times.map(point)}]
const few=payload([0,300,480,905,960,1425])
const sparse=parseGarmin(few)
const full=payload(Array.from({length:288},(_,i)=>i*5))
const origin='https://puls.example.test'

function service(t:TestContext,reply:(url:URL)=>Response) {
  const calls:URL[]=[]
  t.mock.method(globalThis,'fetch',async (path:string,init:RequestInit)=>{
    if (init.method==='POST') return new Response('fixture-bearer')
    const url=new URL(path)
    calls.push(url)
    return reply(url)
  })
  return calls
}
function request(days=1){
  return sync(new Request(origin+'/api/garmin',{method:'POST',
    headers:{origin,'content-type':'application/json','x-cadans':'sync','oai-authenticated-user-id':'test-only'},
    body:JSON.stringify({date,days,key:'dummy-input-test',...(days===1?{metric:'delta',parts:['energy']}:{})})}))
}
const read=async(days=1)=>{
  const response=await request(days)
  assert.equal(response.status,200)
  return await response.json() as SyncResult
}
function chart(data:Data,result:SyncResult){
  const value={data,day:data.days[0],date,today,connected:true,demo:false,batteryReport:result.batteryReports?.[date]} as Context
  return renderToStaticMarkup(createElement(AppContext.Provider,{value},createElement(EnergyToday)))
}

test('A provider with a six-point default returns its detailed report when the selected day requests chunks',async t=>{
  const calls=service(t,url=>Response.json(url.searchParams.get('chunks')==='288'?full:few))
  assert.equal(sparse.days[0].batteryReadings?.length,6)
  const result=await read()
  assert.equal(calls.length,1)
  assert.equal(calls[0].pathname,'/wellness-service/wellness/bodyBattery/reports/daily')
  assert.deepEqual(Object.fromEntries(calls[0].searchParams),{startDate:date,endDate:date,chunks:'288'})
  const saved=combine(sparse,result.data)
  const plot=batteryPlot(saved.days[0],true)
  assert.equal(plot.list.length,288)
  assert.equal(plot.timeAxis?.breaks.size,0)
  assert.deepEqual(plot.ticks.slice(132,135),['11:00','11:05','11:10'])
  assert.deepEqual(combine(saved,result.data),saved)
  const html=chart(saved,result)
  assert.match(html,/Tijdlijn vernieuwen/)
  assert.match(html,/288 tijdvakken/)
  assert.match(html,/288 ontvangen · 288 unieke meetpunten/)
  assert.doesNotMatch(JSON.stringify(saved),/batteryReports|fixture-bearer|dummy-input/)
})

test('Six actual rows remain six, even when Garmin ignores the requested resolution',async t=>{
  const calls=service(t,()=>Response.json(few))
  const result=await read()
  assert.equal(calls.length,1)
  const plot=batteryPlot(result.data.days[0])
  assert.equal(plot.list.length,6)
  assert.equal(plot.timeAxis?.breaks.size,5)
  assert.match(chart(result.data,result),/6 ontvangen · 6 unieke meetpunten/)
})

test('Report counts distinguish raw rows from accepted unique times and earlier stored values',async t=>{
  service(t,()=>Response.json([
    {date,bodyBatteryValuesArray:[point(1),point(1),[at(2),'MISSING',54],point(-5),[at(6),'MEASURED',null]]},
    {date,bodyBatteryValuesArray:[point(4)]},
    {date:today,bodyBatteryValuesArray:[point(1445)]}
  ]))
  const result=await read(),merged=combine(sparse,result.data)
  assert.deepEqual(Object.keys(result.batteryReports!),[date])
  assert.equal(result.batteryReports?.[date].received,6)
  assert.equal(result.batteryReports?.[date].usable,2)
  assert.equal(merged.days[0].batteryReadings?.length,8)
  const html=chart(merged,result)
  assert.match(html,/6 ontvangen · 2 unieke meetpunten/)
  assert.match(html,/8 metingen/)
})

test('A rejected option steps down and the next date range reuses the accepted setting',async t=>{
  const calls=service(t,url=>{
    if (!url.pathname.endsWith('/bodyBattery/reports/daily')) return new Response(null,{status:204})
    if (url.searchParams.get('chunks')==='288')return new Response(null,{status:400})
    const d=url.searchParams.get('startDate')
    return Response.json([{date:d,bodyBatteryValuesArray:[[Date.parse(d+'T09:00:00Z'),68]]}])
  })
  const result=await read(7)
  const batteryCalls=calls.filter(u=>u.pathname.endsWith('/bodyBattery/reports/daily'))
  assert.deepEqual(batteryCalls.map(u=>u.searchParams.get('chunks')),['288','96','96'])
  assert.equal(calls.filter(u=>u.searchParams.has('chunks')).length,3)
  assert.equal(result.batteryReports?.[date].chunks,96)
  assert.equal(result.batteryReports?.[shift(date,-6)].usable,1)
  assert.equal(result.batteryReports?.[shift(date,-2)].received,0)
  assert.deepEqual(result.warnings,[])
})

test('A provider rejecting all detailed reports can still return a standard report',async t=>{
  const calls=service(t,url=>url.searchParams.has('chunks') ? new Response(null,{status:422}) : Response.json(few))
  const result=await read()
  assert.deepEqual(calls.map(u=>u.searchParams.get('chunks')),['288','96','24',null])
  assert.equal(result.batteryReports?.[date].chunks,0)
  assert.match(chart(result.data,result),/standaardrapport/)
})

test('No fallback on a rate limit, rejected login, server problem, or explicit retry delay',async t=>{
  let status=429
  const calls=service(t,()=>new Response(null,{status,headers:status===400?{'retry-after':'90'}:{}}))
  for (status of [429,401,403,503,400]){
    calls.length=0
    assert.ok(!(await request()).ok)
    assert.equal(calls.length,1)
  }
})

test('An empty response reports zero without deleting the six stored measurements',async t=>{
  const calls=service(t,()=>new Response(null,{status:204}))
  const result=await read()
  assert.equal(calls.length,1)
  const merged=combine(sparse,result.data)
  assert.deepEqual(merged,sparse)
  assert.match(chart(merged,result),/0 ontvangen · 0 unieke meetpunten/)
})

test('Opening an already checked older day schedules one detailed energy refresh only',()=>{
  const now=at(2000),ledger={checked:{[date]:now-30000}}
  const job=gap(sparse,ledger,'',today,date,false,now,true)
  assert.deepEqual(job,{date,parts:['energy'],kind:'battery'})
  assert.notEqual(gap(sparse,ledger,'',today,date,false,now,false)?.date,date)
  assert.notEqual(gap(sparse,ledger,'',today,today,false,now,true)?.kind,'battery')
  const complete={...ledger,battery:{[date]:{chunks:288,received:6,usable:6,checked:now}}}
  assert.notEqual(gap(sparse,complete,'',today,date,false,now,true)?.date,date)
  assert.notEqual(gap(sparse,{...ledger,battery:{[date]:null}},'',today,date,false,now,true)?.date,date)
  assert.notEqual(gap(parseGarmin(full),ledger,'',today,date,false,now,true)?.date,date)
})

test('The server check curve identifies retrieval time, leaves gaps and never inflates Garmin sample counts',()=>{
  const checks=Array.from({length:8},(_,i)=>({at:at(300+10*i+(i>=5?60:0)),battery:64-i,stress:0}))
  const d={...sparse.days[0],garminChecks:checks}
  assert.equal(batteryPlot(d).readings?.length,6)
  assert.equal(checkPlot(d,'battery')?.list.length,8)
  assert.equal(checkPlot(d,'stress')?.list[3],0)
  assert.deepEqual([...checkPlot(d,'battery')!.timeAxis!.breaks],[5])
  const html=chart({days:[d],acts:[]},{data:sparse,warnings:[]})
  assert.match(html,/Opgehaald door Puls/)
  assert.match(html,/8 × Garmin Connect/)
  assert.match(html,/ophaalmoment/)
})
