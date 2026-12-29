import test from 'node:test'
import assert from 'node:assert/strict'
import { Encoder } from '@garmin/fitsdk'
import { zipSync } from 'fflate'
import { combine, demo, type Day } from '../app/core'
import { dayRead, parseGarmin } from '../app/garmin'
import { parseFile } from '../app/import'
import { backupSchema } from '../app/records'
import { fitNight, localStamp, minuteMs, normalizeNight, stageMinutes } from '../app/sleep-timeline'

const date = '2026-12-25'
const start = Date.parse('2026-12-24T22:30:00Z')
const at = (min:number) => start + min*minuteMs
const level = (from:number,to:number,activityLevel:unknown) => ({
  startGMT:at(from), endGMT:at(to), activityLevel
})
const sample = {
  dailySleepDTO:{calendarDate:date, sleepStartTimestampGMT:start, sleepEndTimestampGMT:at(450)},
  sleepLevels:[level(0,40,1),level(40,100,0),level(100,101,3),level(101,121,2),level(121,450,1)]
}

test('Garmin Connect levels cross midnight, keep short awakenings and use the morning date',()=>{
  const d = parseGarmin(sample).days[0]
  assert.deepEqual([d.date,d.sleepStart,d.sleepEnd,d.sleep,d.awake,d.rem,d.light,d.deep],
    [date,1410,420,449,1,20,369,60])
  assert.deepEqual(d.sleepTimeline!.segments.map(s=>s.stage),['light','deep','awake','rem','light'])
  assert.equal(dayRead({...sample.dailySleepDTO,calendarDate:'2026-12-24',sleepLevels:sample.sleepLevels})?.sleepTimeline,undefined)
})

test('Duration and movement data alone never create a timeline',()=>{
  const day = dayRead({calendarDate:date,sleepTimeSeconds:25800,awakeCount:4,awakeSleepSeconds:480,
    deepSleepSeconds:3600,sleepMovement:sample.sleepLevels})!
  assert.equal(day.sleepTimeline,undefined)
  assert.equal(dayRead({calendarDate:date,awakeCount:0})?.awakeCount,0)
  assert.equal(dayRead({calendarDate:date,awakeCount:-1}),undefined)
})

test('Import sorts stages, clips buffer periods, keeps gaps and merges neighbouring awake intervals',()=>{
  const d=dayRead({...sample,sleepLevels:[
    level(23,28,3),level(22,23,3),level(22,23,3),level(12,21,1),level(28,450,2),level(450,480,3),
    level(-40,0,3),level(0,8,0),level(8,12,-1),level(9,8,1)
  ]})!
  assert.deepEqual(d.sleepTimeline!.segments.map(p=>[p.stage,(p.end-p.start)/minuteMs]),
    [['deep',8],['unknown',4],['light',9],['unknown',1],['awake',6],['rem',422]])
  assert.equal(d.sleep,undefined)
  assert.equal(dayRead({...sample,sleepLevels:[level(0,20,1),level(15,21,2)]})!.sleepTimeline,undefined)
  assert.equal(normalizeNight([{stage:'awake',start,end:at(1510)}]),undefined)
  assert.equal(dayRead({calendarDate:date,sleepLevels:[level(0,450,99)]}),undefined)
})

test('Historic Garmin JSON, epoch seconds and explicit offsets outside Brussels',()=>{
  const row=dayRead({dailySleepDTO:{calendarDate:date,
    sleepStartTimestampGMT:start/1000,sleepStartTimestampLocal:'2026-12-24T17:30:00',
    sleepEndTimestampGMT:at(450),sleepEndTimestampLocal:'2026-12-25T01:00:00'},
    sleepLevels:[{startGMT:'2026-12-24 22:30:00.0',endGMT:at(1)/1000,activityLevel:'1.0'},
      {startGMT:at(1),endGMT:at(450),activityLevel:'DEEP'}]})!
  assert.equal(row.sleepTimeline!.offsetMinutes,-300)
  assert.equal(row.sleep,450)
  const mapped=parseGarmin({sleeps:[{sleepLevelsMap:{
    deep:[{startTimeInSeconds:start/1000,endTimeInSeconds:at(30)/1000}],
    awake:[{startTimeInSeconds:at(30)/1000,endTimeInSeconds:at(30.5)/1000}],
    light:[{startTimeInSeconds:at(30.5)/1000,endTimeInSeconds:at(60)/1000}]}}]}).days[0]
  assert.deepEqual([mapped.date,mapped.deep,mapped.awake,mapped.sleep],[date,30,.5,59.5])
})

test('Clock changes never add or remove a measured hour',()=>{
  for (const [spring,lastHour] of [[true,4],[false,3]] as const) {
    const date=spring?'2026-03-29':'2026-10-25'
    const a=Date.parse(date+'T00:00:00Z'), b=a+120*minuteMs
    const day = dayRead({calendarDate:date,sleepStartTimestampGMT:a,sleepEndTimestampGMT:b,
      sleepStartTimestampLocal:a+(spring?1:2)*60*minuteMs,
      sleepEndTimestampLocal:b+(spring?2:1)*60*minuteMs,
      sleepLevels:[{startGMT:a,endGMT:b,activityLevel:1}]})!
    assert.equal(day.sleep,120)
    assert.equal(day.sleepEnd,lastHour*60)
    assert.equal(day.sleepTimeline!.offsetMinutes,undefined)
    assert.equal(localStamp(b).slice(11,16),'0'+lastHour+':00')
  }
})

