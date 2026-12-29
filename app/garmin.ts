import {
  type Activity,
  type BatteryEvent,
  type Day,
  type Data,
  batteryEventKinds,
  combine,
  defined,
  typeOfSport,
  empty,
  iso,
} from './core'
import { timedSteps, stepCount, mergeIntervals, type StepInterval } from './steps'
import { discipline } from './sports'
import {
  localStamp, maxSegments, minuteMs, normalizeNight, validInstant, withNight,
  type SleepInterval, type SleepTimeline,
} from './sleep-timeline'
type Row = Record<string, unknown>
const objectFields = (value: unknown): Row =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {}
export const validDate = (s: string) =>
  /^\d{4}-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString().slice(0, 10) === s
export function num(x: unknown): number | undefined {
  if (x == null || (typeof x === 'string' && !x.trim()) || typeof x === 'boolean' || typeof x === 'object') return
  const n = Number(x)
  if (Number.isFinite(n)) return n
}
const pos = (n: unknown, max = 1e8) => {
  const a = num(n)
  return a != null && a >= 0 && a <= max ? a : undefined
}
const mm = (n: unknown) => {
  const seconds = pos(n, 86400)
  return seconds == null ? undefined : seconds / 60
}
export function deviation(v: unknown) {
  const value = num(v)
  return value != null && Math.abs(value) <= 10 ? value : undefined
}
export function countValue(v: unknown) {
  const value = pos(v, 100000)
  return value != null && Number.isInteger(value) && value > 0 ? value : undefined
}
function stamp(v: unknown) {
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}[T ]/.test(v))
    return Date.parse(/Z$|[+-]\d{2}:?\d{2}$/.test(v) ? v : v + 'Z')
  const n = num(v)
  if (n == null || n < 1e9) return NaN
  return n < 1e11 ? n * 1000 : n
}
// Garmin's local timestamps encode wall time. Use Brussels only as a fallback for UTC-only data.
function sleepClock(local: unknown, gmt: unknown) {
  const wall = typeof local === 'string' ? local.replace(/([+-]\d{2}:?\d{2})$/, '') : local
  const t = new Date(stamp(wall))
  if (Number.isFinite(+t)) return t.getUTCHours() * 60 + t.getUTCMinutes()
  const utc = new Date(stamp(gmt))
  if (!Number.isFinite(+utc)) return
  const [h,m] = utc.toLocaleTimeString('en-GB',{timeZone:'Europe/Brussels',hourCycle:'h23',hour:'2-digit',minute:'2-digit'}).split(':').map(Number)
  return h * 60 + m
}
export function dateFrom(v: unknown) {
  if (!v) return ''
  if (typeof v === 'number' || v instanceof Date) {
    const a = new Date(v)
    return Number.isFinite(+a) ? iso(a) : ''
  }
  return String(v).slice(0, 10)
}
const levelStage = ['deep','light','rem','awake'] as const
function garminNight(o: Row): SleepTimeline | undefined {
  const parts: SleepInterval[] = []
  function add(value:unknown, label?:string) {
    const row=objectFields(value)
    const level=label ?? row.activityLevel ?? row.stage ?? row.sleepLevel ?? row.stageType
    const code=num(level)
    const name=String(level).trim().toLowerCase().replace(/[_ -]?sleep$/,'')
    const stage=code!=null ? levelStage[code] : levelStage.find(s=>s===name)
    const start=stamp(row.startGMT ?? row.startGmt ?? row.startTimestampGMT ?? row.startTimeGMT ??
      row.startTimeInSeconds ?? row.StartTimeInSeconds ?? row.startInSeconds)
    const stop=row.endGMT ?? row.endGmt ?? row.endTimestampGMT ?? row.endTimeGMT ??
      row.endTimeInSeconds ?? row.EndTimeInSeconds ?? row.endInSeconds
    // A duration only locates a phase when paired with its own start instant.
    const length=pos(row.durationInSeconds,86400)
    const end=stop==null && length ? start+length*1000 : stamp(stop)
    parts.push({start,end,stage:stage ?? 'unknown'})
  }
  // Movement and heart-rate samples are not sleep levels.
  const levels = o.sleepLevels ?? o.sleepStages
  if (Array.isArray(levels) && levels.length) {
    if (levels.length > 2 * maxSegments) return
    for (const level of levels) add(level)
  } else {
    for(const [stage, periods] of Object.entries(objectFields(o.sleepLevelsMap ?? o.SleepLevelsMap ?? levels))) {
      if (!Array.isArray(periods)) continue
      if (parts.length + periods.length > 2 * maxSegments) return
      for(const period of periods) add(period,stage)
    }
  }
  if (!parts.length) return
  const start = stamp(o.sleepStartTimestampGMT ?? o.sleepStartTimestampGmt ?? o.startTimeInSeconds ?? o.StartTimeInSeconds)
  const end = stamp(o.sleepEndTimestampGMT ?? o.sleepEndTimestampGmt)
  const segments = normalizeNight(parts,validInstant(start)?start:undefined,validInstant(end)?end:undefined)
  if (!segments) return
  // Honour an explicit local clock outside Belgium. For a changing offset,
  // keep both original instants and let Brussels handle summer/winter time.
  const offsets = [[o.sleepStartTimestampLocal,start],[o.sleepEndTimestampLocal,end]] as const
  const minutes=offsets.map(([v,t])=>(stamp(typeof v==='string'?v.replace(/([+-]\d{2}:?\d{2})$/,''):v)-t)/minuteMs)
    .filter(n=>Number.isInteger(n) && n>=-720 && n<=840)
  const offset = minutes[0] ?? (num(o.startTimeOffsetInSeconds ?? o.StartTimeOffsetInSeconds) ?? NaN)/60
  const useOffset = Number.isInteger(offset) && offset>=-720 && offset<=840 && minutes.every(n=>n===offset)
  return {source:'garmin',segments,...(useOffset?{offsetMinutes:offset}:{})}
}
function summaryValue(o: Row) {
  for (const raw of [o.bodyBatteryMostRecentValue, objectFields(o.bodyBattery).latestValue]) {
    const value = pos(raw,100)
    if (value != null && value >= 1) return value
  }
}

