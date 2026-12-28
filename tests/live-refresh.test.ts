import test from 'node:test'
import assert from 'node:assert/strict'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {AppContext,type Context} from '../app/context'
import {Battery} from '../app/energy-orb'
import {SyncStatus} from '../app/sync-status'
import {batteryPoint,fromSummary} from '../app/body-battery'
import {combine,initial,type Day} from '../app/core'
import {plan,type Snapshot} from '../app/cloud-model'
import {backupSchema} from '../app/records'
import {selectParts} from '../app/delta'
import {remote} from '../app/store'
import {sync} from '../app/sync'
import {watchReturns,RefreshQueue} from '../app/live-refresh'
import {liveFormat,readLiveSync} from '../app/live-sync'

const date='2025-02-14'
const at=(time:string)=>Date.parse(date+'T'+time+':00+01:00')
const data=(day:Day)=>({days:[day],acts:[]})
const merge=(a:Day,b:Day)=>combine(data(a),data(b)).days[0]
const point=(time:string,value:number):Day=>({date,battery:value,batteryAt:at(time),energy:[43,value]})
const daily=(time:string,value:number):Day=>({date,battery:value,batterySummary:{value,receivedAt:at(time)}})
const timed=point('16:22',38)
const before=merge(timed,daily('16:23',38))
const current=merge(timed,daily('16:24',48))

test('The dashboard accepts a rise after a short rest, repeats it on reload and accepts a drop just as quickly',()=>{
  const rested=merge(before,current)
  assert.equal(rested.battery,48)
  assert.equal(rested.batteryAt,undefined)
  assert.deepEqual(batteryPoint(rested),{value:38,at:at('16:22')})
  const value={date,today:date,day:rested,connected:true} as Context
  const screen=renderToStaticMarkup(createElement(AppContext.Provider,{value},
    createElement(Battery),createElement(SyncStatus)))
  assert.match(screen,/Body Battery 48 van 100/)
  assert.match(screen,/opgehaald om 16:24/)
  assert.match(screen,/gemeten om 16:22/)
  const restored=backupSchema.parse(JSON.parse(JSON.stringify(data(rested)))).days[0]
  assert.equal(merge(restored,current).battery,48)
  const repeated=merge(restored,daily('16:25',48))
  assert.equal(repeated.battery,48)
  assert.equal(merge(repeated,daily('16:26',42)).battery,42)
  assert.equal(merge(repeated,point('16:25',49)).battery,49)
  assert.equal(merge(repeated,point('16:25',41)).battery,41)
  assert.equal(merge(repeated,before).battery,48)
})

test('Background updates, cloud copies and an old summary do not roll back an observed increase',()=>{
  const snapshot=(day:Day):Snapshot=>({real:data(day),last:'',pref:initial,favoriteKeys:[]})
  for(const [a,b] of [[before,current],[current,before]]){
    const p=plan(undefined,snapshot(a),[{key:'d:'+date,value:b}])
    assert.deepEqual(p.conflicts,[])
    const merged=merge(p.merged.real.days[0],{date,steps:8600})
    assert.equal(merged.battery,48)
    assert.ok(fromSummary(merged))
    assert.deepEqual(merged.energy,timed.energy)
    const advanced=merge(merged,point('16:25',50))
    assert.equal(merge(advanced,daily('16:27',48)).battery,50)
    assert.equal(advanced.batteryAt,at('16:25'))
  }
})

test('Even with a populated day every foreground sync reads both sources once and delivers the dial before a slow activity',{timeout:5000},async t=>{
  let time=at('16:24'), report=48
  t.mock.method(Date,'now',()=>time)
  const calls:string[]=[]
  let release!:()=>void
  let activity:Promise<void>
  const origin='https://puls.test'
  t.mock.method(globalThis,'fetch',async(url:string,init:RequestInit)=>{
    if (url==='/api/garmin'){
      assert.equal(init.cache,'no-store')
      return sync(new Request(origin+url,{...init,headers:{...init.headers,origin,'oai-authenticated-user-id':'test'}}))
    }
    if(init.method==='POST') { calls.push('auth');return new Response('mock-test-token') }
    assert.equal(init.cache,'no-store')
    assert.ok(url.includes(date))
    if(url.includes('usersummary/daily')){
      calls.push('summary')
      return Response.json({calendarDate:date,bodyBatteryMostRecentValue:report,totalSteps:5800,displayName:'not included'})
    }
    if(url.includes('bodyBattery')){
      calls.push('curve')
      return Response.json([{date,bodyBatteryValuesArray:[[at('16:22'),'MEASURED',38]]}])
    }
    if(url.includes('activities')){
      calls.push('activities')
      await activity
      return Response.json([{startTimeLocal:date+' 12:00:00',activityId:988,duration:542}])
    }
    throw new Error('Unexpected request')
  })
  let day=before
  for(const n of [48,51,43]){
    report=n
    calls.length=0
    activity=new Promise<void>(resolve=>{release=resolve})
    const parts=selectParts(day,true).filter(p=>['summary','energy','activities'].includes(p))
    const response=await remote('dummy-local-test',date,1,undefined,undefined,'delta',parts,true)
    assert.equal(response.headers.get('content-type'),liveFormat)
    assert.match(response.headers.get('cache-control')!,/no-store/)
    let previews=0
    const result=await readLiveSync(response,date,early=>{
      assert.equal(early.steps,undefined)
      assert.doesNotMatch(JSON.stringify(early),/not included|dummy-local|mock-test-token/)
      day=merge(day,early)
      assert.equal(day.battery,n)
      previews++
      release()
    })
    assert.deepEqual(calls,['auth','summary','curve','activities'])
    assert.equal(previews,1)
    assert.deepEqual(result.warnings,[])
    assert.equal(result.data.acts.length,1)
    day=merge(day,result.data.days[0])
    assert.equal(day.battery,n)
    assert.equal(day.steps,5800)
    time+=60_000
  }
})

