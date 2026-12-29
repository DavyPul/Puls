// Everything Puls asks Garmin, independent of where it runs. ChatGPT Sites
// wraps this in its own route, the Claude connector calls it directly. It
// keeps no state, writes no logs with personal data and stores nothing.
import { tokenOK, pauseSeconds } from './garmin-ticket'
import { combine, type Data, empty, shift } from './core'
import { parseGarmin, parseZones, validDate, garminRows, liveBatterySummary } from './garmin'
import { batteryFirst } from './live-sync'
import { batteryPoint, staleTimeline } from './body-battery'
import { localStamp } from './sleep-timeline'
import { parts, recentActivityStart, type Part } from './delta'
import { stepCount } from './steps'
export const garminOrigin = 'https://personal.connectapi.garmin.com'
export const tokenPath = '/personalapitoken-service/personal-api/personal-api-key/token'
export const privacy = {
  'Cache-Control': 'private, no-store, max-age=0',
  Pragma: 'no-cache',
  'X-Content-Type-Options': 'nosniff',
}
export function fail(status: number, message: string, code?: string) {
  return Response.json({ message, ...(code ? { code } : {}) }, { status, headers: privacy })
}
const contact = (path: string, auth: string, method = 'GET') =>
  fetch(garminOrigin + path, {
    method,
    cache:'no-store',
    headers: { Authorization: auth, Accept: '*/*' },
    // The pinned Workers runtime only accepts manual or follow. Never forward a key
    // or a bearer token. Every caller rejects non-2xx responses before parsing.
    redirect: 'manual',
    signal: AbortSignal.timeout(16000),
  })
type Stage = 'AUTH' | 'DATA' | 'FILE'
type Failure = number | 'TIMEOUT' | 'CONNECTION' | 'FORMAT' | 'PROCESS'

function problem(error: unknown): Failure {
  if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError'))
    return 'TIMEOUT'
  if (error instanceof SyntaxError) return 'FORMAT'
  if (error instanceof TypeError) return 'CONNECTION'
  return 'PROCESS'
}

