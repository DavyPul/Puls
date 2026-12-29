import {
  deferred,
  type Data,
  type Day,
  type Sample,
  type Activity,
  combine,
  defined,
  typeOfSport,
  empty,
  iso,
  pad,
  avg,
  sum,
  values,
  sortActs,
} from './core'
import { readTime } from './health'
import { fitSteps } from './fit-steps'
import { fitNight } from './sleep-timeline'
import { parseGarmin, validDate, num, deviation, countValue } from './garmin'
import { backupSchema } from './records'
import { unzipSync } from 'fflate'
import { discipline } from './sports'
import { along, bestDistances, bestPowers } from '../health/track'
import type { Lap } from './core'
const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/₂/g, '2')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '')
function csvTable(text: string) {
  text = text.replace(/^\uFEFF/, '').trim()
  const first = text.split(/\r?\n/, 1)[0].replace(/"[^"]*"/g, '')
  const sep = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0]
  const rows: string[][] = []
  let cell = '',
    quoted = false,
    row: string[] = []
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"'
        i++
      } else quoted = !quoted
    } else if (c === sep && !quoted) {
      row.push(cell.trim())
      cell = ''
    } else if (c === '\n' && !quoted) {
      row.push(cell.trim())
      if (row.some(Boolean)) rows.push(row)
      cell = ''
      row = []
    } else if (c !== '\r') cell += c
  }
  row.push(cell.trim())
  if (row.some(Boolean)) rows.push(row)
  return rows
}
function parseDate(str: string, en = false) {
  const m = str.match(/^(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})(?:[ T](\d{1,2}):(\d\d))?/)
  if (!m) return
  const [, a, b, c, h, mi] = m
  const us = en && a.length !== 4 && Number(a) <= 12 && str.includes('/')
  const d = a.length === 4 ? [a, pad(+b), pad(+c)] : [c, pad(+(us ? a : b)), pad(+(us ? b : a))]
  let hour = +(h || 0)
  if (/pm$/i.test(str) && hour < 12) hour += 12
  if (/am$/i.test(str) && hour === 12) hour = 0
  const date = d.join('-'),
    clock = pad(hour) + ':' + (mi || '00')
  if (validDate(date)) return { date, clock }
}
function csvNum(x: string, nl: boolean, int = false) {
  if (!x || !/[0-9]/.test(x)) return
  let s = x.replace(/−/g,'-').replace(/[^\d.,-]/g, '')
  if (int && /^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '')
  else if (s.includes(',') && s.includes('.'))
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')
  else if (s.includes(',')) s = !nl && /^\d{1,3},\d{3}$/.test(s) ? s.replace(',', '') : s.replace(',', '.')
  return num(s)
}
export function csvData(text: string): Data {
  const table = csvTable(text)
  if (table.length < 2) return empty
  const names = table[0].map(norm),
    nl = names.includes('datum') || names.includes('activiteittype')
  const acts: Activity[] = [],
    days: Day[] = []
  for (const row of table.slice(1)) {
    const col = (...fields: string[]) => {
      for (const f of fields) {
        const idx = names.indexOf(f)
        if (idx >= 0 && row[idx]) return row[idx]
      }
      return ''
    }
    const val = (...names: string[]) => csvNum(col(...names), nl, true)
    const vo2Value = (...fields: string[]) => {
      const reading = csvNum(col(...fields),nl)
      return reading!=null && reading>0 && reading<=120 ? reading : undefined
    }
    const d = parseDate(
      col('datum', 'date', 'starttijd', 'starttime', 'calendardate', 'starttimelocal', 'dag'),
      !nl,
    )
    if (!d) continue
    const time = col(
      'tijd',
      'time',
      'duration',
      'duur',
      'movingtime',
      'tijdinbeweging',
      'elapsedtime',
      'verstrekenntijd',
    )
    const parts = time.replace(',', '.').split(':').map(Number)
    const sec =
      parts.length === 3
        ? parts[0] * 3600 + parts[1] * 60 + parts[2]
        : parts.length === 2
          ? parts[0] * 60 + parts[1]
          : val('seconds', 'seconden')
    const type = col(
      'activiteittype',
      'activiteitstype',
      'activiteit',
      'typeactiviteit',
      'activitytype',
      'activity',
      'type',
      'sport',
    )
    const name = col('titel', 'title', 'name', 'naam', 'activityname')
    if (sec && sec > 0 && (type || name || col('distance', 'afstand'))) {
      const sport = typeOfSport(type || name)
      const km = csvNum(col('afstand', 'distance', 'afstandkm', 'distancekm', 'km', 'distancemi'), nl)
      acts.push(
        defined({
          id: 'c' + d.date + d.clock + sport,
          ...d,
          name: (name || type || sport).slice(0, 180),
          sport,
          discipline: type ? discipline(type, sport) : undefined,
          sets: countValue(val('sets','totaalsets','totalsets','aantalsets')),
          reps: countValue(val('totalreps','herhalingen','totalrepetitions','totaalherhalingen','reps')),
          sec: Math.round(sec),
          load: val('activitytrainingload','exerciseload','trainingsbelasting','activiteitsbelasting'),
          km: km == null ? undefined : km * (names.includes('distancemi') ? 1.609344 : 1),
          climb: val(
            'totalestijging',
            'stijging',
            'totalehoogtestijging',
            'totalascent',
            'elevationgain',
            'ascent',
            'hoogtemeters',
          ),
          hr: val(
            'gemhs',
            'gemhr',
            'gemiddeldehartslag',
            'gemhartslag',
            'avghr',
            'averagehr',
            'avgheartrate',
          ),
          maxHr: val('maxhs', 'maxhr', 'maxhartslag', 'maxheartrate'),
          cal: val('calorieen', 'calories', 'kcal'),
          power: val(
            'gemvermogen',
            'gemvermogenw',
            'gemiddeldvermogen',
            'avgpower',
            'avgpowerw',
            'averagepower',
          ),
          np: val('normalizedpowernp', 'normalizedpower', 'normalizedpowernpw', 'genormaliseerdvermogennp'),
          rpm: val(
            'gemfietscadans',
            'gemcadans',
            'avgcadence',
            'avgbikecadence',
            'avgcyclingcadence',
            'gemiddeldefietscadans',
          ),
        }),
      )
    } else {
      const sleep = col('slaapduur', 'sleep', 'sleeptime', 'sleepduration')
      const pair = sleep.match(/(\d{1,2})\s*(?:u|h|:)\s*(\d{1,2})/)
      const temp = deviation(csvNum(col('skintempdeviationcelsius','skintempdeviation','huidtemperatuurafwijking','huidtemperatuurafwijkingc'), nl))
      const day = defined({
        date: d.date,
        temp, tempManual: temp != null ? false : undefined,
        sleepStart:readTime(col('slaapstart','sleepstart','inslaaptijd').slice(0,5)),
        sleepEnd:readTime(col('slaapeinde','sleepend','ontwaaktijd').slice(0,5)),
        awake:val('wakkermin','awakeminutes'),
        active:val('intensieveminuten','intensityminutes'),
        steps: val('stappen', 'steps', 'totalsteps'),
        rest: val('rusthartslag', 'restingheartrate', 'restinghr', 'rustpols'),
        battery: val('bodybattery', 'battery'),
        vo2: vo2Value('vo2maxfiets','vo2maxfietsen','cyclingvo2max'),
        vo2General: vo2Value('vo2maxalgemeen','genericvo2max','runningvo2max'),
        hrv: val('hrv', 'hrvms', 'overnighthrv'),
        score: val('slaapscore', 'sleepscore'),
        stress: val('stress', 'averagestresslevel'),
        sleep: pair
          ? Number(pair[1]) * 60 + Number(pair[2])
          : val('slaapmin', 'slaapminuten', 'sleepminutes'),
        ox: val('spo2', 'pulseox'),
      })
      if (Object.keys(day).length > 1) days.push(day)
    }
  }
  return combine(empty, { acts, days })
}
// Preserve stops, restarts and signal breaks even on long rides.
export function sampleDown(pts:Sample[],limit=2400){
  if(pts.length<=limit)return pts
  const keep=new Set([0,pts.length-1])
  for(let i=1;i<pts.length&&keep.size<=limit-3;i++){
    if(pts[i].gap||pts[i-1].pauseUntil!=null||(pts[i].speed===0)!==(pts[i-1].speed===0)){
      keep.add(i-1);keep.add(i)
    }
  }
  const slots=limit-keep.size
  for(let i=0;i<slots;i++)keep.add(Math.round((i+.5)*(pts.length-1)/slots))
  return [...keep].sort((a,b)=>a-b).map(i=>pts[i])
}
export function attachPauses(points:Sample[],events:{event?:unknown;eventType?:unknown;timestamp?:unknown}[],start:number){
  let stop:number|undefined
  for(const e of events){
    if(e.event!=='timer'||!(e.timestamp instanceof Date))continue
    const t=(+e.timestamp-start)/1000
    if(t<0||t>(points.at(-1)?.sec??0)+1)continue
    if(String(e.eventType).startsWith('stop'))stop??=t
    if(e.eventType!=='start'||stop==null||t<=stop)continue
    const from=stop
    stop=undefined
    const anchor=points.findLast(p=>p.x!=null&&p.y!=null&&p.sec<=from)
    if(!anchor||from-anchor.sec>30)continue
    for(const p of points){
      if(p.sec<anchor.sec||p.sec>=t)continue
      p.pauseUntil=t
      p.speed=0
      if(p.x!=null){p.x=anchor.x;p.y=anchor.y}
    }
  }
}
async function fitData(bytes: Uint8Array): Promise<Data> {
  const { Decoder, Stream } = await import('@garmin/fitsdk')
  const reader = new Decoder(Stream.fromByteArray(bytes))
  if (!reader.isFIT() || !reader.checkIntegrity()) throw Error('Ongeldig of onvolledig FIT-bestand.')
  const { messages: m } = reader.read({ convertTypesToStrings: true, convertDateTimesToDates: true, includeUnknownData: true })
  // Undocumented by Garmin: message 140 holds the results shown after an activity.
  const extra = ((m as unknown as Record<string, Record<string, unknown>[]>)['140'] ?? []).at(-1)
  const own = (field: number, low: number, high: number) => {
    const v = Number(extra?.[field])
    return Number.isFinite(v) && v >= low && v <= high ? v : undefined
  }
  const stepDays = fitSteps(m.monitoringMesgs ?? [], m.monitoringInfoMesgs)
  if (m.sleepLevelMesgs?.length && !m.sessionMesgs?.length && !m.napEventMesgs?.length) {
    const night = fitNight(m.sleepLevelMesgs, m.eventMesgs ?? [])
    return combine({days:stepDays, acts:[]}, {days:night ? [night] : [], acts:[]})
  }
  const cuts=(m.hrZoneMesgs??[]).map(r=>Number(r.highBpm))
  const bounds=cuts.slice(cuts.length===6?1:0).slice(0,4)
  const hrLimits=bounds.length===4 && bounds.every((v,i)=>v>0 && v<255 && (!i||v>bounds[i-1]))?bounds:undefined
  const records = m.recordMesgs || [],
    acts: Activity[] = []
  for (const sess of m.sessionMesgs || []) {
    const start = new Date(sess.startTime || records[0]?.timestamp || NaN),
      sec = sess.totalTimerTime || sess.totalElapsedTime
    if (!Number.isFinite(+start) || !sec) continue
    const date = iso(start),
      clock = pad(start.getHours()) + ':' + pad(start.getMinutes())
    const sport = typeOfSport(String(sess.sport) + ' ' + String(sess.subSport)),
      points: Sample[] = []
    for (const rec of records) {
      if (!rec.timestamp) continue
      const elapsed = (+rec.timestamp - +start) / 1000,
        velocity = rec.enhancedSpeed ?? rec.speed
      if (elapsed < 0 || elapsed > (sess.totalElapsedTime || sec) + 2) continue
      points.push(
        defined({
          sec: elapsed,
          hr: rec.heartRate || undefined,
          alt: rec.enhancedAltitude ?? rec.altitude,
          power: rec.power,
          rpm: rec.cadence,
          d: rec.distance != null && rec.distance >= 0 ? Math.round(rec.distance * 10) / 10 : undefined,
          speed: velocity == null ? undefined : velocity * 3.6,
          x: rec.positionLong != null ? (rec.positionLong * 180) / 2 ** 31 : undefined,
          y: rec.positionLat != null ? (rec.positionLat * 180) / 2 ** 31 : undefined,
        }),
      )
    }
    attachPauses(points,m.eventMesgs??[],+start)
    const lifting = (m.setMesgs ?? []).filter(set => {
      if (set.setType !== 'active') return false
      if (m.sessionMesgs?.length === 1) return true
      const t = set.startTime ?? set.timestamp
      return t != null && +t >= +start && +t < +start + (sess.totalElapsedTime || sec) * 1000
    }).map(set => {
      const cat = set.category?.find(c => typeof c === 'string' && c !== 'unknown')
      const name = cat ? String(cat).replace(/([a-z])([A-Z])/g,'$1 $2') : 'Onbekend'
      return defined({ name: name[0].toUpperCase()+name.slice(1), reps: countValue(set.repetitions),
        kg: set.weight != null && set.weight >= 0 && set.weight <= 5000 ? set.weight : undefined })
    })
    const conditions=(m.weatherConditionsMesgs??[]).find(w=>w.weatherReport==='current'&&
      (w.timestamp==null||Math.abs(+w.timestamp- +start)<=(sess.totalElapsedTime||sec)*1000+3600000))
    const zs = sess.timeInHrZone,
      zones = Array.isArray(zs)
        ? zs.slice(zs.length >= 6 ? 1 : 0, zs.length >= 6 ? 6 : 5).map((x) => Number(x) || 0)
        : undefined
    const running = sport === 'Hardlopen' || sport === 'Wandelen'
    const limited = (v: unknown, low: number, high: number) => typeof v === 'number' && Number.isFinite(v) && v > low && v <= high ? v : undefined
    const turns = limited(sess.avgCadence, 0, 250)
    const laps = (m.lapMesgs ?? []).flatMap((lap): Lap[] => {
      const t = lap.startTime ?? lap.timestamp, time = lap.totalTimerTime ?? lap.totalElapsedTime
      if (t == null || +t < +start || +t > +start + (sess.totalElapsedTime || sec) * 1000 || !(time! > 0)) return []
      return [defined({ sec: Math.round(time! * 10) / 10, km: lap.totalDistance ? lap.totalDistance / 1000 : undefined, hr: lap.avgHeartRate || undefined,
        maxHr: lap.maxHeartRate || undefined, power: lap.avgPower || undefined, rpm: lap.avgCadence || undefined }) as Lap]
    }).slice(0, 400)
    const km = sess.totalDistance != null ? sess.totalDistance / 1000 : undefined
    const path = sport === 'Hardlopen' && km ? along(points, km) : undefined
    const oxygen = own(7, 65536, 65536 * 30), rest = own(9, 0, 14400)
    acts.push(
      defined({
        hrLimits,startMs:+start,
        load: limited(sess.trainingLoadPeak, 0, 3000) && Math.round(sess.trainingLoadPeak!),
        aerobic: limited(sess.totalTrainingEffect, 0, 5), anaerobic: limited(sess.totalAnaerobicTrainingEffect, 0, 5),
        spm: running && turns ? Math.round(2 * (turns + (sess.avgFractionalCadence ?? 0))) : undefined,
        stride: running && limited(sess.avgStepLength, 100, 3000) ? sess.avgStepLength! / 1000 : undefined,
        contact: running ? limited(sess.avgStanceTime, 50, 1000) : undefined,
        bounce: running && limited(sess.avgVerticalOscillation, 10, 400) ? sess.avgVerticalOscillation! / 10 : undefined,
        breath: limited(sess.enhancedAvgRespirationRate, 4, 100),
        vo2: oxygen ? Math.round(oxygen * 35 / 65536) / 10 : undefined,
        recoveryHours: rest ? Math.round(rest / 60) : undefined,
        laps: laps.length > 1 ? laps : undefined,
        best: path && bestDistances(path),
        powerBest: sport === 'Fietsen' ? bestPowers(points) : undefined,
        weather:conditions?defined({temp:conditions.temperature,wind:conditions.windSpeed==null?undefined:conditions.windSpeed*3.6,
          direction:conditions.windDirection,condition:conditions.condition==null?undefined:String(conditions.condition)}):undefined,
        id: 'f' + date + clock + sport,
        date,
        clock,
        sport,
        sec: Math.round(sec),
        name: sport + ' · ' + clock,
        km,
        climb: sess.totalAscent,
        hr: sess.avgHeartRate,
        maxHr: sess.maxHeartRate,
        power: sess.avgPower,
        np: sess.normalizedPower,
        rpm: sess.avgCadence,
        cal: sess.totalCalories,
        zones,
        discipline: /cardio|hiit|elliptical|strength|fitness/i.test(String(sess.sport)+' '+String(sess.subSport))
          ? discipline(String(sess.subSport && sess.subSport!=='generic' ? sess.subSport : sess.sport),sport):undefined,
        fitSets: lifting.length && sport === 'Kracht' ? lifting : undefined,
        points: sampleDown(points),
      }),
    )
  }
  return { days: stepDays, acts: sortActs(acts) }
}
function tracks(txt: string, gpx: boolean): Data {
  if (/<!DOCTYPE|<!ENTITY/i.test(txt)) throw Error('Onbekend XML-formaat.')
  const doc = new DOMParser().parseFromString(txt, 'application/xml')
  const pick = (el: Element, t: string) => el.getElementsByTagNameNS('*', t)[0]?.textContent?.trim()
  const acts: Activity[] = []
  for (const tr of Array.from(doc.getElementsByTagNameNS('*', gpx ? 'trk' : 'Activity'))) {
    const pts: Sample[] = []
    let start = 0,
      km = 0,
      climb = 0,
      hasElev = false
    for (const p of Array.from(tr.getElementsByTagNameNS('*', gpx ? 'trkpt' : 'Trackpoint'))) {
      const t = Date.parse(pick(p, gpx ? 'time' : 'Time') || '')
      if (!Number.isFinite(t)) continue
      if (!start) start = t
      const y = num(gpx ? p.getAttribute('lat') : pick(p, 'LatitudeDegrees')),
        x = num(gpx ? p.getAttribute('lon') : pick(p, 'LongitudeDegrees'))
      const alt = num(pick(p, gpx ? 'ele' : 'AltitudeMeters')),
        prev = pts.at(-1),
        sec = (t - start) / 1000
      if (sec < 0) continue
      let speed = num(pick(p, 'Speed') || pick(p, 'speed'))
      if (x != null && y != null && prev?.x != null && prev.y != null) {
        const R = Math.PI / 180,
          u =
            Math.sin(((y - prev.y) * R) / 2) ** 2 +
            Math.cos(y * R) * Math.cos(prev.y * R) * Math.sin(((x - prev.x) * R) / 2) ** 2
        const dist = 12742 * Math.asin(Math.min(1, Math.sqrt(u)))
        km += dist
        if (speed == null && sec > prev.sec) speed = (1000 * dist) / (sec - prev.sec)
      }
      if (alt != null && prev?.alt != null) {
        hasElev = true
        climb += Math.max(0, alt - prev.alt)
      }
      pts.push(
        defined({
          sec,
          x,
          y,
          alt,
          hr: num(pick(p, 'hr') || pick(p, 'HeartRateBpm')),
          rpm: num(pick(p, 'cad') || pick(p, 'Cadence')),
          power: num(pick(p, 'power') || pick(p, 'Watts')),
          speed: speed != null ? speed * 3.6 : undefined,
        }),
      )
    }
    if (!start || !pts.at(-1)?.sec) continue
    const date = iso(new Date(start)),
      clock = pad(new Date(start).getHours()) + ':' + pad(new Date(start).getMinutes())
    const laps = Array.from(tr.getElementsByTagNameNS('*', 'Lap'))
    const sport = typeOfSport(tr.getAttribute('Sport') || pick(tr, 'type') || pick(tr, 'name') || '')
    const sec = sum(laps.map((l) => num(pick(l, 'TotalTimeSeconds')))) || pts.at(-1)!.sec
    const hrs = values(pts.map((p) => p.hr))
    acts.push(
      defined({
        id: 'x' + date + clock + sport,
        date,
        clock,
        sport,
        sec,
        name: (pick(tr, 'name') || sport + ' · ' + clock).slice(0, 180),
        km: sum(laps.map((l) => num(pick(l, 'DistanceMeters')))) / 1000 || km || undefined,
        climb: hasElev ? climb : undefined,
        hr: avg(hrs),
        maxHr: hrs.length ? hrs.reduce((a, b) => Math.max(a, b)) : undefined,
        rpm: avg(pts.map((p) => p.rpm)),
        power: avg(pts.map((p) => p.power)),
        points: sampleDown(pts),
      }),
    )
  }
  return { days: [], acts: sortActs(acts) }
}
async function convert(bytes: Uint8Array, name: string, level = 0): Promise<Data> {
  if (bytes.length > 25000000) throw Error('Gebruik per keer een bestand van maximaal 25 MB.')
  if (bytes[0] === 80 && bytes[1] === 75 && level === 0) {
    let total = 0,
      count = 0,
      ans: Data = empty
    const files = unzipSync(bytes, {
      filter: (f) => {
        if (!/\.(fit|csv|json|gpx|tcx)$/i.test(f.name) || f.name.includes('__MACOSX')) return false
        total += f.originalSize
        if (total > 45000000 || ++count > 160) throw Error('Splits de ZIP in kleinere delen.')
        return true
      },
    })
    for (const [key, value] of Object.entries(files))
      try {
        ans = combine(ans, await convert(value, key.toLowerCase(), level + 1))
      } catch {}
    return ans
  }
  if (name.endsWith('.fit') || String.fromCharCode(...bytes.slice(8, 12)) === '.FIT') return fitData(bytes)
  const txt = new TextDecoder().decode(bytes)
  if (name.endsWith('.csv')) return csvData(txt)
  if (name.endsWith('.gpx') || name.endsWith('.tcx')) return tracks(txt, name.endsWith('.gpx'))
  const obj = JSON.parse(txt)
  if (obj?.cadans === 1) return combine(empty, backupSchema.parse(obj.data) as Data)
  return parseGarmin(obj)
}
export async function parseBackup(file:Blob,compact=true){
  const {records}=await import('./lab-backup')
  const result:Data={days:[],acts:[]},info:{demo?:boolean}={}
  const ids=new Set<string>()
  for await(const [kind,row] of records(file,info)){
    if(info.demo)throw Error('Dit is een demo-export. Gebruik een back-up van eigen gegevens.')
    const key=kind==='days'?row.date:row.id
    if(ids.has(kind+key))throw Error('Dubbele dag of activiteit in de back-up.')
    ids.add(kind+key)
    if(kind==='days')result.days.push(row)
    else{
      if(compact&&row.points?.length){
        row[deferred]=new Blob([JSON.stringify(row.points)])
        delete row.points
      }
      result.acts.push(row)
    }
  }
  return result
}
export async function parseFile(f: File,compact=false): Promise<Data> {
  if(/\.json$/i.test(f.name)){
    const header=await f.slice(0,200).text()
    if(/^\s*\{\s*"(?:cadans|pulsLab|pulsLabDemo)"\s*:/.test(header))return parseBackup(f,compact)
  }
  if (f.size > 25000000) throw Error('Maximaal 25 MB per bestand. Pak grotere ZIP-bestanden eerst uit.')
  return convert(new Uint8Array(await f.arrayBuffer()), f.name.toLowerCase())
}