// Only the current day's explicit latest value from a live summary endpoint
// has retrieval provenance. Files and end-of-day totals never acquire it.
export function liveBatterySummary(payload: unknown, date: string, receivedAt: number) {
  if (date !== localStamp(receivedAt).slice(0,10)) return
  for (const row of garminRows(payload)) {
    if (dateFrom(row.calendarDate ?? row.CalendarDate ?? row.date ?? row.summaryDate) !== date) continue
    const value = summaryValue(row)
    if (value != null) return { value, receivedAt }
  }
}

function latestEnergy(o:Row) {
  let batteryAt=0,battery:number|undefined
  const points=o.bodyBatteryValuesArray
  if(!Array.isArray(points))return
  for(const point of points) {
    if(!Array.isArray(point))continue
    const at=stamp(point[0]), v=pos(point.length>=3 ? point[2] : point[1],100)
    if(!v || !Number.isFinite(at) || at<1e12 || at<batteryAt || at>Date.now()+60000)continue
    if(typeof point[1]==='string' && /MISSING|INVALID|UNMEASUR|UNKNOWN|NO_DATA|OFF_BODY|NOT_WORN/i.test(point[1]))continue
    batteryAt=at
    battery=v
  }
  return battery!=null?{battery,batteryAt}:undefined
}
function series(o: Row, battery: boolean, stress = false) {
  const list = stress ? (o.stressValuesArray ?? o.stressLevelValuesArray) : battery ? o.bodyBatteryValuesArray : o.heartRateValues
  if (!Array.isArray(list) || !list.length) return
  const slots: number[][] = Array.from({ length: 144 }, () => [])
  // The API can mix epochs in seconds, milliseconds, and UTC strings.
  // Keep the relative millisecond offsets used in exported activity files too.
  const instant=(v:unknown)=>typeof v==='number' && v>=0 && v<1e9 ? v : stamp(v)
  const origin=instant(o.startTimestampGMT ?? o.startTimestampGmt)
  for (const point of list) {
    if (!Array.isArray(point) || (battery&&typeof point[1]==='string'&&/MISSING|INVALID|UNMEASUR|UNKNOWN|NO_DATA|OFF_BODY|NOT_WORN/i.test(point[1]))) continue
    const t = instant(point[0]),
      v = pos(battery ? (point.length>=3 ? point[2] : point[1]) : point[1], battery || stress ? 100 : 260)
    if (!Number.isFinite(t) || v == null || (!stress && !v) || (battery && t > Date.now()+60000)) continue
    let idx = Math.floor((t - origin) / 600000)
    if (!Number.isFinite(idx)) {
      const [h, m] = new Date(t)
        .toLocaleTimeString('en-GB', {
          timeZone: 'Europe/Brussels',
          hour12: false,
          hour: '2-digit',
          minute: '2-digit',
        })
        .split(':')
        .map(Number)
      idx = Math.floor((h * 60 + m) / 10)
    }
    if (slots[idx]) slots[idx].push(v)
  }
  if (!slots.some((x) => x.length)) return
  return slots.map((xs) => (xs.length ? Math.round(xs.reduce((a, b) => a + b) / xs.length) : null))
}
// Garmin attributes every charge and drain to a night, nap, workout, rest or stress.
function batteryEvents(o: Row): BatteryEvent[] | undefined {
  const list = o.bodyBatteryActivityEvent ?? objectFields(o.bodyBattery).activityEvents ?? o.bodyBatteryActivityEventList
  if (!Array.isArray(list)) return
  const events = list.flatMap(item => {
    const row = objectFields(item)
    const kind = batteryEventKinds.find(k => k === String(row.eventType).toUpperCase())
    const at = stamp(row.eventStartTimeGmt ?? row.eventStartTimeGMT)
    const impact = num(row.bodyBatteryImpact)
    const length = pos(row.durationInMilliseconds ?? row.durationInMillis, 86400000)
    if (!kind || !validInstant(at) || impact == null || Math.abs(impact) > 100 || length == null) return []
    const name = typeof row.activityName === 'string' && row.activityName.trim() ? row.activityName.trim().slice(0, 180) : undefined
    const activity = row.activityId && /^\d+$/.test(String(row.activityId)) ? String(row.activityId) : undefined
    return [defined({ kind, at, min: Math.round(length / 60000), impact: Math.round(impact), name, activity }) as BatteryEvent]
  }).sort((a, b) => a.at - b.at).slice(-60)
  return events.length ? events : undefined
}
const clockMinutes = (v: unknown) => {
  const n = num(v)
  return n == null || Math.abs(n) > 2880 ? undefined : ((Math.round(n) % 1440) + 1440) % 1440
}
const millis = (v: unknown) => {
  const n = pos(v, 86400000)
  return n == null ? undefined : n / 60000
}
// Weights arrive in grams, although the published schema says kilograms.
const mass = (v: unknown, lowest: number, highest: number) => {
  const n = pos(v, 1000000)
  if (!n) return
  const kg = n >= 1000 ? n / 1000 : n
  return kg >= lowest && kg <= highest ? Math.round(kg * 100) / 100 : undefined
}
function maxOxygen(row: Row) {
  return pos(row.vo2MaxPreciseValue, 120) || pos(row.vo2MaxValue, 120) || undefined
}
export function dayRead(r: Row): Day | undefined {
  const bike = objectFields(r.cycling), generic = objectFields(r.generic)
  const o = { ...r, ...objectFields(r.dailySleepDTO), ...objectFields(r.hrvSummary) },
    timeline = garminNight(o),
    date = dateFrom(o.calendarDate || o.CalendarDate || o.date || o.sleepDate || o.summaryDate || bike.calendarDate || generic.calendarDate ||
      (timeline && localStamp(timeline.segments.at(-1)!.end, timeline.offsetMinutes)))
  if (!validDate(date)) return
  const b = objectFields(o.bodyBattery),
    hr = objectFields(o.heartRate),
    stepFields = objectFields(o.steps),
    score = objectFields(objectFields(o.sleepScores).overall).value ?? objectFields(o.sleepScore).overallScore ?? o.overallSleepScore ?? o.sleepScore
  const temp = deviation(o.skinTempDeviationCelsius ?? o.avgSkinTempDeviationCelsius ?? o.avgSkinTempDeviationC ??
    o.skinTemperatureDeviationCelsius ?? o.skinTempDeviation ?? o.skinTemperatureDeviation)
  const sleepNeed = pos(o.sleepNeedMinutes ?? objectFields(o.sleepNeed).actual, 1440)
  const current=latestEnergy(o)
  const readings=Array.isArray(o.hrvReadings)?o.hrvReadings.flatMap(item=>{
    const row=objectFields(item)
    const at=stamp(row.readingTimeGMT??row.readingTimeGmt??row.timestampGMT),value=pos(row.hrvValue,600)
    return validInstant(at)&&value&&value>=1?[{at,value}]:[]
  }).sort((a,b)=>a.at-b.at).slice(-600):[]
  const weight=mass(o.weight,20,400)
  const muscle=mass(o.muscleMass,5,250)
  const meters=pos(o.totalDistanceMeters ?? objectFields(o.distance).totalMeters)
  // The second version of the daily summary nests every value in its own group.
  const move=objectFields(o.movement), kcal=objectFields(o.calories), effortMinutes=objectFields(o.intensityMinutes),
    stressFields=objectFields(o.stress), oxygenFields=objectFields(o.pulseOx), night=o.sleepTimeSeconds!=null,
    next=objectFields(o.nextSleepNeed), planned=pos(next.actual,1440)
  const moderate=mm(o.moderateIntensityMinutesInSeconds)??pos(o.moderateIntensityMinutes,1440)??pos(effortMinutes.moderate,1440)
  const vigorous=mm(o.vigorousIntensityMinutesInSeconds)??pos(o.vigorousIntensityMinutes,1440)??pos(effortMinutes.vigorous,1440)
  const hrvStatus=(['POOR','LOW','UNBALANCED','BALANCED'] as const).find(k=>k===o.status&&o.lastNightAvg!=null)
  const disruption=(['NONE','LOW','MEDIUM','HIGH'] as const).find(k=>k===o.breathingDisruptionSeverity)
  const d: Day = defined({
    date,
    batteryEvents:batteryEvents(o),
    hrvStatus,disruption,
    sleepStress:night?pos(o.avgSleepStress,100):undefined,
    nextNeed:planned!=null&&planned>=1?planned:undefined,
    bedFrom:clockMinutes(next.recommendedBedtimeStartMins),
    bedTo:clockMinutes(next.recommendedBedtimeEndMins),
    stressRest:mm(o.restStressDuration)??millis(stressFields.restDurationInMillis),
    stressLow:mm(o.lowStressDuration)??millis(stressFields.lowStressDurationInMillis),
    stressMid:mm(o.mediumStressDuration)??millis(stressFields.mediumStressDurationInMillis),
    batteryAt:current?.batteryAt,
    hrvReadings:readings.length?readings:undefined,
    dayOx:pos(o.averageSpO2??oxygenFields.avgValue,100)||undefined,lastOx:pos(o.latestSpO2??oxygenFields.latestValue,100)||undefined,
    weightKg:weight,
    muscleKg:muscle,
    bmi:pos(o.bmi,150)||undefined,fatPercent:pos(o.bodyFat,100)||undefined,bodyWater:pos(o.bodyWater,100)||undefined,
    distanceDay: meters==null?undefined:meters/1000,
    totalCal:pos(o.totalKilocalories??kcal.burnedTotal),restCal:pos(o.bmrKilocalories??kcal.burnedResting),
    floors:pos(o.floorsAscended??objectFields(move.floorsAscended).value),
    water:pos(o.valueInML??objectFields(o.hydration).consumedInMl),sweat:pos(o.sweatLossInML),
    oxygenLow:pos(o.lowestSpO2Value,100)||undefined,
    sleepHr:pos(o.avgSleepHeartRate??o.averageSleepHeartRate??(night?o.avgHeartRate:undefined),260)||undefined,
    moderate,vigorous,
    fitnessAge: pos(o.fitnessAge,130) && Number(o.fitnessAge)>=1 ? Number(o.fitnessAge):undefined,
    ageGoal: pos(o.achievableFitnessAge,130) && Number(o.achievableFitnessAge)>=1 ? Number(o.achievableFitnessAge):undefined,
    readiness: pos(o.trainingReadinessScore ?? objectFields(o.trainingReadiness).score,100),
    napMinutes: mm(o.napTimeSeconds ?? o.napDurationInSeconds ?? o.totalNapTimeSeconds),
    sleepNeed: sleepNeed != null && sleepNeed >= 1 ? sleepNeed : undefined,
    stressCurve: series(o,false,true),
    stressHigh: mm(o.highStressDurationInSeconds ?? o.highStressDuration) ?? millis(stressFields.highStressDurationInMillis),
    pulse: series(o, false),
    energy: series(o, true),
    steps: pos(
      o.totalSteps ??
        stepFields.totalSteps ??
        stepFields.total ??
        stepFields.value ??
        stepFields.stepCount ??
        objectFields(move.steps).value ??
        o.steps,
    ),
    rest: pos(hr.restingValue ?? o.restingHeartRate ?? o.restingHeartRateInBeatsPerMinute, 260) || undefined,
    high: pos(hr.maxValue ?? o.maxHeartRate, 270) || undefined,
    low: pos(hr.minValue ?? o.minHeartRate, 260) || undefined,
    stress: pos(objectFields(o.stress).avgLevel ?? o.averageStressLevel ?? o.avgStressLevel, 100),
    cal: pos(objectFields(o.calories).burnedActive ?? o.activeKilocalories ?? o.activeCalories),
    active: pos(effortMinutes.total ?? o.intensityMinutes) ?? (moderate!=null && vigorous!=null?moderate+2*vigorous:undefined),
    sleep: mm(o.sleepTimeSeconds ?? o.durationInSecondsAsleep) || undefined,
    deep: mm(o.deepSleepSeconds ?? o.deepSleepInSeconds),
    light: mm(o.lightSleepSeconds ?? o.lightSleepInSeconds),
    rem: mm(o.remSleepSeconds ?? o.remSleepInSeconds),
    awake: mm(o.awakeSleepSeconds ?? o.awakeDurationInSeconds),
    awakeCount: Number.isInteger(pos(o.awakeCount,1440)) ? Number(o.awakeCount) : undefined,
    ox: pos(o.averageSpO2Value ?? o.avgSleepSpO2, 100) || undefined,
    breath: pos(o.averageRespirationValue ?? o.avgSleepRespiration, 100) || undefined,
    temp,
    tempManual: temp != null ? false : undefined,
    sleepStart: sleepClock(o.sleepStartTimestampLocal, o.sleepStartTimestampGMT ?? o.sleepStartTimestampGmt),
    sleepEnd: sleepClock(o.sleepEndTimestampLocal, o.sleepEndTimestampGMT ?? o.sleepEndTimestampGmt),
    score: pos(score, 100),
    hrv: pos(o.lastNightAvg ?? o.avgOvernightHrv ?? o.avgOvernightHRV, 600) || undefined,
    hrvAvg: pos(o.weeklyAvg, 600) || undefined,
    hrvHigh: pos(objectFields(o.baseline).balancedUpper),
    hrvLow: pos(objectFields(o.baseline).balancedLow),
    wakeBattery:
      pos(b.atWakeTime ?? b.atWakeTimeValue ?? b.wakeTimeValue ?? o.bodyBatteryAtWakeTime, 100) || undefined,
    peakBattery: pos(b.highestValue ?? b.maxValue ?? o.bodyBatteryHighestValue, 100) || undefined,
    lowBattery: pos(b.lowestValue ?? b.minValue ?? o.bodyBatteryLowestValue, 100) || undefined,
    battery: current?.battery ?? summaryValue(o) ??
      (pos(b.endOfDayValue ?? o.bodyBatteryEndOfDayValue ?? o.bodyBattery, 100) || undefined),
    charged: pos(b.chargedValue ?? o.bodyBatteryChargedValue ?? o.charged),
    drained: pos(b.drainedValue ?? o.bodyBatteryDrainedValue ?? o.drained),
    vo2: r.cycling === true ? maxOxygen(r) : maxOxygen(bike),
    vo2General: maxOxygen(generic),
  })
  if (timeline && localStamp(timeline.segments.at(-1)!.end, timeline.offsetMinutes).slice(0,10) === date)
    return withNight(d,timeline)
  if (o.sleepStartTimestampGMT && o.sleepEndTimestampGMT && !d.sleep && d.awake != null && o.sleepTimeSeconds == null) {
    const span = (stamp(o.sleepEndTimestampGMT) - stamp(o.sleepStartTimestampGMT)) / 60000 - (d.awake || 0)
    if (span > 0 && span <= 1440) d.sleep = span
  }
  return Object.keys(d).length > 1 ? d : undefined
}
const brusselsTime = new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Brussels',
      year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
