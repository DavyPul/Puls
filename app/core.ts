import { batteryUpdate, type BatteryPoint, type BatterySummary } from './body-battery'
import { mergeChecks, mergeIntervals, type StepCheck, type StepInterval } from './steps'
import {lang,locale} from './locale'
import {demoCycling} from './demo-cycling'
import type { SleepTimeline } from './sleep-timeline'
export const sports = ['Fietsen', 'Hardlopen', 'Wandelen', 'Kracht', 'Zwemmen', 'Overig'] as const
export type Sport = (typeof sports)[number]
export const keys = [
  'battery', 'distanceDay','dayOx','lastOx','weightKg','bmi','fatPercent','muscleKg','bodyWater','totalCal','restCal','floors','water','sweat','moderate','vigorous','oxygenLow','sleepHr',
  'sleep',
  'hrv',
  'rest',
  'stress',
  'steps',
  'score',
  'deep',
  'light',
  'rem',
  'awake',
  'cal',
  'ox',
  'breath',
  'high',
  'low',
  'charged',
  'drained',
  'vo2',
  'active',
  'temp',
  'hrvAvg',
  'hrvLow',
  'hrvHigh',
  'vo2General',
] as const
export type Key = (typeof keys)[number]
export type Feeling = { energy: number; strength: number; legs: number; drive: number; note: string }
export const sites = ['Oor', 'Mond', 'Oksel', 'Voorhoofd', 'Rectaal', 'Anders'] as const
export type Thermometer = { celsius: number; site: (typeof sites)[number]; time: string }
export type SleepLog = { rested?: number; caffeine?: boolean; note?: string }
export type Lift = { name: string; reps?: number; kg?: number }
export const habitKeys = ['alcohol','work','meal','screen','outside','relax'] as const
export type Habit = typeof habitKeys[number]
export type Scale = { weightKg:number; bodyWater?:number; muscleKg?:number; fatPercent?:number; boneKg?:number; heightCm?:number; bmi?:number }
export type DailyExtras = {
  stepIntervals?: StepInterval[]
  stepChecks?: StepCheck[]
  scale?: Scale
  hrvReadings?: {at:number;value:number}[]
  batteryAt?: number
  batterySummary?: BatterySummary
  batterySample?: BatteryPoint
  batteryReadings?: BatteryPoint[]
  pulseReadings?: BatteryPoint[]
  stressReadings?: BatteryPoint[]
  // Server check times are distinct from the wearable's sample times.
  garminChecks?: {at:number;battery?:number;stress?:number;steps?:number}[]
  cirqa?: import('./device').Charge
  fitnessAge?: number
  ageGoal?: number
  recordedAge?: number
  fatPercent?: number
  readiness?: number
  sleepNeed?: number
  napMinutes?: number
  loggedNap?: number
  goalWake?: number
  habits?: Partial<Record<Habit, boolean>>
  stressCurve?: (number | null)[]
  stressHigh?: number
}
export type Day = DailyExtras & {labCheck?:number} & Partial<Record<Key, number>> & {
  date: string
  sleepStart?: number
  sleepEnd?: number
  sleepTimeline?: SleepTimeline
  awakeCount?: number
  journal?: SleepLog
  thermometer?: Thermometer
  tempManual?: boolean
  feeling?: Feeling
  wakeBattery?: number
  peakBattery?: number
  lowBattery?: number
  pulse?: (number | null)[]
  energy?: (number | null)[]
}
export type Sample = {
  sec: number
  gap?: boolean
  pauseUntil?: number
  hr?: number
  alt?: number
  power?: number
  speed?: number
  rpm?: number
  x?: number
  y?: number
}
export type ClimbLabel={name:string;path:{x:number;y:number}[]}
export const deferred=Symbol("saved-track")
export type Activity = {
  [deferred]?:true|Blob
  labClimbs?:Record<string,ClimbLabel>
  stepsInHour?:number
  startMs?:number
  weather?:{temp?:number;wind?:number;direction?:number;condition?:string}
  id: string
  date: string
  clock: string
  sport: Sport
  discipline?: string
  rpe?: number
  muscleRpe?: number
  load?: number
  aerobic?: number
  anaerobic?: number
  batteryChange?: number
  parentId?: string
  name: string
  km?: number
  sec: number
  climb?: number
  hr?: number
  maxHr?: number
  power?: number
  np?: number
  rpm?: number
  cal?: number
  zones?: number[]
  points?: Sample[]
  cirqa?: import('./device').Charge
  hrLimits?: number[]
  detailState?: 'done'|'no-gps'|'unavailable'|'failed'
  retryAt?: number
  recorded?: boolean
  garminId?: string
  note?: string
  sets?: number
  reps?: number
  fitSets?: Lift[]
  lifts?: Lift[]
  favorite?: boolean
}
export type Data = { days: Day[]; acts: Activity[] }
export type Pref = {
  name: string
  steps: number
  km: number
  mins: number
  sleep: number
  times: number
  ftp?: number
  weight?: number
}
export const initial: Pref = { name: 'Athlete', steps: 10000, km: 50, mins: 150, sleep: 8, times: 3 }
export const empty: Data = { days: [], acts: [] }
export const pad = (n: number) => String(n).padStart(2, '0')
export function iso(d: Date) {
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
}
export const dt = (s: string) => new Date(s + 'T12:00:00')
export function shift(s: string, n: number) {
  const d = dt(s)
  d.setDate(d.getDate() + n)
  return iso(d)
}
export const range = (end: string, n: number) => Array.from({ length: n }, (_, i) => shift(end, i - n + 1))
export const monday = (s: string) => shift(s, -((dt(s).getDay() + 6) % 7))
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
export function label(s: string, kind = 'short') {
  const date = dt(s)
  return kind === 'day'
    ? date.toLocaleDateString(locale,{weekday:'short'}).replace('.','').slice(0,lang==='nl'?2:3)
    : cap(
        date.toLocaleDateString(
          locale,
          kind === 'long'
            ? { day: 'numeric', month: 'long', weekday: 'long' }
            : kind === 'full'
              ? { day: 'numeric', month: 'short', year: 'numeric' }
              : { day: 'numeric', month: 'short' },
        ),
      ).replace('.', '')
}
export const number = (n?: number, p = 0) =>
  n == null || !Number.isFinite(n)
    ? '–'
    : n.toLocaleString(lang==='nl'?'nl-NL':locale, { minimumFractionDigits: p, maximumFractionDigits: p })
