import test from 'node:test'
import assert from 'node:assert/strict'
import { Encoder } from '@garmin/fitsdk'
import { parseFile, csvData } from '../app/import'
import { dayRead, parseGarmin } from '../app/garmin'
import { asTime, readTime, clockStats, sleepReport, summarize, fitnessReport, exercises, movementWeek, sessionStats } from '../app/health'
import { combine, range, type Activity, type Data, type Day } from '../app/core'

const date='2026-12-19'
test('Midnight, opposite schedules, and local clocks with a DST change',()=>{
  const times=clockStats([1430,10,0,undefined])
  assert.equal(asTime(times.center),'00:00')
  assert.equal(asTime(-60),'23:00')
  assert.equal(Math.round(times.spread!),7)
  assert.equal(clockStats([0,720]).center,undefined)
  assert.equal(readTime('00:00'),0)
  assert.equal(readTime('24:00'),undefined)
  const night=dayRead({date:'2026-03-29', sleepStartTimestampGMT:'2026-03-28T22:30:00Z',
    sleepEndTimestampGMT:'2026-03-29T05:30:00Z', awakeSleepSeconds:1800})
  assert.deepEqual([night?.sleep,night?.sleepStart,night?.sleepEnd],[390,1410,450])
  assert.equal(dayRead({date,sleepStartTimestampLocal:'2026-12-19T00:00:00+01:00'})?.sleepStart,0)
})
test('Keep explicit signed skin deviation, ignore absolute temperatures, estimates and gaps',()=>{
  const d=parseGarmin({dailySleepDTO:{calendarDate:date,skinTempDeviationCelsius:-.31,
    sleepStartTimestampGMT:'2026-12-18T21:00:00Z',sleepEndTimestampGMT:'2026-12-19T05:45:00Z'}}).days[0]
  assert.equal(d.temp,-.31)
  assert.equal(d.sleep,undefined)
  assert.equal(dayRead({date,skinTemperature:35,bodyTemperature:37}),undefined)
  assert.equal(dayRead({date,skinTempDeviationCelsius:36.4}),undefined)
  assert.equal(dayRead({date,avgSkinTempDeviationCelsius:0})?.temp,0)
  const csv=csvData('Datum;Slaapstart;Slaapeinde;Huidtemperatuurafwijking;Intensieve minuten\n2026-12-19;00:00;07:00;-0,3;0')
  assert.deepEqual(csv.days[0],{date,sleepStart:0,sleepEnd:420,temp:-.3,tempManual:false,active:0})
  const m=summarize([undefined,0,.7,-.1])
  assert.equal(m.n,3)
  assert.equal(m.median,0)
})
test('Diary cohorts use matched values only and the wake date for the weekend',()=>{
  const days:Day[]=range('2026-12-20',7).map((date,i)=>({date,sleep:i===0?undefined:i===1?401:420,
    sleepEnd:i<5?390:435,journal:{rested:i===6?undefined:3,caffeine:i===2?undefined:i%2===0}}))
  const r=sleepReport(days,7)
  assert.equal(r.yes.duration.n,2)
  assert.equal(r.no.duration.n,3)
  assert.equal(r.yes.rested.n,2)
  assert.equal(r.reached.rested.n,4)
  assert.equal(r.shorter.rested.n,1)
  assert.equal(r.reached.battery.n,0)
  assert.equal(r.reached.hrv.mean,undefined)
  assert.equal(r.underSeven,1)
  assert.equal(r.goalReached,5)
  assert.equal(Math.round(r.weekendDiff!),45)
  assert.equal(sleepReport([],8).duration.mean,undefined)
})
const activity:Activity={name:'Halters',id:'g4',garminId:'4',date,clock:'10:00',sport:'Kracht',sec:2700,
  fitSets:[{name:'Squat',reps:8,kg:40}],sets:5,reps:32,
  lifts:[{name:'Squat',reps:10,kg:50},{name:'squat',reps:7,kg:60},{name:'Plank',reps:1}]}
test('Strength days deduplicate, a manual list supersedes FIT totals and cardio is kept separate',()=>{
  const data:Data={days:[{date,active:0}],acts:[activity,{...activity,id:'b',garminId:'5',clock:'14:30',lifts:undefined},
    {name:'Fitness',id:'c',date,clock:'17:00',sport:'Kracht',discipline:'Fitness',sec:1200},
    {name:'HIIT',id:'d',date:'2026-12-18',clock:'17:00',sport:'Overig',discipline:'HIIT',sec:1200},
    {...activity,date:'2026-12-20',id:'future'}]}
  const r=fitnessReport(data,date,7)
  assert.deepEqual([r.sessions.length,r.days,r.strength.length,r.sets,r.reps,r.volume.n,r.volume.kg],[4,1,2,4,26,3,1240])
  assert.equal(exercises(r.sessions)[0].entries[0].rows.length,2)
  assert.equal(movementWeek(data,date).minutes,0)
  assert.equal(movementWeek({days:[],acts:[]},date).minutes,undefined)
  assert.equal(sessionStats({...activity,lifts:[{name:'Bench',kg:40}]}).volume.kg,undefined)
  const garmin=parseGarmin([{activityId:4,activityType:{typeKey:'strength_training'},duration:2700,startTimeLocal:date+' 10:00:00',totalReps:100,totalSets:12}])
  assert.equal(garmin.acts[0].sets,12)
  assert.equal(combine(data,garmin).acts.find(a=>a.id==='g4')!.lifts!.length,3)
})
test('Round-trip journal, morning measurement, exercise, and thermometer without losing data on sync',async()=>{
  const data:Data={days:[{date,sleepStart:0,sleepEnd:451,temp:-.24,tempManual:true,
    journal:{caffeine:false,rested:4,note:'Rustige kamer'},thermometer:{time:'07:40',site:'Oor',celsius:36.7}}], acts:[activity]}
  const result=await parseFile(new File([JSON.stringify({cadans:1,data})],'backup.json'))
  assert.deepEqual(result,data)
  const next=combine(result,parseGarmin({calendarDate:date,skinTempDeviationCelsius:0,restingHeartRate:63}))
  assert.equal(next.days[0].journal?.caffeine,false)
  assert.equal(next.days[0].tempManual,false)
  assert.equal(next.days[0].thermometer?.celsius,36.7)
})
test('Garmin FIT strength files only count active sets, with real kg and repetitions',async()=>{
  const startTime=new Date('2026-12-19T09:00:00Z')
  const enc=new Encoder()
  const send=(o:object)=>enc.writeMesg(o as Parameters<Encoder['writeMesg']>[0])
  send({mesgNum:0,type:'activity',manufacturer:'garmin',timeCreated:startTime})
  send({mesgNum:225,setType:'active',startTime,weight:40.5,repetitions:8,category:['squat']})
  send({mesgNum:225,setType:'rest',startTime,repetitions:20,weight:85})
  send({mesgNum:18,startTime,timestamp:new Date(+startTime+1800000),sport:'training',subSport:'strengthTraining',totalTimerTime:1800})
  const data=await parseFile(new File([enc.close() as BlobPart],'original.fit'))
  assert.deepEqual(data.acts[0].fitSets,[{name:'Squat',reps:8,kg:40.5}])
  assert.equal(fitnessReport(data,date,7).volume.kg,324)
})
