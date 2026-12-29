import test from 'node:test'
import assert from 'node:assert/strict'
import { combine, type Activity } from '../app/core'
import { activityRead, dayRead } from '../app/garmin'
import { sessionStats } from '../app/health'
import { withRecording } from '../client/puls'

const date='2026-12-24'
const run:Activity={id:'run',name:'Avondloop',sport:'Hardlopen',date,clock:'18:00',km:8.4,sec:2520}

test('Een eigen lijst met sets gaat voor op de telling van het horloge',()=>{
  const lift={name:'Squat',kg:70,reps:8}
  const lifts=[lift,{...lift,name:'squat '},{...lift,kg:65},{...lift,reps:6},{name:'Plank'}]
  const a:Activity={...run,sport:'Kracht',lifts,fitSets:[lift],sets:99}
  assert.equal(sessionStats(a).sets,5)
  assert.equal(sessionStats(a).volume.kg,2060)
})
test('Een langzame FIT-download behoudt nieuwe favorieten, notities en aangepaste sets',()=>{
  const a={...run,favorite:true,note:'Pas aangepast',lifts:[{name:'Roeien',kg:25}],rpe:6,zones:[50,0,0,0,0]}
  const file={...run,id:'fit',name:'Oud',points:[{sec:10,hr:155}],fitSets:[{name:'Squat'}],zones:[0,20,0,0,0]}
  const updated=withRecording(a,file)
  assert.deepEqual(updated,{...a,points:file.points,fitSets:file.fitSets})
  assert.equal(withRecording({...a,sec:0},file).sec,2520)
  assert.deepEqual(withRecording(updated,{...file,points:[],fitSets:[]}),updated)
})
test('Een verplaatste training houdt geen oude sleutel vast bij een import in dezelfde minuut',()=>{
  const a={...run,garminId:'27'}
  const data=combine({days:[],acts:[a]},{days:[],acts:[{...a,clock:'19:00'},{...run,id:'new'}]})
  assert.deepEqual(data.acts.map(a=>[a.id,a.clock]),[['run','19:00'],['new','18:00']])
})
test('Een activiteit in UTC krijgt de Belgische dag en klok, ook rond middernacht',()=>{
  const sample={duration:600,activityId:66}
  for(const [stamp,day,time] of [
    ['2026-12-23 23:40:00','2026-12-24','00:40'],
    ['2026-07-12T22:30:00Z','2026-07-13','00:30'],
    ['2026-03-29T01:10:00Z','2026-03-29','03:10'],
    ['2026-10-25T01:10:00Z','2026-10-25','02:10']
  ]){
    const row=activityRead({...sample,startTimeGMT:stamp})!
    assert.deepEqual([row.date,row.clock],[day,time])
  }
  assert.equal(activityRead({...sample,startTimeGMT:'2026-02-30 11:00:00'}),undefined)
})
test('Expliciete lokale Garmin-tijd gaat voor UTC, ook bij een ontbrekende duur',()=>{
  const a=activityRead({startTimeLocal:'2026-12-23 23:40:00',startTimeGMT:'2026-12-23 23:40:00',duration:0,elapsedDuration:615})!
  assert.deepEqual([a.date,a.clock,a.sec],['2026-12-23','23:40',615])
  const ms=Date.parse('2026-12-23T23:40:00Z')
  assert.equal(activityRead({beginTimestamp:ms/1000,duration:20})?.clock,'00:40')
  assert.equal(activityRead({startTimeLocal:ms,duration:20})?.clock,'23:40')
})
test('Dagcurves mengen Unix-seconden en milliseconden zonder meetpunten te verschuiven',()=>{
  const midnight=Date.parse('2026-12-23T23:00:00Z')
  const d=dayRead({date,startTimestampGMT:midnight/1000,heartRateValues:[
    [midnight,70],[String(midnight/1000+1200),80],[midnight+1200000,90]
  ]})!
  assert.deepEqual(d.pulse?.slice(0,3),[70,null,85])
})