function unavailable(stage: Stage, status: Failure) {
  // Never log upstream bodies, request headers, URLs, credentials or user measurements.
  const code = 'GC-' + stage + '-' + status
  console.warn('Puls ' + code)
  const step = {
    AUTH: 'de Garmin-aanmelding',
    DATA: 'het ophalen van je metingen',
    FILE: 'het ophalen van deze activiteit',
  }[stage]
  const error = (http: number, message: string) => fail(http, message + ' (' + code + ')', code)
  if (status === 429)
    return error(429, 'Garmin vraagt om even te wachten. Probeer het over enkele minuten opnieuw.')
  if (status === 401 || status === 403) {
    return error(
      403,
      stage === 'AUTH'
        ? 'Garmin heeft de toegang geweigerd. Controleer je persoonlijke sleutel in Garmin Connect.'
        : 'Garmin heeft de toegang tot deze gegevens geweigerd. Probeer opnieuw te synchroniseren.',
    )
  }
  if (typeof status === 'number' && status >= 300 && status < 400)
    return error(
      502,
      'Puls heeft een doorverwijzing tijdens ' + step + ' gestopt om je sleutel te beschermen.',
    )
  // Since December 2026 Garmin answers many data centres with an empty 500.
  if (stage === 'AUTH' && typeof status === 'number' && status >= 500)
    return error(502, 'Garmin geeft deze server geen toegangsbewijs. Je sleutel kan nog altijd juist zijn.')
  if (status === 'TIMEOUT')
    return error(504, 'Het duurde te lang om ' + step + ' af te ronden. Probeer het later opnieuw.')
  if (status === 'FORMAT' || status === 'PROCESS')
    return error(502, 'Puls kon het antwoord bij ' + step + ' niet verwerken.')
  if (status === 'CONNECTION') return error(502, 'Puls kon geen verbinding maken tijdens ' + step + '.')
  return error(502, 'De Garmin-koppeling kreeg een foutmelding tijdens ' + step + '.')
}
export type GarminInput = {
  date: string
  days?: number
  metric?: 'vo2' | 'sleep' | 'delta' | 'steps' | 'window' | 'zones'
  parts?: Part[]
  file?: string
  cursor?: number
}
// One check for every host, before anything reaches Garmin.
export function validInput(input: Partial<GarminInput> | null | undefined): input is GarminInput {
  if (!input || typeof input.date !== 'string' || !validDate(input.date)) return false
  const n = Number(input.days), alone = input.file == null && input.cursor == null
  switch (input.metric) {
    case 'vo2': return [28, 84, 182, 365].includes(n) && alone
    case 'delta': return n === 1 && alone && Array.isArray(input.parts) && input.parts.length > 0 &&
      input.parts.length <= parts.length && input.parts.every(p => parts.includes(p))
    case 'steps': return Number.isInteger(n) && n >= 1 && n <= 7 && alone && input.parts == null
    case 'window': return Number.isInteger(n) && n >= 1 && n <= 28 && alone && input.parts == null
    case 'zones': return alone
    case 'sleep': return n === 1 && alone
    case undefined: return [3, 7, 28, 84].includes(n)
    default: return false
  }
}
export function validSelection(input: Pick<GarminInput, 'file' | 'cursor'>) {
  if (input.cursor !== undefined && (!Number.isSafeInteger(input.cursor) || input.cursor < 0 || input.file != null))
    return 'Ongeldig startpunt voor de historiek.'
  if (input.file != null && (typeof input.file !== 'string' || !/^\d{1,20}$/.test(input.file))) return 'Ongeldige activiteit.'
}
// Garmin's /weight/all address rejects every request from a personal key.
const weighIns = (from: string, to: string) => '/weight-service/weight/range/' + from + '/' + to + '?includeAll=true'
const batteryReports = (from: string, to: string) => '/wellness-service/wellness/bodyBattery/reports/daily?startDate=' + from + '&endDate=' + to
type Meter = { delay?: number }
const reached = async (meter: Meter, stage: Stage, r: Response) => {
  if (r.status === 429 || (r.status >= 500 && (stage === 'AUTH' || r.headers.has('retry-after')))) {
    const n = await pauseSeconds(r)
    meter.delay = n === -1 || meter.delay === -1 ? -1 : Math.max(n, meter.delay ?? 0)
  }
  return r
}
const answer = (meter: Meter, stage: Stage, code: Failure) => {
  const response = unavailable(stage, code)
  if (meter.delay != null) response.headers.set('X-Puls-Pause', String(meter.delay))
  return response
}
export type Access = { token: string; ttl?: number; start: number }
// The only place a personal key is used. A relay may stand in for Garmin's
// token address when a data centre is refused; the key travels in the body
// there, because such relays cannot read request headers.
export async function exchangeKey(key: string, relay?: { url: string; secret?: string }): Promise<Access | Response> {
  const meter: Meter = {}, start = Date.now()
  try {
    const res = relay
      ? await fetch(relay.url, { method: 'POST', cache: 'no-store', redirect: 'follow', signal: AbortSignal.timeout(25000),
          headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ key, secret: relay.secret }) })
      : await reached(meter, 'AUTH', await contact(tokenPath, 'ApiKey ' + key, 'POST'))
    if (!res.ok) return answer(meter, 'AUTH', res.status)
    const raw = (await res.text()).trim()
    let ttl: number | undefined, token: unknown = raw
    if (raw.startsWith('{') || raw.startsWith('"')) {
      const t = JSON.parse(raw)
      if (relay && Number.isInteger(t?.status) && t.status >= 300) {
        if (t.retryInSeconds != null) meter.delay = Number(t.retryInSeconds)
        return answer(meter, 'AUTH', t.status)
      }
      token = typeof t === 'string' ? t : t.access_token || t.accessToken || t.token
      if (t?.expires_in != null) ttl = Number(t.expires_in)
    }
    if (typeof token !== 'string' || !tokenOK(token) || (ttl != null && (!Number.isFinite(ttl) || ttl <= 0))) return answer(meter, 'AUTH', 'FORMAT')
    return { token, ttl, start }
  } catch (error) {
    return answer(meter, 'AUTH', problem(error))
  }
}
export async function garmin(input: GarminInput, token: string, headers: Record<string, string> = { ...privacy }, live = false, now = Date.now): Promise<Response> {
  const meter: Meter = {}, end = input.date, n = Number(input.days), cursor = input.cursor
  let stage: Stage = 'DATA'
  const upstream = async (path: string, auth: string) => reached(meter, stage, await contact(path, auth))
  const problemResponse = (phase: Stage, code: Failure) => answer(meter, phase, code)
  try {
    const auth = 'Bearer ' + token
    if (input.file != null) {
      stage = 'FILE'
      const file = await upstream('/download-service/files/activity/' + input.file, auth)
      if (!file.ok)
        return file.status === 404
          ? fail(404, 'Voor deze activiteit is geen origineel bestand beschikbaar.')
          : problemResponse(stage, file.status)
      if (Number(file.headers.get('content-length')) > 24000000)
        return fail(413, 'Dit bestand is te groot om hier te laden.')
      return new Response(file.body, { headers: { ...headers, 'Content-Type': 'application/octet-stream' } })
    }
    stage = 'DATA'
    const nightPath = '/sleep-service/sleep/dailySleep?date=' + end
    const readNight = (raw: unknown) => {
      const days = parseGarmin(garminRows(raw).map(row => ({calendarDate:end, ...row}))).days
        .filter(d=>d.date===end)
      return {days, acts:[]}
    }
    if (input.metric === 'sleep') {
      const res = await upstream(nightPath, auth)
      if (res.status===204 || res.status===404) return Response.json({days:[]}, {headers})
      if (!res.ok) return problemResponse(stage, res.status)
      return Response.json({days:readNight(await res.json()).days}, {headers})
    }
    if (input.metric === 'steps') {
      const start = shift(end, 1 - n)
      const res = await upstream('/usersummary-service/stats/steps/daily/' + start + '/' + end, auth)
      if (res.status === 204 || res.status === 404) return Response.json({ days: [] }, { headers })
      if (!res.ok) return problemResponse(stage, res.status)
      const days = parseGarmin(await res.json()).days
        .filter(d => d.date >= start && d.date <= end && stepCount(d.steps))
        .map(({date, steps}) => ({date, steps}))
      return Response.json({ days }, { headers })
    }
    // Fetch only the requested VO₂max history, without requesting a year of other health data.
    if (input.metric === 'vo2') {
      const start = shift(end, 1 - n)
      const res = await upstream('/metrics-service/metrics/maxmet/daily/' + start + '/' + end, auth)
      if (!res.ok) return problemResponse(stage, res.status)
      if (res.status === 204) return Response.json({ days: [] }, { headers })
      const raw = await res.json()
      const days = parseGarmin(raw).days
        .filter(d => d.date >= start && d.date <= end && (d.vo2 != null || d.vo2General != null))
        .map(({date, vo2, vo2General}) => ({date, vo2, vo2General}))
      return Response.json({ days }, { headers })
    }
    if (input.metric === 'zones') {
      const res = await upstream('/biometric-service/heartRateZones/v2', auth)
      if (res.status === 204 || res.status === 404) return Response.json({ zones: [] }, { headers })
      if (!res.ok) return problemResponse(stage, res.status)
      return Response.json({ zones: parseZones(await res.json()) }, { headers })
    }
    if (cursor !== undefined) {
      // Limit each worker request, continuing on the phone until an empty page.
      let batch: Data = empty,
        next: number | null = cursor,
        skipped = 0
      for (let page = 0; page < 4; page++) {
        const res = await upstream(
          '/activitylist-service/activities/search/activities?limit=100&start=' +
            next +
            '&excludeChildren=false',
          auth,
        )
        if (!res.ok) return problemResponse(stage, res.status)
        if (res.status === 204) {
          next = null
          break
        }
        const raw = await res.json()
        if (raw === null) {
          next = null
          break
        }
        const rows = garminRows(raw)
        if (
          !Array.isArray(raw) &&
          (!raw ||
            typeof raw !== 'object' ||
            !['data', 'activities', 'activityList'].some((k) =>
              Array.isArray((raw as Record<string, unknown>)[k]),
            ))
        )
          return problemResponse(stage, 'FORMAT')
        if (!rows.length) {
          next = null
          break
        }
        const data = parseGarmin(rows)
        if (!data.acts.length) return problemResponse(stage, 'FORMAT')
        const newBatch = combine(batch, { acts: data.acts, days: [] })
        if (batch.acts.length === newBatch.acts.length)
          return fail(502, 'Garmin stuurde dezelfde activiteiten opnieuw. Je kunt later hervatten.')
        skipped += Math.max(0, rows.length - data.acts.length)
        batch = newBatch
        next += rows.length
      }
      return Response.json({ data: batch, next, skipped }, { headers })
    }
    const start = shift(end, 1 - n),
      query = '?startDate=' + start + '&endDate=' + end
    const warnings = new Set<string>()
    let firstProblem: Failure | undefined
    let all: Data = empty,
      stopped = 0,
      ok = 0
    const today = end === localStamp(now()).slice(0,10)
    const activitySearch = '/activitylist-service/activities/search/activities'
    const primarySummary = '/usersummary-service/usersummary/daily?calendarDate=' + end
    const summaries = '/usersummary-service/v2/dailysummaries'
    async function get(name: string, path: string) {
      if (stopped) return 0
      try {
        const r = await upstream(path, auth)
        // The per-night endpoint can use 404 for an as-yet unrecorded night.
        if (r.status === 204 || (path === nightPath && r.status === 404)) {
          ok++
          return 0
        }
        if (!r.ok) {
          if ([429, 401].includes(r.status)) stopped = r.status
          firstProblem ??= r.status
          warnings.add(name)
          return 0
        }
        const obj = await r.json()
        const payload=name==='weging'?garminRows(obj).sort((a,b)=>String(a.timestampGMT??'').localeCompare(String(b.timestampGMT??''))):obj
        const parsed = path === nightPath ? readNight(obj) : parseGarmin(payload)
        if (today && (path === primarySummary || path.startsWith(summaries+'?')) &&
            !all.days.find(d => d.date === end)?.batterySummary) {
          const day = parsed.days.find(d => d.date === end)
          const summary = liveBatterySummary(payload, end, now())
          if (day && summary) day.batterySummary = summary
        }
        // The wider activity window must never introduce unrelated daily metrics.
        all = combine(all, path.startsWith(activitySearch) ? { days:[], acts:parsed.acts } : parsed)
        ok++
        return garminRows(obj).length
      } catch (error) {
        firstProblem ??= problem(error)
        warnings.add(name)
        return 0
      }
    }
    // Older weeks: only the calls that answer for a whole range at once.
    if (input.metric === 'window') {
      await Promise.all([
        get('dagoverzicht', summaries + query),
        get('slaap', '/sleep-service/sleep/dailySleepSummariesByDate' + query),
        get('HRV', '/hrv-service/hrv/daily/' + start + '/' + end),
        get('weging', weighIns(start, end)),
        get('energieverloop', batteryReports(start, end)),
        get('VO₂max', '/metrics-service/metrics/maxmet/daily/' + start + '/' + end),
      ])
      if (!stopped && all.days.some(d => d.rest != null || d.sleep != null) && !all.days.some(d => d.steps != null))
        await get('stappen', '/usersummary-service/stats/steps/daily/' + start + '/' + end)
      for (let i = 0; i < 4 && !stopped; i++)
        if (await get('activiteiten', activitySearch + query + '&limit=100&start=' + i * 100 + '&excludeChildren=false') < 100) break
      if (!ok || (stopped && !(all.days.length + all.acts.length))) return problemResponse(stage, stopped || firstProblem || 'PROCESS')
      if (stopped) warnings.add(stopped === 429 ? 'Garmin-limiet bereikt' : 'toegang onderbroken')
      return Response.json({
        data: { days: all.days.filter(d => d.date >= start && d.date <= end), acts: all.acts.filter(a => a.date >= start && a.date <= end) },
        warnings: [...warnings], complete: !stopped, ...(meter.delay != null ? { retryInSeconds: meter.delay } : {}),
      }, { headers })
    }
    const delta=input.metric==='delta'
    const wants=(name:Part)=>!delta||input.parts?.includes(name)
    // Garmin filters by the activity start, not the date it was approved.
    // Only expand the activity search on today's delta. Historical jobs and
    // all health metrics retain their exact date ranges.
    const activityStart = delta && today && wants('activities') ? recentActivityStart(end) : start
    const activityQuery = '?startDate=' + activityStart + '&endDate=' + end
    // Read the two Body Battery sources first. The remaining Garmin calls can
    // take several seconds, especially when an activity import is in progress.
    await Promise.all([
      wants('summary') && get('laatste dag', primarySummary),
      wants('energy') && get('energieverloop', batteryReports(end, end)),
    ])
    if (delta && wants('summary')) {
      const d = all.days.find(d=>d.date===end)
      const needLatest = today && wants('energy') && !d?.batterySummary &&
        staleTimeline(batteryPoint(d)?.at,now())
      if (d?.steps==null || d.battery==null || needLatest)
        await get('dagoverzicht',summaries+query)
    }
    const current = all.days.find(d=>d.date===end)
    if (today && current?.battery != null && wants('summary') && wants('energy') && live)
      return batteryFirst(current,finish,headers)
    return await finish()

    async function finish(): Promise<Response> {
      await Promise.all([
        wants('oxygen')&&get('VO₂max', '/metrics-service/metrics/maxmet/daily/' + start + '/' + end),
        wants('heart')&&get('hartslagverloop', '/wellness-service/wellness/dailyHeartRate?date=' + end),
      ])
      if(delta){
        await Promise.all([
          wants('night')&&get('nachtdetails',nightPath),
          wants('hrv')&&get('HRV','/hrv-service/hrv/'+end),
          wants('weight')&&get('weging',weighIns(end,end)),
          wants('ox')&&get('zuurstof','/wellness-service/wellness/daily/spo2acclimation/'+end),
          wants('water')&&get('vocht','/usersummary-service/stats/hydration/daily/'+end+'/'+end)
        ])
        const d=all.days.find(d=>d.date===end)
        if(wants('hrv') && !d?.hrv && warnings.has('HRV'))
          await get('HRV-overzicht','/hrv-service/hrv/daily/'+end+'/'+end)
      }
      for (let offset = 0; !delta && offset < n && !stopped; offset += 28) {
        const b = shift(end, -offset),
          a = shift(b, 1 - Math.min(28, n - offset)),
          q = '?startDate=' + a + '&endDate=' + b
        await Promise.all([
          get('dagoverzicht', summaries + q),
          get('slaap', '/sleep-service/sleep/dailySleepSummariesByDate' + q),
          get('HRV', '/hrv-service/hrv/daily/' + a + '/' + b),
          get('stappen', '/usersummary-service/stats/steps/daily/' + a + '/' + b),
          get('weging', weighIns(a, b)),
          get('energieverloop', batteryReports(a, b)),
        ])
      }
      for (let i = 0; wants('activities') && i < 6 && !stopped; i++) {
        const count = await get(
          'activiteiten',
          activitySearch + activityQuery +
            '&limit=100&start=' +
            i * 100 +
            '&excludeChildren=false',
        )
        if (count < 100) break
        if (i === 5) warnings.add('kies Alle activiteiten ophalen om je historiek aan te vullen')
      }
      // Supplement the selected date only. Calling the detail service 84 times would exhaust the budget.
      const night = all.days.find(d => d.date === end)
      if (!delta && !stopped && (night?.temp == null || night.sleepStart == null || night.sleepEnd == null || !night.sleepTimeline))
        await get('nachtdetails', nightPath)
      // A single optional daily reading. Never let a missing feature prevent a normal sync.
      if (wants('age') && !stopped && (ok||delta) && !night?.fitnessAge) {
        try {
          const response = await upstream('/fitnessage-service/fitnessage/v2/' + end, auth)
          if(response.ok)ok++
          if(response.ok && response.status!==204) {
            const raw=await response.json()
            const record=garminRows(raw)[0]
            if (record && (!record.calendarDate || record.calendarDate===end)) {
              const age=parseGarmin({calendarDate:end,fitnessAge:record.fitnessAge,
                achievableFitnessAge:record.achievableFitnessAge})
              if(age.days[0]?.fitnessAge) all=combine(all,age)
            }
          } else if(response.status===429) {stopped=429;warnings.add('fitnessleeftijd')}
        } catch { warnings.add('fitnessleeftijd') }
      }
      if (!ok || (stopped && !(all.days.length + all.acts.length)))
        return problemResponse(stage, stopped || firstProblem || 'PROCESS')
      if (stopped) warnings.add(stopped === 429 ? 'Garmin-limiet bereikt' : 'toegang onderbroken')
      if (delta) all = {
        days: all.days.filter(d=>d.date===end),
        acts: wants('activities') ? all.acts.filter(a=>a.date>=activityStart && a.date<=end) : [],
      }
      return Response.json({ data: all, warnings: [...warnings],...(meter.delay!=null?{retryInSeconds:meter.delay}:{}) }, { headers })
    }
  } catch (error) {
    return problemResponse(stage, problem(error))
  }
}