export const sum = (xs: (number | undefined)[]) => xs.reduce<number>((s, x) => s + (x || 0), 0)
export const values = (xs: (number | undefined)[]) =>
  xs.filter((x): x is number => x != null && Number.isFinite(x))
export function avg(xs: (number | undefined)[]) {
  const a = values(xs)
  return a.length ? sum(a) / a.length : undefined
}
export const dur = (sec?: number, exact = false) => {
  if (sec == null) return '–'
  const mins = exact ? Math.floor(sec / 60) : Math.round(sec / 60),
    h = Math.floor(mins / 60)
  return exact
    ? h + ':' + pad(mins % 60) + ':' + pad(Math.floor(sec) % 60)
    : h
      ? h + (lang==='nl'?'u ':'h ') + pad(mins % 60) + 'm'
      : mins + ' min'
}
export const speed = (a: Activity) => (a.sec > 0 && a.km != null ? (3600 * a.km) / a.sec : undefined)
export const pct = (v: number, g: number) => (g > 0 ? Math.round((v / g) * 100) : 0)
export const delta = (v?: number, old?: number, p = 0) =>
  v == null || old == null ? '–' : (v > old ? '+' : '') + number(v - old, p)
export const metricLabels: Record<Key, [string, string, string, string]> = {
  battery: [
    'Body Battery',
    '/ 100',
    'var(--mint)',
    'De laatst beschikbare energiewaarde van die dag. Bij een afgesloten dag is dit vaak de avondwaarde.',
  ],
  sleep: [
    'Slaapduur',
    '',
    'var(--violet)',
    'Totale slaaptijd in de nacht die op deze dag eindigde, zonder de tijd die je wakker lag.',
  ],
  hrv: [
    'HRV',
    'ms',
    'var(--teal)',
    'De gemiddelde variatie tussen opeenvolgende hartslagen tijdens de nacht. Vergelijk met je eigen gebruikelijke waarden.',
  ],
  rest: ['Rusthartslag', 'bpm', 'var(--rose)', 'De dagelijkse rusthartslag die Garmin heeft geregistreerd.'],
  stress: [
    'Stress',
    '/ 100',
    'var(--orange)',
    'Gemiddelde stressscore van Garmin. Tijden zonder bruikbare meting tellen niet mee.',
  ],
  steps: ['Stappen', 'stappen', 'var(--blue)', 'Alle stappen die voor deze kalenderdag zijn geregistreerd.'],
  score: ['Slaapscore', '/ 100', 'var(--violet)', 'De beoordeling van je nacht door Garmin.'],
  deep: ['Diepe slaap', '', 'var(--indigo)', 'Totale duur van de gemeten diepe slaap.'],
  light: ['Lichte slaap', '', 'var(--sky)', 'Totale duur van de gemeten lichte slaap.'],
  rem: ['Remslaap', '', 'var(--purple)', 'Totale duur van de gemeten remslaap.'],
  awake: ['Wakker', '', 'var(--orange)', 'Tijd wakker tijdens je slaapvenster.'],
  cal: ['Actieve energie', 'kcal', 'var(--orange)', 'Calorieën die volgens Garmin door beweging zijn verbruikt.'],
  ox: [
    'Pulse Ox',
    '%',
    'var(--sky)',
    'Gemiddelde gemeten zuurstofsaturatie tijdens de slaap. Een sportmeting, geen medische beoordeling.',
  ],
  breath: ['Ademhaling', '/ min', 'var(--teal)', 'Gemiddeld aantal ademhalingen per minuut tijdens de slaap.'],
  high: ['Hoogste hartslag', 'bpm', 'var(--rose)', 'Hoogste hartslag in je dagoverzicht.'],
  low: ['Laagste hartslag', 'bpm', 'var(--blue)', 'Laagste hartslag in je dagoverzicht.'],
  charged: ['Opgeladen', 'pt', 'var(--mint)', 'Punten die je Body Battery deze dag heeft gewonnen.'],
  drained: ['Verbruikt', 'pt', 'var(--orange)', 'Punten die je Body Battery deze dag heeft verloren.'],
  vo2: [
    'VO₂max fietsen',
    'ml/kg/min',
    'var(--sky)',
    'Garmins schatting voor fietsen op dagen met een nieuwe meting.',
  ],
  vo2General: [
    'VO₂max algemeen',
    'ml/kg/min',
    'var(--sky)',
    'Je algemene VO₂max-schatting, onder meer uit lopen en wandelen. Puls houdt ze apart van de schatting voor fietsen.',
  ],
  dayOx:['SpO₂ overdag','%','var(--sky)','Gemiddelde zuurstofsaturatie uit het dagrapport.'],
  lastOx:['Laatste SpO₂','%','var(--teal)','Laatste zuurstofmeting die Garmin voor deze dag deelt.'],
  weightKg:['Gewicht','kg','var(--blue)','Laatste weging van deze dag.'],
  bmi:['BMI','kg/m²','var(--violet)','Gewicht gedeeld door het kwadraat van je lengte in meter.'],
  fatPercent:['Vetpercentage','%','var(--orange)','Percentage lichaamsvet bij de weging.'],
  muscleKg:['Spiermassa','kg','var(--mint)','Spiermassa volgens je weegschaal.'],
  bodyWater:['Lichaamswater','%','var(--sky)','Aandeel lichaamswater volgens je weegschaal.'],
  distanceDay:['Dagafstand','km','var(--blue)','Totale afstand in het Garmin-dagoverzicht.'],
  totalCal:['Totaal verbruikt','kcal','var(--orange)','Actief verbruik en rustverbruik samen.'],
  restCal:['Rustverbruik','kcal','var(--orange)','Door Garmin geschat verbruik in rust.'],
  water:['Vochtinname','ml','var(--sky)','Inname geregistreerd in Garmin Connect.'],
  sweat:['Vochtverlies','ml','var(--teal)','Geschat zweetverlies uit je activiteiten.'],
  floors:['Verdiepingen','etages','var(--blue)','Geklommen verdiepingen volgens Garmin.'],
  moderate:['Matig intensief','min','var(--mint)','Minuten met matige inspanning.'],
  vigorous:['Zwaar intensief','min','var(--orange)','Minuten met hoge inspanning.'],
  oxygenLow:['Laagste SpO₂','%','var(--sky)','Laagste gemeten zuurstofsaturatie tijdens de slaap.'],
  sleepHr:['Slaaphartslag','bpm','var(--rose)','Gemiddelde hartslag tijdens je slaap.'],
  active: ['Intensieve minuten', 'min', 'var(--mint)', 'Intensiteitsminuten uit je dagoverzicht.'],
  temp: ['Huidtemperatuur', '°C', 'var(--orange)', 'Verschil met je Garmin-referentie tijdens de slaap. Dit geeft geen kerntemperatuur of koorts aan.'],
  hrvAvg: ['HRV-weekgemiddelde', 'ms', 'var(--teal)', 'Het voortschrijdend weekgemiddelde van Garmin.'],
  hrvLow: ['HRV-ondergrens', 'ms', 'var(--teal)', 'Onderkant van je persoonlijke Garmin-bereik.'],
  hrvHigh: ['HRV-bovengrens', 'ms', 'var(--teal)', 'Bovenkant van je persoonlijke Garmin-bereik.'],
}
export const timeKey = (k: Key) => ['sleep', 'deep', 'light', 'rem', 'awake'].includes(k)
export const show = (k: Key, v?: number) =>
  k === 'temp' && v != null ? (v >= 0.005 ? '+' : '') + number(Math.abs(v) < 0.005 ? 0 : v, 2) :
  timeKey(k) ? dur(v != null ? v * 60 : undefined) : number(v, ['distanceDay','weightKg','bmi','muscleKg','fatPercent','bodyWater','temp', 'breath', 'vo2', 'vo2General'].includes(k) ? 1 : 0)