export function activityRead(r: Row, archive = false): Activity | undefined {
  const o = { ...r, ...objectFields(r.summaryDTO) }
  const local = o.startTimeLocal
  const gmt = o.startTimeGmt ?? o.startTimeGMT ?? o.beginTimestamp
  const t = local ?? gmt ?? o.startTime
  const sec = pos(o.duration) || pos(o.elapsedDuration) || pos(o.movingDuration)
  let date = dateFrom(t), clock = String(t).slice(11,16)
  if (typeof t==='string' && /^\d{4}-\d{2}-\d{2}/.test(t) && !validDate(date)) return
  if (local == null && (gmt != null || typeof t==='number' || /Z$|[+-]\d{2}:?\d{2}$/.test(String(t)))) {
    const ms = stamp(t)
    if (!Number.isFinite(ms)) return
    // Workers run in UTC. Match the local Belgian date used by the activity calendar.
    const fields = Object.fromEntries(brusselsTime.formatToParts(ms).map(x=>[x.type,x.value]))
    date=fields.year+'-'+fields.month+'-'+fields.day
    clock=fields.hour+':'+fields.minute
  } else if (typeof local==='number'&&Number.isFinite(stamp(local))) {
    const wall=new Date(stamp(local)).toISOString()
    date=wall.slice(0,10)
    clock=wall.slice(11,16)
  }
  if (!validDate(date) || (!sec && !o.activityId)) return
  const type = String(
    objectFields(o.activityType).typeKey ??
      objectFields(o.activityTypeDTO).typeKey ??
      objectFields(o.activityType).typeName ??
      o.activityType ??
      o.sportType ??
      o.sport ??
      '',
  )
  const sport = typeOfSport(type)
  const detail = discipline(type, sport)
  const change = num(o.bodyBatteryChange ?? o.differenceBodyBattery)
  const garminId = o.activityId && /^\d+$/.test(String(o.activityId)) ? String(o.activityId) : undefined
  const zones = Array.from(
    { length: 5 },
    (_, i) => pos(o['hrTimeInZone_' + (i + 1)] ?? o['hrTimeInZone' + (i + 1)]) || 0,
  )
  const c = archive ? 1000 : 1
  // Garmin already searched every recording for its fastest distances and best power.
  const seconds = (...names: string[]) => {
    const n = names.map(k => pos(o[k], 864000)).find(v => v)
    return n ? Math.round(n) : undefined
  }
  const runs = sport === 'Hardlopen' || sport === 'Wandelen'
  const best = defined({ 1: seconds('fastestSplit_1000'), 5: seconds('fastestSplit_5000'), 10: seconds('fastestSplit_10000'),
    21: seconds('fastestSplit_21098'), 42: seconds('fastestSplit_42195') })
  const watts = (n: number) => pos(o['maxAvgPower_' + n], 3000) || undefined
  const powerBest = defined({ 5: watts(5), 60: watts(60), 300: watts(300), 1200: watts(1200) ?? (pos(o.max20MinPower, 3000) || undefined), 3600: watts(3600) })
  const stride = pos(o.avgStrideLength, 400)
  const label = typeof o.trainingEffectLabel === 'string' && /^[A-Z_]{3,40}$/.test(o.trainingEffectLabel) && o.trainingEffectLabel !== 'UNKNOWN' ? o.trainingEffectLabel : undefined
  const steps = num(o.steps ?? o.totalSteps)
  const elapsed = pos(o.elapsedDuration)
  const localSecond = typeof local === 'string' && /^.{10}[T ]\d{2}:\d{2}:\d{2}/.test(local)
    ? Number(local.slice(17,19)) : new Date(stamp(gmt ?? local)).getUTCSeconds()
  // Only a measured walk/run contained within an hour can be assigned intact.
  const insideHour = elapsed && elapsed > 0 && elapsed / c + Number(clock.slice(3,5)) * 60 + localSecond <= 3600
  return defined({
    stepsInHour: (sport === 'Wandelen' || sport === 'Hardlopen') && insideHour && stepCount(steps) ? steps : undefined,
    startMs:gmt!=null&&Number.isFinite(stamp(gmt))?stamp(gmt):undefined,
    id: garminId ? 'g' + garminId : 'g' + date + clock + sport,
    date,
    clock: clock || '00:00',
    name: String(o.activityName || o.name || detail).slice(0, 180),
    sport,
    discipline: detail,
    sets: countValue(o.activeSets) ?? countValue(o.totalSets),
    reps: countValue(o.totalReps ?? o.totalRepetitions),
    load: pos(o.activityTrainingLoad ?? o.trainingLoad),
    spm: runs ? pos(o.averageRunningCadenceInStepsPerMinute ?? o.avgDoubleCadence, 300) || undefined : undefined,
    stride: runs && stride ? stride / 100 : undefined,
    contact: runs ? pos(o.avgGroundContactTime, 1000) || undefined : undefined,
    bounce: runs ? pos(o.avgVerticalOscillation, 40) || undefined : undefined,
    gradeSpeed: runs && pos(o.avgGradeAdjustedSpeed, 15) ? Number(o.avgGradeAdjustedSpeed) * 3.6 : undefined,
    breath: pos(o.avgRespirationRate, 100) || undefined,
    best: Object.keys(best).length ? best : undefined,
    powerBest: Object.keys(powerBest).length ? powerBest : undefined,
    vo2: pos(o.vO2MaxValue, 120) || undefined,
    effect: label,
    place: typeof o.locationName === 'string' && o.locationName.trim() ? o.locationName.trim().slice(0, 120) : undefined,
    record: o.isPR === true || o.pr === true ? true : undefined,
    aerobic: pos(o.aerobicTrainingEffect ?? o.trainingEffect, 5),
    anaerobic: pos(o.anaerobicTrainingEffect, 5),
    batteryChange: change != null && Math.abs(change) <= 100 ? change : undefined,
    parentId:
      o.parentId && /^[1-9]\d*$/.test(String(o.parentId)) && String(o.parentId) !== garminId
        ? String(o.parentId)
        : undefined,
    km: pos(o.distance) != null ? Number(o.distance) / (archive ? 100000 : 1000) : undefined,
    sec: Math.round((sec || 0) / c),
    climb: pos(o.elevationGain) != null ? Number(o.elevationGain) / (archive ? 100 : 1) : undefined,
    hr: pos(o.averageHR ?? o.avgHr ?? o.avgHR, 265) || undefined,
    maxHr: pos(o.maxHR ?? o.maxHr, 265) || undefined,
    rpm: pos(o.averageBikingCadenceInRevPerMinute ?? o.avgBikeCadence ?? o.avgCyclingCadenceInRevPerMinute),
    power: pos(o.avgPower ?? o.averagePower ?? o.avgPowerInWatts),
    np: pos(o.normPower ?? o.normalizedPower ?? o.normalizedPowerInWatts),
    cal: pos(o.calories) != null ? Number(o.calories) / (archive ? 4.184 : 1) : undefined,
    garminId,
    zones: zones.some((n) => n > 0) ? zones.map((n) => n / c) : undefined,
  })
}
export function garminRows(obj: unknown): Row[] {
  if (!obj || typeof obj !== 'object') return []
  if (Array.isArray(obj)) return obj.filter((x) => x && typeof x === 'object')
  const row = objectFields(obj)
  for (const k of [
    'data',
    'hrvSummaries',
    'dailySummaries',
    'dailySleepSummaries',
    'summarizedActivitiesExport',
    'activities',
    'activityList',
    'sleepSummaries',
    'sleeps',
    'userDailySummaries',
    'dailySummaryList',
    'dailySummary',
    'dailyWeightSummaries',
  ])
    if (row[k] && typeof row[k] === 'object') return garminRows(row[k])
  return [row]
}
// Garmin chart JSON uses UTC bounds. Epoch summaries include a duration
// and can explicitly supply the local offset at the start of the interval.
function hasStepTime(row: Row) {
  return (row.steps != null || row.stepCount != null) && row.totalSteps == null &&
    (row.startGMT != null || row.endGMT != null ||
      (row.startTimeInSeconds != null && row.durationInSeconds != null &&
        (!row.calendarDate || Number(row.durationInSeconds) <= 3600)))
}
function readInterval(row: Row) {
  const count = num(row.steps ?? row.stepCount)
  if (count == null) return
  const start = stamp(row.startGMT ?? row.startTimeInSeconds)
  const end = row.endGMT != null ? stamp(row.endGMT) : start + (num(row.durationInSeconds) ?? NaN) * 1000
  const zone = row.startTimeOffsetInSeconds == null ? undefined : (num(row.startTimeOffsetInSeconds) ?? NaN) / 60
  return timedSteps(start, end, count, zone)
}
export function parseGarmin(obj: unknown): Data {
  const days: Day[] = [],
    acts: Activity[] = []
  const intervals = new Map<string, StepInterval[]>()
  function collect(raw: unknown) {
    const sample = readInterval(objectFields(raw))
    if (!sample) return
    if (!intervals.has(sample.date)) intervals.set(sample.date, [])
    intervals.get(sample.date)!.push(sample.interval)
  }
  for (const row of garminRows(obj)) {
    if (hasStepTime(row) && !row.activityId && !row.startTimeLocal && !row.summaryDTO) {
      collect(row)
      continue
    }
    const blocks = row.stepIntervals ?? row.dailySummaryChart ?? row.epochs ??
      (Array.isArray(row.steps) ? row.steps : objectFields(row.steps).intervals)
    if (Array.isArray(blocks)) for (const block of blocks) collect(block)
    if (row.summarizedActivitiesExport) {
      for (const x of garminRows(row)) {
        const a = activityRead(x, true)
        if (a) acts.push(a)
      }
      continue
    }
    if (row.startTimeLocal || row.activityId || row.summaryDTO || row.beginTimestamp) {
      const a = activityRead(
        row,
        !!objectFields(obj).summarizedActivitiesExport ||
          (row.beginTimestamp != null && typeof row.startTimeLocal === 'number'),
      )
      if (a) {
        acts.push(a)
        continue
      }
    }
    // A weigh-in is dated by its own summary, never by the time it was uploaded.
    const weighing = objectFields(row.latestWeight)
    const d = dayRead(row.summaryDate && Object.keys(weighing).length ? { ...weighing, date: undefined, calendarDate: row.summaryDate } : row)
    if (d) days.push(d)
  }
  for (const [date, rows] of intervals) days.push({date, stepIntervals: mergeIntervals([], rows)})
  return combine(empty, { days, acts })
}

export type HeartZones = { sport:'DEFAULT'|'RUNNING'|'CYCLING'; max?:number; rest?:number; threshold?:number; floors:number[] }
// The athlete's own zones, exactly as configured in Garmin Connect.
export function parseZones(raw: unknown): HeartZones[] {
  return (Array.isArray(raw) ? raw : []).flatMap(item => {
    const row = objectFields(item)
    const sport = (['DEFAULT', 'RUNNING', 'CYCLING'] as const).find(k => k === row.sport)
    const floors = [1, 2, 3, 4, 5].map(i => pos(row['zone' + i + 'Floor'], 260) ?? 0)
    if (!sport || floors.some((v, i) => v < 30 || (i > 0 && v <= floors[i - 1]))) return []
    return [defined({ sport, floors, max: pos(row.maxHeartRateUsed, 260) || undefined,
      rest: pos(row.restingHeartRateUsed, 150) || undefined, threshold: pos(row.lactateThresholdHeartRateUsed, 260) || undefined }) as HeartZones]
  })
}