test('A FIT sleep file in a wellness ZIP represents levels ending at each timestamp, never a workout',async()=>{
  const e=new Encoder()
  const write=(msg:object)=>e.writeMesg(msg as Parameters<Encoder['writeMesg']>[0])
  write({mesgNum:0,type:49,manufacturer:'garmin',timeCreated:new Date(start)})
  write({mesgNum:21,timestamp:new Date(start),eventType:'start'})
  for (const [min,sleepLevel] of [[30,'light'],[80,'deep'],[83,'awake'],[140,'rem'],[420,'light']] as const)
    write({mesgNum:275,timestamp:new Date(at(min)),sleepLevel})
  write({mesgNum:21,timestamp:new Date(at(420)),eventType:'stop'})
  const file=zipSync({'wellness/night.fit':e.close(),'readme.txt':new Uint8Array()})
  const result=await parseFile(new File([file as BlobPart],'wellness.zip'))
  assert.deepEqual(result.acts,[])
  const d=result.days[0]
  assert.equal(d.sleepTimeline!.source,'fit')
  assert.deepEqual([d.date,d.sleepStart,d.sleepEnd,d.sleep,d.deep,d.light,d.rem,d.awake],
    [date,1410,390,417,50,310,57,3])
  const afterSummary=combine(result,{days:[{date,sleep:415,score:91}],acts:[]})
  assert.equal(afterSummary.days[0].sleepTimeline,d.sleepTimeline)
  const saved=await parseFile(new File([JSON.stringify({cadans:1,data:afterSummary})],'Puls.json'))
  assert.deepEqual(saved,afterSummary)
})

test('FIT without a start event leaves the first level and night totals unknown',()=>{
  const d=fitNight([{timestamp:new Date(start),sleepLevel:'deep'},
    {timestamp:new Date(at(20)),sleepLevel:'awake'},
    {timestamp:new Date(at(110)),sleepLevel:'light'}],[])!
  assert.equal(d.sleepTimeline?.partialStart,true)
  assert.equal(d.sleepStart,undefined)
  assert.equal(d.sleep,undefined)
  assert.equal(d.sleepTimeline!.segments[0].stage,'awake')
  assert.equal(fitNight([{timestamp:new Date(start),sleepLevel:'deep'}],[]),undefined)
})

test('A diary entry survives a night with stages, and a damaged night is refused',()=>{
  const record=dayRead(sample)!
  const existing:Day={date,sleep:440,awake:2,journal:{rested:4},hrv:41}
  const data=combine({days:[record],acts:[]},{days:[existing],acts:[]})
  assert.deepEqual(data.days[0],{...record,...existing})
  assert.deepEqual(combine(data,{days:[existing],acts:[]}),data)
  const invalid=structuredClone(data)
  invalid.days[0].sleepTimeline!.segments[2].start+=60000
  assert.equal(backupSchema.safeParse(invalid).success,false)
  assert.equal(backupSchema.safeParse(data).success,true)
})

test('Every explicitly marked example night matches its stage totals and has its own date',()=>{
  const data=demo(date)
  for(const d of data.days) {
    const {segments,offsetMinutes} = d.sleepTimeline!
    const totals = stageMinutes(segments)
    assert.equal(totals.awake,d.awake)
    assert.equal(totals.light+totals.rem+totals.deep,d.sleep)
    assert.equal(localStamp(segments.at(-1)!.end,offsetMinutes).slice(0,10),d.date)
  }
})

test('An awake interval at a boundary is not reported as the time of falling asleep or waking up',()=>{
  const d=dayRead({...sample,sleepLevels:[level(0,8,3),level(8,440,1),level(440,450,3)]})!
  assert.equal(d.sleepStart,1418)
  assert.equal(d.sleepEnd,410)
  assert.equal(d.sleep,432)
})

test('Mapped timestamps and explicitly timed durations preserve sub-minute precision',()=>{
  const d=dayRead({calendarDate:date,sleepStages:{
    DEEP_SLEEP:[{startTimestampGMT:start,endTimestampGMT:at(40)}],
    AWAKE:[{startTimeGMT:at(40),durationInSeconds:90}],
    REM_SLEEP:[{startInSeconds:at(41.5)/1000,endInSeconds:at(60)/1000}]
  }})!
  assert.deepEqual(d.sleepTimeline!.segments.map(p=>p.stage),['deep','awake','rem'])
  assert.equal(dayRead({calendarDate:date,sleepStages:{light:[{durationInSeconds:3600}]}}),undefined)
  const partial=fitNight([{timestamp:new Date(start),sleepLevel:'deep'},
    {timestamp:new Date(at(20)),sleepLevel:'awake'},
    {timestamp:new Date(at(110)),sleepLevel:'light'}],[])!
  assert.equal(combine({days:[d],acts:[]},{days:[partial],acts:[]}).days[0].sleepTimeline,d.sleepTimeline)
})

