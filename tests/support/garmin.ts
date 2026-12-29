import { range, shift } from '../../app/core'
import { activityFile, run } from './fit'

// A believable stand-in for Garmin's personal API: the same addresses, the
// same nested shapes and the same limits, with invented but stable data.
export type FakeOptions = { today: string; from: string; key?: string; minutes?: number; token?: () => Response; illness?: string }
const wave = (date: string, k: number) => { const n = Date.parse(date) / 864e5; return Math.sin(n * k) }
const day = (d: string) => new Date(d + 'T12:00:00Z').getUTCDay()
const utc = (date: string, minutes: number) => new Date(Date.parse(date + 'T00:00:00Z') + (minutes - 60) * 60000).toISOString().slice(0, 19)
export type FakeActivity = { id: number; date: string; type: 'running' | 'cycling' | 'strength_training' | 'walking'; sec: number; km: number; hr: number; load: number; name: string; hour: number }

export function fakeGarmin(o: FakeOptions) {
  const key = o.key ?? 'fake-garmin-key-0001', calls: string[] = []
  const minutes = o.minutes ?? 960
  const known = (d: string) => d >= o.from && d <= o.today
  const acts: FakeActivity[] = range(o.today, Math.max(1, Math.round((Date.parse(o.today) - Date.parse(o.from)) / 864e5) + 1)).flatMap((date): FakeActivity[] => {
    if (date < o.from || date === o.today) return []
    const w = day(date), id = Math.round(Date.parse(date) / 1e5)
    const pace = 330 + 12 * wave(date, 0.9)
    if (w === 0) { const km = 14 + 2 * wave(date, 0.3); return [{ id, date, type: 'running', km, sec: Math.round(km * (pace + 15)), hr: 142, load: 120, name: 'Lange duurloop', hour: 9 }] }
    if (w === 2) return [{ id, date, type: 'running', km: 9, sec: Math.round(9 * (pace - 35)), hr: 158, load: 105, name: 'Tempoloop', hour: 18 }]
    if (w === 4) return [{ id, date, type: 'cycling', km: 42 + 6 * wave(date, 0.5), sec: 5400, hr: 132, load: 88, name: 'Rit langs de fruitgaarden', hour: 17 }]
    if (w === 5) return [{ id, date, type: 'strength_training', km: 0, sec: 2600, hr: 108, load: 30, name: 'Kracht', hour: 18 }]
    if (w === 6) return [{ id, date, type: 'running', km: 7, sec: Math.round(7 * (pace + 20)), hr: 138, load: 55, name: 'Rustige loop', hour: 10 }]
    return []
  })
  const sick = (d: string) => !!o.illness && d >= o.illness
  const night = (date: string) => {
    const asleep = Math.round(455 + 28 * wave(date, 1.7)), deep = Math.round(asleep * 0.19), rem = Math.round(asleep * 0.22), awake = Math.round(18 + 7 * wave(date, 2.3)), end = 405 + Math.round(12 * wave(date, 1.1)) + ([0, 6].includes(day(date)) ? 45 : 0)
    return { calendarDate: date, sleepTimeSeconds: asleep * 60, deepSleepSeconds: deep * 60, remSleepSeconds: rem * 60, lightSleepSeconds: (asleep - deep - rem) * 60, awakeSleepSeconds: awake * 60, awakeCount: 3,
      sleepStartTimestampGMT: utc(date, end - asleep - awake), sleepEndTimestampGMT: utc(date, end), sleepStartTimestampLocal: utc(date, end - asleep - awake + 60), sleepEndTimestampLocal: utc(date, end + 60),
      averageRespirationValue: 14 + 0.3 * wave(date, 0.7) + (sick(date) ? 1.6 : 0), averageSpO2Value: 96, lowestSpO2Value: 90, avgSleepStress: 15 + Math.round(3 * wave(date, 1.3)), avgHeartRate: 50 + (sick(date) ? 7 : 0), sleepScores: { overall: { value: Math.round(80 + 8 * wave(date, 1.7)) } },
      avgSkinTempDeviationC: 0.1 * wave(date, 1.9) + (sick(date) ? 0.9 : 0), sleepNeed: { actual: 470 }, nextSleepNeed: { actual: 480, recommendedBedtimeStartMins: -100, recommendedBedtimeEndMins: -70 } }
  }
  const summary = (date: string, nested: boolean) => {
    const rest = Math.round(48 + 1.5 * wave(date, 0.8)) + (sick(date) ? 7 : 0), steps = date === o.today ? Math.round(6 * minutes) : Math.round(9200 + 2600 * wave(date, 2.1)), stress = Math.round(27 + 6 * wave(date, 1.4))
    const wake = Math.round(88 + 6 * wave(date, 1.7)) - (sick(date) ? 30 : 0)
    if (nested) return { calendarDate: date, movement: { steps: { value: steps, goal: 10000 }, floorsAscended: { value: 9 } }, heartRate: { restingValue: rest, minValue: rest - 4, maxValue: 152 }, intensityMinutes: { moderate: 22, vigorous: 9 },
      stress: { avgLevel: stress, restDurationInMillis: 30000000, lowStressDurationInMillis: 14000000, mediumStressDurationInMillis: 6000000, highStressDurationInMillis: 1500000 }, bodyBattery: { atWakeTimeValue: wake, chargedValue: 60, drainedValue: 58, endOfDayValue: 34 },
      calories: { burnedTotal: 2600, burnedActive: 700, burnedResting: 1900 }, respiration: { avgValue: 14 } }
    return { calendarDate: date, totalSteps: steps, restingHeartRate: rest, minHeartRate: rest - 4, maxHeartRate: 148, averageStressLevel: stress, activeKilocalories: 420, moderateIntensityMinutes: 12, vigorousIntensityMinutes: 4,
      bodyBatteryAtWakeTime: wake, bodyBatteryMostRecentValue: Math.max(8, Math.round(wake - (minutes - 405) / 14)), bodyBatteryChargedValue: 58, bodyBatteryDrainedValue: 34 }
  }
  const battery = (date: string) => {
    const wake = Number(summary(date, false).bodyBatteryAtWakeTime), until = date === o.today ? minutes : 1430, values: [number, string, number][] = []
    for (let m = 0; m <= until; m += 10) values.push([Date.parse(utc(date, m) + 'Z'), 'MEASURED', Math.round(m < 405 ? wake - 55 + (55 * m) / 405 : Math.max(8, wake - (m - 405) / 14))])
    const list = acts.filter(a => a.date === date)
    return { date, charged: 58, drained: 55, bodyBatteryValuesArray: values, bodyBatteryActivityEvent: [{ eventType: 'SLEEP', eventStartTimeGmt: utc(date, -40), durationInMilliseconds: 27000000, bodyBatteryImpact: 55 },
      ...list.map(a => ({ eventType: 'ACTIVITY', eventStartTimeGmt: utc(date, a.hour * 60), durationInMilliseconds: a.sec * 1000, bodyBatteryImpact: -Math.round(a.load / 7), activityId: a.id, activityName: a.name }))] }
  }
  const listed = (a: FakeActivity) => ({ activityId: a.id, activityName: a.name, startTimeLocal: a.date + ' ' + String(a.hour).padStart(2, '0') + ':05:00', startTimeGMT: utc(a.date, a.hour * 60 + 5).replace('T', ' '), activityType: { typeKey: a.type },
    duration: a.sec, movingDuration: a.sec, distance: a.km * 1000 || undefined, averageHR: a.hr, maxHR: a.hr + 22, calories: a.sec * 0.2, elevationGain: a.km * 6, averageRunningCadenceInStepsPerMinute: a.type === 'running' ? 168 : undefined,
    fastestSplit_1000: a.type === 'running' ? Math.round((a.sec / a.km) * 0.9) : undefined, fastestSplit_5000: a.type === 'running' && a.km > 5 ? Math.round((a.sec / a.km) * 5 * 0.96) : undefined, fastestSplit_10000: a.type === 'running' && a.km > 10 ? Math.round((a.sec / a.km) * 10 * 0.98) : undefined,
    hrTimeInZone_1: a.sec * 0.1, hrTimeInZone_2: a.sec * 0.6, hrTimeInZone_3: a.sec * 0.15, hrTimeInZone_4: a.sec * 0.12, hrTimeInZone_5: a.sec * 0.03, locationName: 'Testdorp', parentId: null })
  const file = (a: FakeActivity) => {
    const pace = a.km ? a.sec / a.km : 300
    return activityFile({ start: Date.parse(utc(a.date, a.hour * 60 + 5) + 'Z'), sport: a.type === 'cycling' ? 'cycling' : 'running', load: a.load, vo2: a.type === 'running' ? 49.5 : undefined, recovery: a.load * 14,
      points: run(a.sec, { pace, every: a.sec > 4000 ? 2 : 1, hr: t => Math.min(a.hr + 20, 105 + (a.hr - 105) * Math.min(1, t / 300) + 5 * Math.sin(t / 200) + (4 * t) / a.sec), power: a.type === 'cycling' ? t => 175 + 45 * Math.sin(t / 240) : undefined }), laps: a.km ? Math.floor(a.km) : 0 })
  }
  const json = (v: unknown) => Response.json(v)
  const span = (a: string | null, b: string | null, limit: number) => {
    if (!a || !b || a > b || (Date.parse(b) - Date.parse(a)) / 864e5 >= limit) return
    return range(b, Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1).filter(known)
  }
  const token = o.token ?? (() => new Response('x.' + btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 86400 })) + '.fake-signature'))
  async function fetch(input: string | URL | Request, init: RequestInit = {}): Promise<Response> {
    const url = new URL(String(input)), auth = new Headers(init.headers).get('authorization'), p = url.pathname, q = url.searchParams
    calls.push((init.method ?? 'GET') + ' ' + p + url.search)
    if (init.method === 'POST' && p.endsWith('/token')) return auth === 'ApiKey ' + key ? token() : new Response(null, { status: 401 })
    if (!auth?.startsWith('Bearer x.')) return new Response(null, { status: 401 })
    const bad = new Response(null, { status: 400 })
    let m: RegExpMatchArray | null
    if (p.endsWith('/usersummary/daily')) return known(q.get('calendarDate')!) ? json(summary(q.get('calendarDate')!, false)) : new Response(null, { status: 204 })
    if (p.endsWith('/v2/dailysummaries')) { const d = span(q.get('startDate'), q.get('endDate'), 28); return d ? json({ data: d.map(x => summary(x, true)) }) : bad }
    if (p.endsWith('/dailySleepSummariesByDate')) { const d = span(q.get('startDate'), q.get('endDate'), 31); return d ? json(d.map(night)) : bad }
    if (p.endsWith('/dailySleep')) return known(q.get('date')!) ? json(night(q.get('date')!)) : new Response(null, { status: 404 })
    if (p.includes('/bodyBattery/reports/daily')) { const d = span(q.get('startDate'), q.get('endDate'), 31); return d ? json(d.map(battery)) : bad }
    const hrv = (d: string) => ({ calendarDate: d, lastNightAvg: Math.round(62 + 5 * wave(d, 1.2)) - (sick(d) ? 20 : 0), weeklyAvg: 61, status: 'BALANCED', baseline: { balancedLow: 54, balancedUpper: 70 } })
    if ((m = p.match(/\/hrv-service\/hrv\/daily\/([\d-]+)\/([\d-]+)$/))) { const d = span(m[1], m[2], 28); return d ? json({ hrvSummaries: d.map(hrv) }) : bad }
    if ((m = p.match(/\/hrv-service\/hrv\/([\d-]+)$/))) return known(m[1]) ? json({ hrvSummary: hrv(m[1]), hrvReadings: [] }) : new Response(null, { status: 204 })
    if (p.includes('/weight-service/weight/all/')) return bad
    if ((m = p.match(/\/weight\/range\/([\d-]+)\/([\d-]+)$/))) { const d = span(m[1], m[2], 90); return d ? json({ dailyWeightSummaries: d.filter(x => day(x) === 1).map(x => ({ summaryDate: x, latestWeight: { weight: 78500 + 400 * wave(x, 0.05), bodyFat: 17.5 } })) }) : bad }
    if ((m = p.match(/\/maxmet\/daily\/([\d-]+)\/([\d-]+)$/))) return json(range(m[2], 1).filter(known).map(d => ({ calendarDate: d, generic: { vo2MaxPreciseValue: 49.5 } })))
    if ((m = p.match(/\/stats\/steps\/daily\/([\d-]+)\/([\d-]+)$/))) { const d = span(m[1], m[2], 28); return d ? json(d.map(x => ({ calendarDate: x, totalSteps: summary(x, false).totalSteps }))) : bad }
    if (p.endsWith('/dailyHeartRate')) { const d = q.get('date')!; return json({ calendarDate: d, heartRateValues: Array.from({ length: Math.floor((d === o.today ? minutes : 1430) / 10) }, (_, i) => [Date.parse(utc(d, i * 10) + 'Z'), i < 40 ? 50 : 68 + Math.round(12 * Math.sin(i / 5))]) }) }
    if (p.endsWith('/activities/search/activities')) {
      const from = q.get('startDate'), to = q.get('endDate'), start = Number(q.get('start') ?? 0)
      return json(acts.filter(a => (!from || a.date >= from) && (!to || a.date <= to)).sort((a, b) => b.date.localeCompare(a.date)).slice(start, start + Number(q.get('limit') ?? 20)).map(listed))
    }
    if ((m = p.match(/\/download-service\/files\/activity\/(\d+)$/))) { const a = acts.find(x => x.id === Number(m![1])); return a && a.km ? new Response(file(a) as Uint8Array<ArrayBuffer>) : new Response(null, { status: 404 }) }
    if (p.endsWith('/heartRateZones/v2')) return json([{ sport: 'RUNNING', zone1Floor: 98, zone2Floor: 118, zone3Floor: 138, zone4Floor: 157, zone5Floor: 172, maxHeartRateUsed: 188, restingHeartRateUsed: 48, lactateThresholdHeartRateUsed: 169 }])
    if (p.includes('/fitnessage/')) return json({ fitnessAge: 36.5, achievableFitnessAge: 34 })
    return new Response(null, { status: 204 })
  }
  return { fetch, calls, acts, key, tokens: () => calls.filter(c => c.startsWith('POST')).length, first: o.from, last: shift(o.today, -1) }
}
