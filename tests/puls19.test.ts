import test from 'node:test'
import assert from 'node:assert/strict'
import {combine,shift,type Activity,type Data,type Sample} from '../app/core'
import {backupSchema} from '../app/records'
import {along} from '../health/track'
import {sampleDown,attachPauses} from '../app/import'
import {weatherFor,windOnRoute,rank} from '../app/ride'
const day='2026-12-27'
const ride=(date:string,id=date):Activity=>({name:'Test',date,clock:'15:00',km:32,sec:3600,sport:'Fietsen',id})
const points:Sample[]=Array.from({length:11},(_,i)=>({x:4,y:50+.001*i,sec:10*i,speed:40}))
test('manual scales round-trip through the backup and win over later Garmin day syncs',()=>{
  const scale={weightKg:80,bodyWater:55,muscleKg:40,boneKg:3,fatPercent:20,heightCm:200}
  const d=backupSchema.parse({days:[{date:day,scale}],acts:[]}) as Data
  const next=shift(day,1)
  const data=combine(d,{days:[{date:day,rest:52,weightKg:72,bodyWater:53},{date:next,weightKg:85}],acts:[]})
  const at=(date:string)=>data.days.find(d=>d.date===date)
  assert.equal(at(day)?.weightKg,80)
  assert.equal(at(day)?.bodyWater,55)
  assert.equal(at(shift(day,-1))?.weightKg,undefined)
  assert.equal(at(next)?.weightKg,85)
  assert.equal(data.days[0].rest,52)
})
test('FIT timer stops survive thinning and never count as moving time',()=>{
  const start=Date.UTC(2026,1,1)
  const p=points.map((v,i)=>({...v,sec:v.sec+(i>3?270:0)}))
  attachPauses(p,[{event:'timer',eventType:'stopAll',timestamp:new Date(start+30000)},{event:'timer',eventType:'start',timestamp:new Date(start+300000)}],start)
  const reduced=sampleDown(p,8)
  const line=along(reduced)!
  assert.equal(reduced.at(-1)!.sec,370)
  assert.equal(line.moving.at(-1),100)
  assert.ok(line.total>1.1&&line.total<1.12)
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
