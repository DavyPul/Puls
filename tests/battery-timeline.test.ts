import 'fake-indexeddb/auto'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { AppContext, type Context } from '../app/context'
import { initial, shift, type Data, type Day } from '../app/core'
import { batteryPoint, batteryWindow, incompleteBattery } from '../app/body-battery'
import { batteryPlot } from '../app/battery-plot'
import { IntraDay } from '../app/analysis'
import { EnergyToday } from '../app/day-detail'
import { parseGarmin } from '../app/garmin'
import { plan, rebase, type Snapshot } from '../app/cloud-model'
import { mergeLive, gap, selectParts } from '../app/delta'
import { backupSchema } from '../app/records'
import { openRecords, repository } from '../app/local-records'
import { exportData } from '../app/pages'
import { parseFile } from '../app/import'
import { sync } from '../app/sync'

const date = '2025-02-14'
const start = Date.parse(date+'T00:00:00+01:00')
const at = (min:number) => start + min*60000
const tick = (minute:number,value=80) => [at(minute),'MEASURED',value,1]
const report = (rows:unknown[]) => parseGarmin([{date,startTimestampGMT:start,bodyBatteryValuesArray:rows}]).days[0]
const data = (d:Day):Data => ({days:[d],acts:[]})
const merge = (a:Day,b:Day) => mergeLive(data(a),data(b),date).days[0]
const snapshot = (d:Day):Snapshot => ({real:data(d),pref:initial,favoriteKeys:[],last:''})
const rows = Array.from({length:37},(_,i)=>tick(660+i*5,85-i))
const full = report(rows)
const patch = report([tick(857,45)])
const filled = (day:Day) => day.energy?.filter(n=>n!=null).length

test('11:00–14:00 plus 14:17 keeps all 38 original times and 20 compatibility slots in either order',()=>{
  assert.equal(filled(full),19)
  for(const d of [merge(full,patch),merge(patch,full),merge(merge(full,patch),patch)]) {
    assert.equal(filled(d),20)
    assert.deepEqual(d.batteryReadings,report([...rows,tick(857,45)]).batteryReadings)
    assert.deepEqual(batteryPoint(d),{at:at(857),value:45})
    assert.equal(batteryPlot(d).ticks.at(-1),'14:17')
    assert.equal(batteryPlot(d).list.length,38)
  }
  assert.equal(full.batteryReadings?.length,37)
  assert.equal(patch.batteryReadings?.length,1)
})

test('Unordered fragments, repeated timestamps and corrections merge within a ten-minute slot',()=>{
  const early=report([tick(662,60),tick(661,64),tick(662,62)])
  const late=report([tick(668,55),tick(662,61)])
  const result=merge(early,late)
  assert.deepEqual(result.batteryReadings?.map(p=>p.value),[64,61,55])
  assert.equal(result.energy?.[66],60)
  assert.deepEqual(batteryPlot(result).ticks,['11:01','11:02','11:08'])
  const split=parseGarmin([early,late].map((d,i)=>({
    date,startTimestampGMT:d.batteryReadings![0].at,bodyBatteryValuesArray:[tick(660+i*60)]
  }))).days[0]
  assert.deepEqual([split.energy?.[0],split.energy?.[66],split.energy?.[72]],[null,80,80])
})

test('Only valid measured values from the requested day reach the chart, including seconds and UTC strings',t=>{
  t.mock.method(Date,'now',()=>at(840))
  const day=report([[at(663)/1000,68],[new Date(at(660)).toISOString(),'MEASURED',70],
    tick(-1),tick(900),[at(665),'OFF_BODY',80],[at(666),'INVALID',77],[at(667),'MISSING',54],
    tick(668,0),tick(669,101),[at(670),'MEASURED',null],[false,50],['n/a','MEASURED',63]])
  assert.deepEqual(day.batteryReadings,[{at:at(660),value:70},{at:at(663),value:68}])
  assert.equal(day.batteryAt,at(663))
  assert.equal(filled(day),1)
  assert.equal(report([tick(-1),tick(1441)]),undefined)
})