export const daysFor = (data: Data, date: string, n: number) => {
  const map = new Map(data.days.map((d) => [d.date, d]))
  return range(date, n).map((d) => map.get(d) || ({ date: d } as Day))
}
export const actsFor = (data: Data, from: string, to: string) =>
  data.acts.filter((a) => a.date >= from && a.date <= to)
export const sortActs = (list: Activity[]) =>
  list.sort((a, b) => (b.date + b.clock).localeCompare(a.date + a.clock))
export function addMissing<T extends {at:number}>(saved:T[]=[],incoming:T[]=[]) {
  const byTime=new Map(saved.map(p=>[p.at,p]))
  for(const p of incoming) if(!byTime.has(p.at)) byTime.set(p.at,p)
  return [...byTime.values()].sort((a,b)=>a.at-b.at)
}
export function fillSlots(saved:(number|null)[],incoming:(number|null)[]) {
  return Array.from({length:Math.max(saved.length,incoming.length)},(_,i)=>saved[i]??incoming[i]??null)
}
export function combine(original: Data, inc: Data) {
  const days = new Map(original.days.map((d) => [d.date, d]))
  for (const d of inc.days) {
    const old = days.get(d.date)
    const merged = {...old,...defined(d)}
    for (const k of ['pulse','stressCurve'] as const)
      if(old?.[k] && d[k])merged[k]=fillSlots(d[k],old[k])
    for (const k of ['pulseReadings','stressReadings'] as const)
      if(old?.[k] && d[k])merged[k]=addMissing(old[k],d[k])
    if(old?.garminChecks && d.garminChecks)
      merged.garminChecks=addMissing(old.garminChecks,d.garminChecks)
    if (old?.stepIntervals && d.stepIntervals)
      merged.stepIntervals = mergeIntervals(old.stepIntervals, d.stepIntervals)
    if (old?.stepChecks && d.stepChecks)
      merged.stepChecks = mergeChecks(old.stepChecks, d.stepChecks)
    // Manual readings have priority for just the values entered on that day.
    if(merged.scale){
      if(d.scale&&old?.scale){
        for(const k of ['bodyWater','muscleKg','fatPercent','bmi'] as const){
          if(d.scale[k]==null&&old.scale[k]!=null&&d[k]==null)delete merged[k]
        }
      }
      const {weightKg,bodyWater,muscleKg,fatPercent,bmi}=merged.scale
      Object.assign(merged,defined({weightKg,bodyWater,muscleKg,fatPercent,bmi}))
    }
    if(old?.sleepTimeline && !old.sleepTimeline.partialStart && d.sleepTimeline?.partialStart) {
      merged.sleepTimeline=old.sleepTimeline
      merged.sleepStart=old.sleepStart
      merged.sleepEnd=old.sleepEnd
    }
    Object.assign(merged, batteryUpdate(old,d))
    if(old?.cirqa && old.cirqa.at>(d.cirqa?.at??0))merged.cirqa=old.cirqa
    days.set(d.date,merged)
  }
  const acts = original.acts.slice()
  const byTime = new Map(acts.map((a, i) => [a.date + a.clock.slice(0, 5) + a.sport, i]))
  const byId = new Map(acts.map((a, i) => [a.garminId || a.id, i]))
  for (const a of inc.acts) {
    const k = a.date + a.clock.slice(0, 5) + a.sport
    const candidate = byTime.get(k)
    const i =
      byId.get(a.garminId || a.id) ??
      (candidate != null && ((a.garminId && acts[candidate].garminId) || a.recorded || acts[candidate].recorded) ? undefined : candidate)
    if (i == null) {
      byTime.set(k, acts.length)
      byId.set(a.garminId || a.id, acts.length)
      acts.push(a)
    } else {
      const old = acts[i]
      const oldTime = old.date + old.clock.slice(0,5) + old.sport
      if (oldTime !== k && byTime.get(oldTime) === i) byTime.delete(oldTime)
      byId.set(a.garminId || a.id, i)
      byTime.set(k, i)
      acts[i] = {
        ...old,
        ...defined(a),
        id: old.id,
        discipline: old.garminId && !a.garminId ? old.discipline : a.discipline || old.discipline,
        sec: a.sec || old.sec,
        name: (!a.garminId && old.garminId) || a.name === a.sport + ' · ' + a.clock ? old.name : a.name,
      }
      if(a[deferred] instanceof Blob){delete acts[i].points;acts[i][deferred]=a[deferred]}
      if(a.points)delete acts[i][deferred]
    }
  }
  return { days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)), acts: sortActs(acts) }
}
export function defined<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v != null)) as T
}
export function typeOfSport(s: string): Sport {
  const a = s.toLowerCase()
  if (/cycl|fiets|bik|gravel|wielren|mtb|spinning|bmx/.test(a)) return 'Fietsen'
  if (/walk|hike|hiking|wandel|trekking/.test(a)) return 'Wandelen'
  if (/runn|hardlo|trail.run|jog|lopen|^run$/.test(a)) return 'Hardlopen'
  if (/strength|kracht|weight.?train|weight.?lift|body.?build/.test(a)) return 'Kracht'
  if (/cardio|hiit|elliptical|crosstrainer/.test(a)) return 'Overig'
  if (/fitness/.test(a)) return 'Kracht'
  if (/swim|zwem/.test(a)) return 'Zwemmen'
  return 'Overig'
}

