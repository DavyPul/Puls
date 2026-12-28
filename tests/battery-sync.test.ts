import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { AppContext, type Context } from '../app/context'
import { combine, initial, type Day, type Data } from '../app/core'
import { batteryPoint, fromSummary } from '../app/body-battery'
import { plan, rebase, type Snapshot } from '../app/cloud-model'
import { liveBatterySummary, parseGarmin } from '../app/garmin'
import { backupSchema } from '../app/records'
import { Battery, energyPoints } from '../app/energy-orb'
import { EnergyToday } from '../app/day-detail'
import { SyncStatus } from '../app/sync-status'
import { sync } from '../app/sync'

const date = '2025-02-14'
const at = (clock:string) => Date.parse(date+'T'+clock+':00+01:00')
const now = at('16:24')
const cached:Day = { date, battery:38, batteryAt:at('13:36'), steps:100, energy:[51,38] }
const overview:Day = { date, battery:40, batterySummary:{value:40,receivedAt:now} }
const measured = (clock:string,value:number):Day => ({ date, battery:value, batteryAt:at(clock), energy:[48,value] })
const asData = (day:Day):Data => ({ days:[day], acts:[] })
const merge = (a:Day,b:Day) => combine(asData(a),asData(b)).days[0]
const snapshot = (d:Day):Snapshot => ({real:asData(d),pref:initial,favoriteKeys:[],last:''})
function html(day:Day, element:ReactElement) {
  const value = {day, date, today:date, connected:true, data:asData(day), last:new Date(now).toISOString()} as Context
  return renderToStaticMarkup(createElement(AppContext.Provider,{value},element))
}
const readings = (time='13:36') => [{date,bodyBatteryValuesArray:[
  [at(time),'MEASURED',38], [at(time)-60_000,'MEASURED',47],
  [at('16:23'),'MISSING',96], [at('18:30'),'MEASURED',89],
]}]
const summary = {calendarDate:date, totalSteps:1234, bodyBatteryMostRecentValue:40}
function mock(t:TestContext, daily:unknown, curve:unknown, alternate?:unknown) {
  const urls:string[]=[]
  t.mock.method(Date,'now',()=>now)
  t.mock.method(globalThis,'fetch',async(url:string,init:RequestInit)=>{
    if (init.method==='POST') return new Response('mock-access-test')
    urls.push(url)
    const data = url.includes('/usersummary/daily?') ? daily : url.includes('/bodyBattery/') ? curve :
      url.includes('/v2/dailysummaries?') ? alternate : undefined
    return data==null ? new Response(null,{status:204}) : Response.json(data)
  })
  return urls
}
async function request(parts=['summary','energy'],full=false) {
  const origin='https://puls.test'
  const response=await sync(new Request(origin+'/api/garmin',{method:'POST',
    headers:{origin,'x-cadans':'sync','content-type':'application/json','oai-authenticated-user-id':'visitor'},
    body:JSON.stringify({date,key:'my-dummy-test-key',...(full?{days:3}:{days:1,metric:'delta',parts})})}))
  assert.equal(response.status,200)
  const {data}=await response.json() as {data:Data}
  return data.days.find(d=>d.date===date)!
}

test('16:24 sync displays daily 40 and preserves the 13:36 measurement of 38 and the actual curve',async t=>{
  const paths=mock(t,summary,readings())
  const day=merge(cached, await request())
  assert.equal(day.battery,40)
  assert.equal(day.batteryAt,undefined)
  assert.equal(day.batterySummary?.receivedAt,now)
  assert.deepEqual(batteryPoint(day),{at:at('13:36'),value:38})
  assert.equal(day.steps,1234)
  assert.equal(paths.length,2)
  assert.ok(paths.every(url=>url.includes(date)))
  assert.equal(day.energy?.findLastIndex(v=>v!=null),81)
  const {readings:points,moments}=energyPoints(day,[])
  assert.deepEqual(points.at(-1),{t:810,v:38})
  assert.equal(moments.at(-1)?.when,undefined)
  const dial=html(day,createElement(Battery))
  assert.match(dial,/Body Battery 40 van 100/)
  assert.match(dial,/Dagoverzicht/)
  assert.doesNotMatch(dial,/Meting (13:36|16:24)/)
  for(const component of [SyncStatus,EnergyToday]){
    const text=html(day,createElement(component)).replace(/<[^>]*>/g,'')
    assert.match(text,/Dagoverzicht 40 · opgehaald om 16:24/)
    assert.match(text,/Tijdlijn 38 · gemeten om 13:36/)
    assert.doesNotMatch(text,/Cirqa/i)
  }
})

test('Recent, exactly one hour old and later backfilled samples displace an untimed summary',async t=>{
  mock(t,{...summary,bodyBatteryMostRecentValue:52},readings('16:22'))
  const fresh=await request()
  assert.equal(fresh.battery,38)
  assert.equal(fresh.batteryAt,at('16:22'))
  assert.match(html(fresh,createElement(Battery)),/Meting 16:22/)
  const old=merge(cached,overview)
  for(const time of ['15:24','16:22','16:25']){
    for(const d of [merge(old,measured(time,43)),merge(measured(time,43),old)]){
      assert.equal(d.battery,43)
      assert.equal(d.batteryAt,at(time))
      assert.equal(d.batterySample,undefined)
      assert.deepEqual(d.energy,[48,43])
    }
  }
  assert.ok(fromSummary(merge(measured('15:23',41),overview)))
})

