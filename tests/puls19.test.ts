import test from 'node:test'
import assert from 'node:assert/strict'
import {combine,range,shift,type Activity,type Data,type Sample} from '../app/core'
import {backupSchema} from '../app/records'
import {indexData,signals,weightAt,composition,weekly,sunday,cardio,recovery,patterns} from '../app/personal'
import {calendarData} from '../app/activity-calendar'
import {route,routeReplay} from '../app/route-data'
import {sampleDown,attachPauses} from '../app/import'
import {weatherFor,windOnRoute,rank} from '../app/ride'
const day='2026-12-27'
const ride=(date:string,id=date):Activity=>({name:'Test',date,clock:'15:00',km:32,sec:3600,sport:'Fietsen',id})
const ref=range(shift(day,-1),28).map(date=>({date,rest:50,hrv:60,score:80,sleepEnd:7*60}))
const points:Sample[]=Array.from({length:11},(_,i)=>({x:4,y:50+.001*i,sec:10*i,speed:40}))
test('manual scales round-trip through the backup and win over later Garmin day syncs',()=>{
  const scale={weightKg:80,bodyWater:55,muscleKg:40,boneKg:3,fatPercent:20,heightCm:200}
  const d=backupSchema.parse({days:[{date:day,scale}],acts:[]}) as Data
  const next=shift(day,1)
  const data=combine(d,{days:[{date:day,rest:52,weightKg:72,bodyWater:53},{date:next,weightKg:85}],acts:[]})
  assert.equal(weightAt(data,day)?.weightKg,80)
  assert.equal(weightAt(data,day)?.bodyWater,55)
  assert.equal(weightAt(data,shift(day,-1)),undefined)
  assert.equal(weightAt(data,next)?.weightKg,85)
  assert.equal(data.days[0].rest,52)
  assert.deepEqual(composition(scale),{water:44,muscle:50,lean:64,fat:16,bmi:20})
})
test('signal compares only with previous 28 days and insufficient history stays neutral',()=>{
  const check=(hrv:number,rest:number,score=80,n=28)=>signals(indexData({days:[...ref.slice(-n),{date:day,hrv,rest,score}],acts:[]}),day)
  assert.equal(check(60,50,80,13).level,-1)
  assert.equal(check(60,50).level,0)
  assert.equal(check(49,50).level,1)
  assert.equal(check(54,52).level,2)
  assert.equal(check(49,56).level,3)
  assert.equal(check(40,59).level,3)
  assert.equal(check(60,50).rows[0].mean,60)
})
test('first recovery is a bound from wake time and another workout interrupts attribution',()=>{
  const a=ride(day),t=shift(day,1)
  const d={days:[...ref,{date:t,hrv:60,rest:51,sleepEnd:8*60}],acts:[a]}
  const r=recovery(indexData(d),a,t)
  assert.equal(r.status,'seen')
  assert.equal(r.hours,16)
  assert.equal(recovery(indexData(d),a,day).status,'pending')
  d.acts.push({...ride(day,'2'),clock:'18:00'})
  assert.equal(recovery(indexData(d),a,t).status,'interrupted')
})
test('patterns require at least eight independent dates per group and a clear difference',()=>{
  const ds=range(day,16)
  const data={days:ds.map((date,i)=>({date,hrv:i<8?42:60})),acts:ds.map((date,i)=>({...ride(shift(date,-1)),km:i<8?115:55}))}
  const r=patterns(data,indexData(data),day)[0]
  assert.equal(r.supported,true)
  assert.ok(Math.abs(r.diff!+30)<.001)
  assert.equal(patterns(data,indexData(data),shift(day,-1))[0].supported,undefined)
})
test('cardio uses matching power samples, both halves and at least three dates in each period',()=>{
  const acts=[0,2,4,91,93,95].map(k=>({...ride(shift(day,-k)),points:Array.from({length:50},(_,j)=>({sec:j*10,power:200,hr:k>30?148:139,rpm:85}))}))
  const result=cardio({days:[],acts},day)
  assert.equal(result?.watts,200)
  assert.equal(result?.old.hr,148)
  assert.equal(result?.now.hr,139)
  assert.equal(cardio({days:[],acts:acts.slice(1)},day),undefined)
})
test('week ends on Sunday across new year, totals and records exclude future activities',()=>{
  assert.equal(sunday('2027-01-02'),day)
  const data={days:ref,acts:[{...ride(shift(day,-8)),km:30},ride(day),{...ride(shift(day,1)),km:180}]}
  const w=weekly(data,day)
  assert.equal(w.acts.length,1)
  assert.equal(w.amount,60)
  assert.equal(w.records.find(x=>x.key==='km')?.best.km,32)
  assert.equal(calendarData([],day,'4w').days.length,28)
  assert.equal(calendarData([],day,'month').start,'2026-12-01')
  assert.equal(calendarData([],'2024-02-29','month').days.length,29)
})
test('FIT timer stops survive thinning and pause the marker while elapsed time advances',()=>{
  const start=Date.UTC(2026,1,1)
  const p=points.map((v,i)=>({...v,sec:v.sec+(i>3?270:0)}))
  attachPauses(p,[{event:'timer',eventType:'stopAll',timestamp:new Date(start+30000)},{event:'timer',eventType:'start',timestamp:new Date(start+300000)}],start)
  const reduced=sampleDown(p,8)
  const replay=routeReplay(route(reduced)!,true)
  const frame=replay.position(220/370)
  assert.equal(frame.stopped,true)
  assert.equal(frame.fraction,0)
  assert.equal(frame.km,replay.position(30/370).km)
  assert.equal(frame.speed,0)
  assert.equal(frame.seconds,220)
  assert.equal(replay.position(305/370).stopped,false)
  assert.ok(replay.position(305/370).fraction>0)
})
test('GPS jitter at rest and missing GPS are different',()=>{
  const p=points.map(v=>({...v}))
  p[4]={...p[3],sec:40,speed:0,y:p[3].y!+.00004}
  p[3].speed=0
  const replay=routeReplay(route(p)!,true)
  assert.equal(replay.position(.36).stopped,true)
  assert.equal(replay.position(.36).km,replay.position(.3).km)
  assert.equal(routeReplay(route(p)!,false).position(.36).speed,0)
})
test('headwind direction is where wind comes from and rain counts the preceding hour',()=>{
  const a={...ride(day),points,sec:1800}
  assert.equal(windOnRoute(a,()=>({wind:15,direction:0}))!.head,100)
  assert.equal(windOnRoute(a,()=>({wind:15,direction:180}))!.tail,100)
  assert.equal(windOnRoute(a,()=>({wind:15,direction:90}))!.side,100)
  const w=weatherFor(a,3600,{time:[3600,7200],rain:[0,2],wind_direction_10m:[0,0],wind_speed_10m:[14,8],temperature_2m:[5,9],sunshine_duration:[0,1800]})
  assert.equal(w.sun,15)
  assert.equal(w.rain,1)
  assert.equal(w.wind,14)
})
test('similar route ranks higher than an unrelated ride of the same length',()=>{
  const a={...ride(day),points},b={...ride(shift(day,-1)),points:points.map(p=>({...p,x:5}))},c={...ride(shift(day,-2)),points}
  assert.equal(rank(a,[b,c])[0],c)
})