// Synthetic cycles are confined to the separate, explicitly labelled demo dataset.
function demoNight(d: Day, i: number): SleepTimeline {
  const offsetMinutes = -dt(d.date).getTimezoneOffset()
  const end = Date.parse(d.date+'T00:00:00Z') + (d.sleepEnd! - offsetMinutes) * 60000
  let time = end - (d.sleep! + d.awake!) * 60000
  const segments: SleepTimeline['segments'] = []
  function add(stage: 'awake'|'rem'|'light'|'deep', length:number) {
    const start = time
    time += length * 60000
    segments.push({stage,start,end:time})
  }
  function split(total: number, weights: number[]) {
    let used=0
    return weights.map((percent,index)=>{
      const part=index===weights.length-1 ? total-used : Math.round(total*percent/100)
      used+=part
      return part
    })
  }
  const deep=split(d.deep!,[42+i%5,32,18,8]), rem=split(d.rem!,[10,16,19,25,30])
  const light=split(d.light!,[8,12,10,9,13,9,11,8,7,9,4])
  const awake=split(d.awake!,[10+i%6,36,17,37])
  for(let cycle=0;cycle<5;cycle++){
    add('light',light[cycle*2])
    if(cycle<4) add('deep',deep[cycle])
    else add('awake',awake[3])
    add('light',light[cycle*2+1])
    add('rem',rem[cycle])
    if(cycle<3) add('awake',awake[cycle])
  }
  add('light',light[10])
  return {source:'garmin',segments,offsetMinutes}
}