test('A missing timeline does not freeze a previously saved reading or overwrite a fresher one',async t=>{
  mock(t,{calendarDate:date,totalSteps:950,bodyBattery:{latestValue:40}},null)
  const incoming=await request()
  assert.equal(incoming.batteryAt,undefined)
  assert.equal(batteryPoint(incoming),undefined)
  assert.equal(merge(cached,incoming).battery,40)
  assert.deepEqual(merge(cached,incoming).energy,cached.energy)
  assert.equal(merge(measured('16:20',49),incoming).battery,49)
  assert.equal(merge(merge(cached,incoming),{date,steps:1024}).battery,40)
})

test('Only a missing current summary and stale timeline need the one-day alternative',async t=>{
  const paths=mock(t,{calendarDate:date,totalSteps:642,bodyBatteryEndOfDayValue:32},readings(),{dailySummaries:[summary]})
  assert.equal((await request()).battery,40)
  assert.equal(paths.length,3)
  assert.ok(paths[2].endsWith('/v2/dailysummaries?startDate='+date+'&endDate='+date))
  paths.length=0
  assert.equal((await request(['energy'])).battery,38)
  assert.equal(paths.length,1)
  assert.match(paths[0],/bodyBattery/)
})

test('A full update preserves the primary overview instead of replacing it with a secondary summary',async t=>{
  mock(t,summary,readings(),[{...summary,bodyBatteryMostRecentValue:52}])
  const day=await request([],true)
  assert.equal(day.battery,40)
  assert.equal(batteryPoint(day)?.value,38)
})

test('Files, old days, invalid or end-of-day values cannot claim a live retrieval time',t=>{
  t.mock.method(Date,'now',()=>now)
  const yesterday='2025-02-13'
  assert.equal(liveBatterySummary({...summary,calendarDate:yesterday},yesterday,now),undefined)
  assert.equal(liveBatterySummary({...summary,calendarDate:yesterday},date,now),undefined)
  assert.equal(liveBatterySummary({date,bodyBatteryEndOfDayValue:40},date,now),undefined)
  for(const v of [0,null,false,-1,101,'bad'])
    assert.equal(liveBatterySummary({...summary,bodyBatteryMostRecentValue:v},date,now),undefined)
  assert.equal(liveBatterySummary(summary,date,Date.parse('2025-02-13T23:10:00Z'))?.value,40)
  assert.equal(liveBatterySummary(summary,date,Date.parse('2025-02-14T23:10:00Z')),undefined)
  for(const data of [[summary,...readings()],[...readings(),summary]]){
    const d=parseGarmin(data).days[0]
    assert.equal(d.batterySummary,undefined)
    assert.equal(d.battery,38)
  }
})

test('Without a newer source the measured time remains visible and the app avoids guessing the cause',async t=>{
  mock(t,{...summary,bodyBatteryMostRecentValue:0},readings())
  const day=await request()
  assert.equal(day.battery,38)
  assert.equal(day.batteryAt,at('13:36'))
  assert.match(html(day,createElement(Battery)),/Meting 13:36/)
  const status=html(day,createElement(SyncStatus))
  assert.match(status,/geen nieuwere meting/)
  assert.doesNotMatch(status,/Cirqa/i)
})

test('Backups and cloud reconciliation preserve both sources, regardless of which device syncs last',()=>{
  const selected=merge(cached,overview)
  const restored=backupSchema.parse(JSON.parse(JSON.stringify(asData(selected)))).days[0]
  assert.deepEqual(restored.batterySummary,overview.batterySummary)
  assert.deepEqual(restored.batterySample,{at:at('13:36'),value:38})
  assert.equal(backupSchema.safeParse(asData({...selected,batterySummary:{value:101,receivedAt:now}})).success,false)
  const stale={date,battery:52,batterySummary:{value:52,receivedAt:at('15:12')}}
  for(const [a,b] of [[cached,restored],[restored,cached],[restored,stale],[stale,restored]]){
    const p=plan(undefined,snapshot(a),[{key:'d:'+date,value:b}])
    assert.deepEqual(p.conflicts,[])
    const merged=p.merged.real.days[0]
    assert.equal(merged.battery,40)
    assert.equal(merged.batteryAt,undefined)
    assert.equal(batteryPoint(merged)?.value,38)
    assert.deepEqual(merged.energy,cached.energy)
  }
  const timed=measured('16:22',44)
  const result=rebase(snapshot(cached),snapshot(timed),snapshot(selected)).real.days[0]
  assert.equal(result.battery,44)
  assert.equal(result.batteryAt,timed.batteryAt)
  assert.equal(result.batterySample,undefined)
  assert.deepEqual(result.energy,timed.energy)
})