import {translator} from '../app/i18n/strings'
import {catalog} from '../app/i18n/catalog'
import {metricLabels,keys} from '../app/core'
import {localQuestion} from '../app/ask-puls'
import {fetchWeather} from '../app/ride'
test('the bundled UI and every metric explanation have four local variants',()=>{
  const rows=catalog.trim().split('\n').map(l=>l.split('|'))
  assert.ok(rows.every(r=>r.length===4&&r.every(x=>x.trim())))
  assert.equal(new Set(rows.map(r=>r[0].toLowerCase())).size,rows.length)
  for(const [language,weekly] of [['nl','Weekrapport'],['de','Wochenbericht'],['en','Weekly report'],['fr','Bilan hebdo']] as const){
    const t=translator(language)
    assert.equal(t('Weekrapport'),weekly)
    if(language!=='nl')for(const k of keys)assert.notEqual(t(metricLabels[k][3]),metricLabels[k][3])
  }
  assert.equal(translator('fr')('Sporttijd'),'Temps de sport')
  assert.equal(translator('en')('4 weken'),'4 weeks')
  assert.equal(translator('de')('Instellingen · Puls v19'),'Einstellungen · Puls v19')
  assert.match(localQuestion('Wie ist mein Ruhepuls?'),/rusthartslag/)
  assert.match(localQuestion('How did I sleep?'),/slaap/)
  assert.match(localQuestion('Comment évolue ma VFC ?'),/hrv/)
})
test('manual scales pass the same strict day validation as encrypted online storage',()=>{
  const scale={weightKg:80,bodyWater:55,muscleKg:40,boneKg:3,fatPercent:20,heightCm:200,bmi:20}
  const data=combine({days:[],acts:[]},{days:[{date:day,scale}],acts:[]})
  const restored=backupSchema.shape.days.element.strict().parse(JSON.parse(JSON.stringify(data.days[0])))
  assert.equal(restored.scale?.boneKg,3)
  assert.equal(restored.scale?.heightCm,200)
  const update=combine(data,{days:[{date:day,scale:{weightKg:79}}],acts:[]})
  assert.equal(update.days[0].muscleKg,undefined)
  assert.equal(update.days[0].bmi,undefined)
})
test('weather requests only rounded coordinates, no identifiers, times or health samples',async t=>{
  const start=Date.UTC(2025,2,1,14,0,0)
  const a={...ride('2025-03-01'),startMs:start,name:'Private name',garminId:'91835411',points:points.map(p=>({...p,x:4.345677,y:p.y!+.146,hr:133}))}
  const urls:URL[]=[]
  t.mock.method(globalThis,'fetch',async (url:string,options:RequestInit)=>{
    urls.push(new URL(url))
    assert.equal(options.credentials,'omit')
    assert.equal(options.referrerPolicy,'no-referrer')
    return Response.json({hourly:{time:[start/1000,start/1000+3600],temperature_2m:[8,9],rain:[0,1],wind_speed_10m:[12,12],wind_direction_10m:[180,180],sunshine_duration:[0,600]}})
  })
  const w=await fetchWeather(a)
  assert.equal(w.flow?.tail,100)
  assert.equal(w.rain,1)
  await fetchWeather(a)
  assert.equal(urls.length,1)
  assert.equal(urls[0].searchParams.get('longitude'),'4.3')
  assert.ok(!/91835411|133|4\.345|Private|14:00|start_time/.test(urls[0].href))
})