test('A summary can update the dial without adding a sample, even after an unrelated update',()=>{
  const summary={date,battery:34,batterySummary:{value:34,receivedAt:at(980)}}
  const day=merge(merge(full,summary),{date,steps:123})
  assert.equal(day.battery,34)
  assert.equal(day.batteryAt,undefined)
  assert.deepEqual(day.batteryReadings,full.batteryReadings)
  assert.equal(batteryPlot(day).ticks.at(-1),'14:00')
  assert.deepEqual(batteryPlot(summary).list,[])
})

test('Equal last timestamps and late additions reconcile on both devices, including in-flight changes',()=>{
  const left=report([tick(660),tick(840,51)]),right=report([tick(663),tick(840,51)])
  for(const [a,b] of [[left,right],[right,left]]){
    const p=plan(undefined,snapshot(a),[{key:'d:'+date,value:b}])
    assert.deepEqual(p.conflicts,[])
    assert.deepEqual(batteryPlot(p.merged.real.days[0]).ticks,['11:00','11:03','14:00'])
  }
  const corrected=report([tick(660,65),tick(840,51)])
  const local=merge(left,report([tick(720)]))
  const rebased=rebase(snapshot(left),snapshot(local),snapshot(corrected)).real.days[0]
  assert.deepEqual(batteryPlot(rebased).list,[65,80,51])
})

test('Older ten-minute data survives a partial upgrade and yields to recovered real measurements',()=>{
  const slots=Array<number|null>(144).fill(null)
  slots[66]=68
  const old={date,energy:slots}
  assert.equal(batteryPlot(old).list[66],68)
  const day=merge(old,patch)
  assert.deepEqual(batteryPlot(day).ticks,['≈ 11:00','14:17'])
  const legacy=merge({...old,batteryAt:at(669),battery:68},patch)
  assert.deepEqual(batteryPlot(legacy).ticks,['11:09','14:17'])
  const complete=merge(day,report([tick(662,66)]))
  assert.deepEqual(batteryPlot(complete).ticks,['11:02','14:17'])
  assert.deepEqual(batteryPlot(complete).list,[66,45])
  assert.deepEqual(merge({date,energy:[20,null,21]},{date,energy:[null,23]}).energy,[20,23,21])
})

test('Long gaps remain disconnected, proportional to elapsed time, in both rendered views',()=>{
  const day=report([tick(660,75),tick(665,74),tick(840,37)])
  const plot=batteryPlot(day,true)
  assert.deepEqual([...plot.timeAxis!.breaks],[2])
  assert.deepEqual(plot.timeAxis!.positions,[660/1440,665/1440,840/1440])
  assert.deepEqual(plot.timeAxis!.labels,['00:00','12:00','24:00'])
  assert.deepEqual(plot.list,[75,74,37])
  const html=(element:ReactElement)=>{
    const value={date,day,today:date,data:data(day)} as Context
    return renderToStaticMarkup(createElement(AppContext.Provider,{value},element))
  }
  for(const view of [createElement(EnergyToday),createElement(IntraDay,{energyFirst:true})]){
    const markup=html(view)
    assert.match(markup,/3 metingen · laatste om 14:00/)
    assert.equal(markup.match(/vector-effect="non-scaling-stroke"/g)?.length,2)
    assert.match(markup,/aria-valuetext="14:00 · 37 \/ 100"/)
  }
})

test('The energy view defaults to Body Battery with either a full day or battery-only data',()=>{
  for (const day of [full,{...full,pulse:[67,71]}]) {
    const value={date,day,today:date,data:data(day)} as Context
    const markup=renderToStaticMarkup(createElement(AppContext.Provider,{value},createElement(IntraDay,{energyFirst:true})))
    assert.match(markup,/37 metingen · laatste om 14:00/)
    assert.match(markup,/24:00/)
    assert.doesNotMatch(markup,/71 bpm/)
  }
})

