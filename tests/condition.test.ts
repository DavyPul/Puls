import test from 'node:test'
import assert from 'node:assert/strict'
import { buildup, oxygenData, windows } from '../app/condition'
import { shift, range, type Activity } from '../app/core'
import { parseGarmin } from '../app/garmin'
import { csvData } from '../app/import'
import { backupSchema } from '../app/records'
import { splitSessions } from '../app/sports'

const end='2026-12-22'
const day=(i:number)=>shift(end,i)
const session=(n:number, p:Partial<Activity>={}):Activity=>({
  date:day(n),clock:'15:13',id:String(n),name:'Test',sport:'Hardlopen',sec:2700,load:100,...p,
})
const sample=(...acts:Activity[])=>({days:[],acts})
function near(actual:number|undefined, expected:number) {
  assert.ok(actual!=null && Math.abs(actual-expected)<1e-8, String(actual)+' vs '+expected)
}

test('Two training impulses add up, then decline at different rates on unrecorded days',()=>{
  const data=sample(session(-42),session(-42,{id:'2',load:50}),session(1,{load:10000}))
  const result=buildup(data,end,84)
  assert.equal(result.mode,'load')
  assert.equal(result.count,2)
  assert.equal(result.points.at(-44)?.slow,undefined)
  assert.equal(result.points.at(-43)?.amount,150)
  assert.equal(result.now.amount,0)
  near(result.now.slow,150*(1-Math.exp(-1/42))*Math.exp(-1))
  near(result.now.fast,150*(1-Math.exp(-1/7))*Math.exp(-6))
  assert.equal(result.change,undefined)
})

test('All display windows include prior training, with consistent calendar days over the DST transitions',()=>{
  const dates=range(end,540)
  const data=sample(...dates.map((date,i)=>session(i-dates.length+1,{date,load:i%3===0?37:0})))
  for(const window of windows) {
    const report=buildup(data,end,window)
    assert.equal(report.points.length,window)
    for(const tau of [42,7]) {
      const expected=data.acts.reduce((s,a,i)=>s+a.load!*Math.exp(-(539-i)/tau)*(1-Math.exp(-1/tau)),0)
      near(tau===42?report.now.slow:report.now.fast,expected)
    }
    const a=buildup(data,day(-28),window)
    near(report.change,report.now.slow!-a.now.slow!)
  }
})

test('Constant load approaches a plateau, with no guaranteed endless gain',()=>{
  const data=sample(...Array.from({length:500},(_,i)=>session(-i)))
  const out=buildup(data,end,84)
  near(out.now.slow,100*(1-Math.exp(-500/42)))
  assert.ok(out.now.slow! < 100 && out.now.slow! > 99)
  near(out.now.fast,100)
})

test('One scale at a time. Mark missing values, retain actual zero, respect filters and an empty log',()=>{
  const data=sample(session(-96),session(-1,{sport:'Fietsen',load:0}),session(0,{load:undefined,sec:3000}))
  const automatic=buildup(data,end,28)
  assert.equal(automatic.mode,'time')
  assert.equal(automatic.now.amount,50)
  assert.equal(automatic.points.at(-2)?.amount,45)
  const force=buildup(data,end,28,'Alle sporten','load')
  assert.equal(force.included,1)
  assert.equal(force.now.missed,1)
  assert.equal(force.points.at(-2)?.missed,0)
  assert.equal(force.change,undefined)
  const bike=buildup(data,end,28,'Fietsen','load')
  assert.equal(bike.now.slow,0)
  assert.equal(bike.count,1)
  assert.equal(buildup(sample(),end,84).now.slow,undefined)
  assert.equal(buildup(sample(session(0,{sec:0,load:undefined})),end,84).usable,0)
})

test('Avoid counting multi-sport legs twice, even if they have their own load',()=>{
  const {sessions}=splitSessions([session(0,{garminId:'1'}),session(0,{id:'child',parentId:'1',garminId:'2'})])
  assert.equal(buildup(sample(...sessions),end,28).now.amount,100)
})

test('Separate cycling and general oxygen estimates, including simultaneous readings and missing values',()=>{
  const data=parseGarmin([
    {calendarDate:day(-2),generic:{vo2MaxPreciseValue:42.7},cycling:{vo2MaxValue:51}},
    {calendarDate:day(-1),generic:{vo2MaxPreciseValue:0,vo2MaxValue:43},cycling:null},
    {calendarDate:day(0),cycling:{vo2MaxPreciseValue:0},generic:{vo2MaxValue:333}},
    {calendarDate:day(1),cycling:{vo2MaxPreciseValue:90}},
  ])
  const copy=backupSchema.parse(data)
  assert.deepEqual(copy.days,data.days)
  assert.deepEqual(oxygenData(copy.days,end,84,'vo2').points,[{date:day(-2),value:51}])
  const general=oxygenData(copy.days,end,84,'vo2General')
  assert.deepEqual(general.points.map(p=>p.value),[42.7,43])
  assert.equal(general.difference,undefined)
})

test('28-day medians use only actual days and require at least three observations on both sides',()=>{
  const days=[-56,-55,-40,-28,-27,-14,0,1].map((n,i)=>({date:day(n),vo2:[68,40,41,42,45,46,99,66][i]}))
  const a=oxygenData(days,end,28,'vo2')
  assert.equal(a.points.length,3)
  assert.equal(a.current.value,46)
  assert.equal(a.prior.value,41)
  assert.equal(a.difference,5)
  assert.equal(oxygenData(days.slice(2),end,365,'vo2').difference,undefined)
})

test('Dutch CSV distinguishes activity load from the two VO₂max series',()=>{
  const data=csvData('Datum;VO₂max algemeen;VO₂max fiets\n2026-12-20;45,8;50,7\n2026-12-21;0;900')
  assert.deepEqual(data.days,[{date:'2026-12-20',vo2General:45.8,vo2:50.7}])
  const activity=csvData('Datum;Sport;Tijd;Trainingsbelasting\n2026-12-20;Fietsen;01:30:00;147')
  assert.equal(activity.acts[0].load,147)
  assert.equal(buildup(activity,end,28).mode,'load')
})
