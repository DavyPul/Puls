import test from 'node:test'
import assert from 'node:assert/strict'
import { initial, combine, empty, range, shift, type Data,type Activity } from '../app/core'
import { dayRead } from '../app/garmin'
import { backupSchema } from '../app/records'
import { open } from '../health/book'
import { pdf } from '../ui/report'
const date='2026-12-23'
const ride=(when:string,minutes=60):Activity=>({date:when,id:when,name:'HiddenRoute',sport:'Fietsen',km:60,sec:minutes*60,clock:'08:00'})
const base=():Data=>({acts:[],days:range(shift(date,-1),28).map(date=>({date,rest:55,hrv:43,sleep:420,wakeBattery:80,sleepEnd:400}))})

test('Fitnessleeftijd, dutjes en stresscurve worden gelezen, onmogelijke waarden niet',()=>{
  const raw={calendarDate:date,fitnessAge:42.5,achievableFitnessAge:40,napTimeSeconds:1200,
    stressValuesArray:[[0,0],[300000,40],[600000,-1],[1200000,79]],startTimestampGMT:0,trainingReadinessScore:76}
  const day=dayRead(raw)!
  assert.equal(day.fitnessAge,42.5);assert.equal(day.napMinutes,20)
  assert.deepEqual(day.stressCurve?.slice(0,3),[20,null,79]);assert.equal(day.readiness,76)
  assert.equal(dayRead({calendarDate:date,fitnessAge:-1,trainingReadinessScore:200}),undefined)

})
test('PDF-verslag gebruikt alleen cijfers, geen namen, notities of routes',async()=>{
  const d=base()
  d.acts.push({...ride(date),note:'private-text',garminId:'111111111111',points:[{sec:0,x:12.123456789}]})
  for(const n of [30,180] as const){
    const raw=await pdf(open(d,initial),date,n).text()
    assert.match(raw,/^%PDF-1.4/)
    assert.equal(raw.match(/\/Type \/Page /g)?.length,2)
    assert.doesNotMatch(raw,/NaN|undefined|private-text|111111111111|12.123456789|HiddenRoute|Voorbeeld/)
    assert.equal(raw.indexOf('xref'),Number(raw.split('startxref\n')[1].split('\n')[0]))
    assert.match(await pdf(open(empty,initial),date,n,true).text(),/Voorbeeld/)
  }
})
test('Een back-up bewaart nieuwe en oude velden, Garmin-updates overschrijven geen gewoontes',()=>{
  const d={days:[{date,habits:{work:true,meal:false},loggedNap:0,goalWake:400,recordedAge:45,fatPercent:21.5}],acts:[{...ride(date),rpe:5,muscleRpe:7}]}
  const added=combine(d,{days:[{date,fitnessAge:44}],acts:[ride(date)]})
  assert.deepEqual(backupSchema.parse(added),added)
  assert.equal(added.days[0].habits?.work,true)
  assert.equal(added.acts[0].muscleRpe,7)
  assert.equal(backupSchema.safeParse({days:[{date,goalWake:1440}],acts:[]}).success,false)
})