export function demo(today: string): Data {
  let seed = 361
  const rnd = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const roll = (base: number, spread: number) => Math.round(base + (rnd() - 0.5) * spread)
  const days: Day[] = [],
    acts: Activity[] = []
  const rides = [
    'Langs de fruitgaarden',
    'Rit langs het meer',
    'Rondje door het bos',
    'Langs de rivier',
    'Klimrit in de heuvels',
    'Tussen de bloesems',
  ]
  for (let i = 190; i >= 0; i--) {
    const date = shift(today, -i),
      wd = dt(date).getDay()
    const sleep = roll(447, 105),
      hrv = roll(58, 21),
      rest = roll(51, 8)
    const deep = Math.round(sleep * 0.2),
      rem = Math.round(sleep * 0.23)
    days.push({
      date,
      sleep,
      deep,
      rem,
      light: sleep - deep - rem,
      awake: roll(27, 30),
      hrv,
      rest,
      stress: roll(31, 20),
      battery: roll(60, 48),
      wakeBattery: 70 + (i % 29),
      score: roll(80, 21),
      steps: roll(9800, 9200),
      cal: roll(830, 1080),
      charged: roll(61, 26),
      drained: roll(57, 42),
      breath: roll(144, 26) / 10,
      ox: roll(97, 3),
      high: roll(155, 30),
      low: rest - 6,
      vo2: wd === 0 ? roll(52, 4) : undefined,
      vo2General: wd === 3 ? Math.round((48.6 + Math.sin(i / 16) - i / 80) * 10) / 10 : undefined,
      hrvAvg: roll(58, 5),
      hrvLow: 49,
      hrvHigh: 69,
    })
    if (i > 0 && i < 85 && i % 5 !== 0)
      days.at(-1)!.feeling = {
        energy: sleep >= 460 ? 8 - (i % 2) : 5 + (i % 3),
        strength: 6 + (i % 4),
        legs: 5 + (i % 5),
        drive: 8 - (i % 3),
        note: '',
      }
    let bike = [0, 2, 4, 6].includes(wd),
      run = wd === 3
    if (i < 7) {
      bike = [1, 3, 5].includes(i)
      run = i === 2
    }
    if ((i < 7 && ![1, 2, 3, 5, 6].includes(i)) || (i >= 7 && (wd === 1 || rnd() < 0.15))) continue
    const sport: Sport = bike ? 'Fietsen' : run ? 'Hardlopen' : 'Wandelen'
    const km =
      i === 1
        ? 72.4
        : i === 2
          ? 8.2
          : i === 3
            ? 64.8
            : i === 5
              ? 49.2
              : bike
                ? roll(67, 69)
                : run
                  ? roll(9, 8)
                  : roll(5, 5)
    const sec = i === 1 ? 8812 : Math.round((3600 * km) / (bike ? roll(29, 6) : run ? 11.2 : 5.6)),
      hr = bike ? roll(137, 19) : run ? 151 : 96
    // Scale the synthetic demo loop (73.36 km at unit scale) to the distance shown.
    const demoScale=km/73.36
    const points: Sample[] = Array.from({ length: 104 }, (_, j) => ({
      sec: Math.round((j * sec) / 103),
      ...(i<=3?{x:demoScale*(.108*Math.sin(j/16)+.022*Math.cos(j/4.3)+.011*Math.sin(j*.68)),
        y:51.0+demoScale*(.069*Math.cos(j/16)+.019*Math.sin(j/6)-.009*Math.cos(j/2.5))}:{}),
      hr: roll(hr + 10 * Math.sin(j / 9), 14),
      alt: roll(65 + 28 * Math.sin(j / 7) + 15 * Math.sin(j / 2.5), 9),
      speed: roll((km * 3600) / sec, bike ? 14 : 3),
      power: bike ? roll(195, 128) : undefined,
      rpm: bike ? roll(87, 13) : undefined,
    }))
    const name =
      i === 1
        ? 'Rondje door het bos'
        : i === 2
          ? 'Avondloop in het park'
          : i === 3
            ? 'Rit naar de stad'
            : bike
              ? rides[i % rides.length]
              : run
                ? 'Ochtendloop'
                : 'Wandeling in het groen'
    acts.push({
      id: 'demo' + i,
      date,
      clock: run ? '18:32' : bike ? '08:14' : '12:08',
      sport,
      name,
      discipline: bike ? (i % 7 === 0 ? 'Gravelrijden' : 'Wielrennen') : sport,
      load: Math.round((sec * hr) / 10500),
      batteryChange: -Math.ceil(sec / (bike ? 410 : run ? 260 : 700)),
      km,
      sec,
      climb: i === 1 ? 486 : Math.round(km * (bike ? 7.2 : 6)),
      hr,
      maxHr: hr + 24,
      power: bike ? roll(193, 32) : undefined,
      np: bike ? 221 : undefined,
      rpm: bike ? roll(87, 8) : undefined,
      cal: Math.round(sec * (bike ? 0.208 : run ? 0.24 : 0.085)),
      points: bike&&i<=3?demoCycling(points):points,
      zones: (bike
        ? [0.06, 0.53, 0.26, 0.12, 0.03]
        : run
          ? [0.04, 0.18, 0.52, 0.21, 0.05]
          : [0.75, 0.25, 0, 0, 0]
      ).map((f) => Math.round(f * sec)),
    })
  }
  const pulse = Array.from({ length: 144 }, (_, j) =>
    j > 98 ? null : roll(j < 39 ? 50 : j > 74 && j < 82 ? 105 : 68, j < 39 ? 7 : 22),
  )
  const energy = Array.from({ length: 144 }, (_, j) =>
    j > 98 ? null : Math.round(j < 42 ? 37 + j * 1.5 : 100 - ((j - 42) * 18) / 56),
  )
  Object.assign(days.at(-1)!, {
    pulse,
    energy,
    sleep: 462,
    deep: 88,
    rem: 104,
    light: 270,
    awake: 19,
    score: 86,
    rest: 48,
    hrv: 64,
    stress: 24,
    battery: 82,
    wakeBattery: 96,
    charged: 63,
    drained: 18,
    steps: 8432,
    cal: 526,
    hrvAvg: 60,
  })
  // The fictitious records below are only read in demo mode.
  days.forEach((d, i) => {
    d.sleepEnd = 405 + (i % 5) * 7 + ([0, 6].includes(dt(d.date).getDay()) ? 45 : 0)
    d.sleepStart = (1440 + d.sleepEnd - d.sleep! - d.awake!) % 1440
    d.sleepTimeline = demoNight(d, i)
    d.temp = Math.round((Math.sin(i * 0.45) * 0.32 + Math.cos(i * 2.4) * 0.12) * 10) / 10
    d.habits = {alcohol:i%6===0, work:i%3===0, meal:i%5===1, screen:i%4===0, outside:i%4!==1, relax:i%7===1}
    d.fitnessAge = i%6===4 ? 42-Math.floor(i/52)*.5 : undefined
    d.ageGoal = d.fitnessAge ? 39 : undefined
    d.fatPercent = i%16===0 ? 21-i/86 : undefined
    d.napMinutes = i%9===1 ? 22 : undefined
    if(d.date===today) d.stressCurve = Array.from({length:144},(_,j)=>j>98||j===56?null:Math.round((j<42?13:34)+(j>64 && j<76?30:0)+10*Math.sin(1.7*j)))
    d.active = i % 4 === 2 ? 0 : 14 + (i * 13) % 46
    if (i % 7 && d.date !== today) d.journal = { rested: d.sleep! < 420 ? 2 : 3 + i % 3, caffeine: i % 3 === 0 }
    if (i % 7 === 1 || i % 7 === 5) {
      const lifts = ['Squat', 'Bankdrukken', 'Roeien'].flatMap((name, j) =>
        [0,1,2].map(n => ({name, reps: 10 - n, kg: 55 - 8 * j + Math.floor(i / 35) * 2.5})))
      acts.push({id: 'demo-gym' + i, date: d.date, clock: i%7===1 ? '17:15':'18:40', sport: 'Kracht',
        discipline: 'Krachttraining', name: 'Krachttraining · hele lichaam', sec: 2510 + i % 6 * 60, rpe: 4+i%4, muscleRpe:5+i%4, hr: 113, fitSets: lifts})
    }
  })
  return { days, acts: sortActs(acts) }
}
