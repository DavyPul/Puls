import test from 'node:test'
import assert from 'node:assert/strict'
import { parseFile, csvData } from '../app/import'
import { parseGarmin } from '../app/garmin'
import { demo, combine, daysFor, avg, shift } from '../app/core'
import { Encoder } from '@garmin/fitsdk'
import { zipSync } from 'fflate'
test('daily summaries, sleep, hrv, gaps', () => {
  const d = '2026-12-19'
  const day = parseGarmin({
    data: [
      {
        calendarDate: d,
        heartRate: { restingValue: 45 },
        bodyBattery: { latestValue: 81, chargedValue: 50 },
        stress: { avgLevel: 22 },
        calories: { burnedActive: 560 },
      },
    ],
  })
  const s = parseGarmin([
    {
      calendarDate: d,
      sleepTimeSeconds: 27720,
      sleepScores: { overall: { value: 83 } },
      deepSleepSeconds: 4800,
    },
  ])
  const h = parseGarmin({
    hrvSummaries: [{ calendarDate: d, lastNightAvg: 62, baseline: { balancedLow: 50, balancedUpper: 74 } }],
  })
  const full = combine(combine(day, s), h)
  assert.deepEqual(full.days, [
    {
      date: d,
      rest: 45,
      battery: 81,
      charged: 50,
      stress: 22,
      cal: 560,
      sleep: 462,
      score: 83,
      deep: 80,
      hrv: 62,
      hrvLow: 50,
      hrvHigh: 74,
    },
  ])
  assert.equal(avg(daysFor(full, d, 28).map((d) => d.rest)), 45)
  assert.equal(shift('2026-03-29', 1), '2026-03-30')
})
const csv =
  'Activiteittype,Datum,Titel,Afstand,Tijd,Gem. HS,Totale stijging,Calorieën\nFietsen,2026-12-17 08:14:00,"Rondje, met klim","72,40",02:26:52,142,540,"1.675"'
test('Connect NL/EN CSV, duplicated activity from API', () => {
  const act = csvData(csv)
  assert.deepEqual(
    [act.acts[0].km, act.acts[0].sec, act.acts[0].hr, act.acts[0].cal],
    [72.4, 8812, 142, 1675],
  )
  assert.equal(
    csvData(
      'Activity Type,Date,Title,Distance,Time,Avg HR\nCycling,2026-12-17 08:14:32,Ride,21.5,01:00:02.5,128',
    ).acts[0].km,
    21.5,
  )
  const api = parseGarmin([
    {
      activityId: 589,
      activityName: 'Ochtendrit',
      startTimeLocal: '2026-12-17 08:14:05',
      activityType: { typeKey: 'road_biking' },
      duration: 8812,
      distance: 72400,
      averageHR: 142,
    },
  ])
  const total = combine(act, api)
  assert.equal(total.acts.length, 1)
  assert.equal(total.acts[0].climb, 540)
  assert.equal(total.acts[0].garminId, '589')
  assert.equal(combine(total, act).acts.length, 1)
})
test('FIT and original download ZIP via Garmin SDK', async () => {
  const startTime = new Date('2026-12-17T07:14:00Z')
  const enc = new Encoder()
  enc.writeMesg({
    mesgNum: 0,
    type: 'activity',
    manufacturer: 'garmin',
    timeCreated: startTime,
  } as Parameters<Encoder['writeMesg']>[0])
  enc.writeMesg({ mesgNum: 20, timestamp: startTime, heartRate: 134, power: 175 } as Parameters<
    Encoder['writeMesg']
  >[0])
  enc.writeMesg({
    mesgNum: 20,
    timestamp: new Date(+startTime + 3000),
    heartRate: 142,
    power: 181,
  } as Parameters<Encoder['writeMesg']>[0])
  enc.writeMesg({
    mesgNum: 18,
    startTime,
    timestamp: new Date(+startTime + 8812000),
    sport: 'cycling',
    totalTimerTime: 8812,
    totalDistance: 72400,
    avgPower: 178,
    totalAscent: 540,
  } as Parameters<Encoder['writeMesg']>[0])
  const bytes = enc.close()
  const f = await parseFile(new File([zipSync({ 'activity.fit': bytes }) as BlobPart], 'original.zip'))
  assert.equal(f.acts[0].km, 72.4)
  assert.equal(f.acts[0].sport, 'Fietsen')
  assert.equal(f.acts[0].points?.[1].hr, 142)
  const a = combine(csvData(csv), f)
  assert.equal(a.acts.length, 1)
  assert.equal(a.acts[0].points?.length, 2)
})
test('backup preserves measurements, cannot include device key', async () => {
  const data = demo('2026-12-19')
  const back = await parseFile(new File([JSON.stringify({ cadans: 1, data })], 'test.json'))
  assert.equal(back.days.length, 191)
  assert.equal(back.acts.length, data.acts.length)
  assert.equal(back.days.at(-1)?.battery, 82)
})
test('daily curves keep gaps and correctly aggregate 10 minute slots', () => {
  const date = '2026-12-19',
    t0 = Date.parse('2026-12-18T23:00:00Z')
  const a = parseGarmin({
    calendarDate: date,
    startTimestampGMT: t0,
    heartRateValues: [
      [t0, 58],
      [t0 + 120000, 62],
      [t0 + 600000, null],
    ],
  })
  const b = parseGarmin([
    {
      date,
      startTimestampGMT: t0,
      bodyBatteryValuesArray: [
        [t0, 'MEASURED', 71],
        [t0 + 120000, 'MEASURED', 73],
      ],
    },
  ])
  const d = combine(a, b).days[0]
  assert.equal(d.pulse?.[0], 60)
  assert.equal(d.pulse?.[1], null)
  assert.equal(d.energy?.[0], 72)
})