test('The decoder accepts fragmented updates, a plain response, and rejects an interrupted final sync',async()=>{
  const final={data:data(current),warnings:['activités']}
  const wire=(text:string)=>new Response(new ReadableStream({
    start(c){ for(const byte of new TextEncoder().encode(text))c.enqueue(Uint8Array.of(byte)); c.close() }
  }),{headers:{'Content-Type':liveFormat}})
  let previews=0
  const frame=JSON.stringify(current)+'\n'
  assert.deepEqual(await readLiveSync(wire(frame+JSON.stringify(final)),date,()=>previews++),final)
  assert.deepEqual(await readLiveSync(Response.json(final),date,()=>previews++),final)
  assert.deepEqual(await readLiveSync(wire(frame+JSON.stringify(final)),'2025-02-13',()=>previews++),final)
  assert.equal(previews,1)
  await assert.rejects(readLiveSync(wire(frame+'{'),date,()=>previews++))
  assert.equal(previews,2)
})

test('Returning from Garmin, mobile restore and reconnect trigger refresh and coalesce duplicate signals',()=>{
  const win=Object.assign(new EventTarget(),{
    setTimeout(fn:()=>void){tasks.push(fn);return tasks.length},
    clearTimeout(id:number){tasks[id-1]=undefined}
  })
  const doc=Object.assign(new EventTarget(),{hidden:false})
  const tasks:(undefined|(()=>void))[]=[]
  const flush=()=>tasks.splice(0).forEach(f=>f?.())
  let count=0
  const stop=watchReturns(win as unknown as Window,doc as Document,()=>count++)
  const visible=(hidden:boolean)=>{doc.hidden=hidden;doc.dispatchEvent(new Event('visibilitychange'))}
  visible(true)
  win.dispatchEvent(new Event('blur'))
  flush()
  assert.equal(count,0)
  visible(false)
  win.dispatchEvent(new Event('focus'))
  win.dispatchEvent(Object.assign(new Event('pageshow'),{persisted:true}))
  flush()
  assert.equal(count,1)
  win.dispatchEvent(new Event('blur'))
  win.dispatchEvent(new Event('focus'))
  flush()
  assert.equal(count,2)
  win.dispatchEvent(new Event('pagehide'))
  win.dispatchEvent(Object.assign(new Event('pageshow'),{persisted:true}))
  flush()
  assert.equal(count,3)
  win.dispatchEvent(new Event('online'))
  flush()
  assert.equal(count,4)
  visible(true)
  visible(false)
  stop()
  flush()
  assert.equal(count,4)
})

test('Reopening while another sync is busy or Garmin is cooling down retains one pending request',()=>{
  const q=new RefreshQueue()
  assert.equal(q.request(true,0,100),false)
  assert.equal(q.request(true,0,101),false)
  assert.equal(q.pending,true)
  assert.equal(q.request(false,200,170),false)
  assert.equal(q.pending,true)
  assert.equal(q.request(false,200,200),true)
  assert.equal(q.pending,false)
  assert.equal(q.request(false,200,201),true)
})

test('The timeline can advance at the same score, and a long absence cannot hide the latest daily value',()=>{
  const old=merge(point('15:05',38),daily('15:08',38))
  const repeatedScore=merge(point('15:10',38),daily('15:11',48))
  const updated=merge(old,repeatedScore)
  assert.equal(updated.battery,48)
  assert.equal(batteryPoint(updated)?.at,at('15:10'))
  assert.equal(merge(updated,point('15:12',49)).battery,49)
  const late=merge(point('15:19',43),daily('16:24',40))
  assert.equal(merge(old,late).battery,40)
  assert.equal(merge(late,old).battery,40)
})

test('A later timed sample can rise while the daily score remains unchanged',()=>{
  const latest=merge(point('16:25',51),daily('16:26',38))
  const d=merge(before,latest)
  assert.equal(d.battery,51)
  assert.equal(d.batteryAt,at('16:25'))
  assert.equal(fromSummary(d),false)
  const value={date,today:date,day:d,connected:true} as Context
  const screen=renderToStaticMarkup(createElement(AppContext.Provider,{value},createElement(SyncStatus)))
  assert.match(screen,/gemeten om 16:25/)
  assert.match(screen,/opgehaald om 16:26/)
  assert.equal(merge(d,point('16:23',57)).battery,51)
})