test('Brussels short and long days retain the two different instants of a repeated hour',()=>{
  assert.equal(batteryWindow('2025-03-30').end-batteryWindow('2025-03-30').start,23*3600000)
  const autumn='2025-10-26'
  const {start,end}=batteryWindow(autumn)
  assert.equal(end-start,25*3600000)
  const day=parseGarmin([{date:autumn,bodyBatteryValuesArray:[
    [start+150*60000,51],[start+210*60000,50],[end-60000,23],[end,18]]}]).days[0]
  const plot=batteryPlot(day,true)
  assert.deepEqual(plot.ticks,['02:30','02:30','23:59'])
  assert.deepEqual(plot.timeAxis?.positions,[150/1500,210/1500,1499/1500])
})

test('Selected historical gaps are retried once a day, dense days are skipped',()=>{
  const today=shift(date,1),now=at(1800)
  assert.ok(incompleteBattery(report([tick(0),tick(1439)])))
  const dense=report(Array.from({length:720},(_,i)=>tick(i*2)))
  assert.equal(selectParts(dense,false).includes('energy'),false)
  assert.equal(selectParts({date,energy:[61,null,52]},false).includes('energy'),true)
  assert.equal(selectParts(dense,true).includes('energy'),true)
  const lookup=(checked?:number)=>gap(data(full),{checked:checked?{[date]:checked}:{}},'',today,date,false,now)
  assert.ok(lookup()?.parts.includes('energy'))
  assert.notEqual(lookup(now-1000)?.date,date)
  assert.equal(lookup(now-86400000)?.date,date)
})

test('Backup, restore and IndexedDB round-trip real samples and reject malformed archives',async()=>{
  const d=merge(full,patch)
  const json=await exportData(data(d))
  const restored=await parseFile(new File([json],'Puls.json'))
  assert.deepEqual(restored,data(d))
  const name=crypto.randomUUID()
  const db=await openRecords(name)
  try {
    await repository(db).save({...snapshot(d),demo:false})
    const saved=await repository(db).read()
    assert.deepEqual(saved?.real.days[0].batteryReadings,d.batteryReadings)
  }finally{db.close();indexedDB.deleteDatabase(name)}
  for(const samples of [[{at:start,value:0}],[{at:start,value:101}],[{at:2,value:41}],
    [{at:start,value:55},{at:start,value:55}],[{at:start,value:55,other:'field'}]]){
    assert.equal(backupSchema.safeParse({days:[{date,batteryReadings:samples}],acts:[]}).success,false)
  }
})

test('Full imports cover every requested day once in bounded windows, delta still queries one day',async t=>{
  const ranges:string[][]=[]
  t.mock.method(globalThis,'fetch',async(url:string,init:RequestInit)=>{
    if(init.method==='POST')return new Response('mock-access-test')
    const u=new URL(url)
    if(!u.pathname.endsWith('/bodyBattery/reports/daily'))return new Response(null,{status:204})
    const from=u.searchParams.get('startDate')!,to=u.searchParams.get('endDate')!
    ranges.push([from,to])
    const result=[]
    for(let d=from;d<=to;d=shift(d,1))
      result.push({date:d,bodyBatteryValuesArray:[[Date.parse(d+'T09:00:00Z'),'MEASURED',54]]})
    return Response.json([...result,{date:shift(from,-100),bodyBatteryMostRecentValue:64}])
  })
  const origin='https://puls.test'
  for(const days of [1,3,7,28,84]){
    ranges.length=0
    const response=await sync(new Request(origin+'/api/garmin',{method:'POST',
      headers:{origin,'content-type':'application/json','x-cadans':'sync','oai-authenticated-user-id':'visitor'},
      body:JSON.stringify({date,days,key:'dummy-input-test',...(days===1?{metric:'delta',parts:['energy']}:{})})}))
    const result=await response.json() as {data:Data;warnings:string[]}
    assert.deepEqual(result.warnings,[])
    assert.equal(result.data.days.length,days)
    assert.ok(result.data.days.every(d=>d.batteryReadings?.length===1))
    assert.equal(result.data.days[0].date,shift(date,1-days))
    assert.deepEqual(ranges[0],[date,date])
    assert.equal(ranges.length,days===1?1:1+Math.ceil(days/28))
    assert.equal(ranges.reduce((n,[a,b])=>n+1+(Date.parse(b)-Date.parse(a))/86400000,0),days)
    assert.ok(ranges.every(([a,b])=>Date.parse(b)-Date.parse(a)<=27*86400000))
  }
})
