import {ticketBox,tokenOK,pauseSeconds} from './garmin-ticket'
import { combine, type Data, empty, shift } from './core'
import { parseGarmin, validDate, garminRows, liveBatterySummary, dateFrom } from './garmin'
import { batteryFirst, liveFormat } from './live-sync'
import { batteryPoint, staleTimeline, type BatteryReports } from './body-battery'
import { localStamp } from './sleep-timeline'
import {parts,recentActivityStart,type Part} from './delta'
import { stepCount } from './steps'
const base = 'https://personal.connectapi.garmin.com'
// Garmin can return only the low/high pair from each chunk. Request 5-minute
// windows, without assuming the device actually recorded anything in them.
const batteryChunks = [288,96,24,0] as const
const privacy = {
  'Cache-Control': 'private, no-store, max-age=0',
  Pragma: 'no-cache',
  'X-Content-Type-Options': 'nosniff',
}
function fail(status: number, message: string) {
  return Response.json({ message }, { status, headers: privacy })
}
const contact = (path: string, auth: string, method = 'GET') =>
  fetch(base + path, {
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
  const error = (http: number, message: string) => fail(http, message + ' (' + code + ')')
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
  if (status === 'TIMEOUT')
    return error(504, 'Het duurde te lang om ' + step + ' af te ronden. Probeer het later opnieuw.')
  if (status === 'FORMAT' || status === 'PROCESS')
    return error(502, 'Puls kon het antwoord bij ' + step + ' niet verwerken.')
  if (status === 'CONNECTION') return error(502, 'Puls kon geen verbinding maken tijdens ' + step + '.')
  return error(502, 'De Garmin-koppeling kreeg een foutmelding tijdens ' + step + '.')
}
// Sites controls access to the private site and supplies these identity headers.
// A mobile webview can have an authenticated visitor without a site-specific ID.
// Authenticate with a supplied key or a short-lived sealed credential bound to the same visitor.
// Never use the email field as an ID to select stored keys or health records.
function hasSiteVisitor(headers: Headers) {
  return Boolean(
    headers.get('oai-authenticated-user-id')?.trim() || headers.get('oai-authenticated-user-email')?.trim(),
  )
}

type Options = {
  ticket?:string
  key?:string
  date?:string
  days?:number
  metric?:'vo2'|'sleep'|'delta'|'steps'
  parts?:Part[]
  file?:string
  cursor?:number
}
export type JobCredential = {key:string;token?:string;expires?:number}

// Internal caller, with the credential decrypted only after claiming the
// collection's lease. Never derive this authority from a browser payload.
export function collectToday(job:JobCredential,date:string){
  return collect({metric:'delta',parts:[...parts]},date,1,job.key,new Headers(),undefined,job)
}

export async function sync(request: Request,secret?:string) {
  const h = request.headers,
    origin = h.get('origin')
  if (
    !origin ||
    origin !== new URL(request.url).origin ||
    h.get('x-cadans') !== 'sync' ||
    h.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json'
  )
    return fail(403, 'Open Puls opnieuw in je browser.')
  if (!hasSiteVisitor(h)) return fail(401, 'Je aanmelding bij Puls is verlopen.')
  const limit=h.has('x-puls-session')?14000:8500
  if (Number(h.get('content-length')) > limit) return fail(413, 'Te groot verzoek.')
  const rawBody=await request.text().catch(()=>'')
  if(new TextEncoder().encode(rawBody).length>limit)return fail(413, 'Te groot verzoek.')
  let parsed:unknown
  try{parsed=JSON.parse(rawBody)}catch{parsed=null}
  const input = parsed as Options | null
  const key = typeof input?.key === 'string' ? input.key.trim() : '',
    end = input?.date || '',
    n = Number(input?.days)
  if (
    (input?.ticket!=null?(!!key||typeof input.ticket!=='string'||input.ticket.length>12000):!/^[!-~]{8,4096}$/.test(key)) ||
    typeof end !== 'string' ||
    !validDate(end) ||
    (input?.metric === 'vo2'
      ? ![28, 84, 182, 365].includes(n) || input.file != null || input.cursor != null
      : input?.metric==='delta'
        ? n!==1 || input.file!=null || input.cursor!=null || !Array.isArray(input.parts) || !input.parts.length ||
          input.parts.length>parts.length || input.parts.some(p=>!parts.includes(p))
      : input?.metric === 'steps'
        ? !Number.isInteger(n) || n < 1 || n > 7 || input.file != null || input.cursor != null || input.parts != null
      : input?.metric === 'sleep'
        ? n !== 1 || input.file != null || input.cursor != null
        : input?.metric !== undefined || ![3, 7, 28, 84].includes(n))
  )
    return fail(400, 'Gebruik een persoonlijke API-sleutel uit Garmin Connect.')
  const cursor = input?.cursor
  if (cursor !== undefined && (!Number.isSafeInteger(cursor) || cursor < 0 || input?.file != null))
    return fail(400, 'Ongeldig startpunt voor de historiek.')
  if(input?.file!=null&&(typeof input.file!=='string'||!/^\d{1,20}$/.test(input.file)))
    return fail(400, 'Ongeldige activiteit.')
  return collect(input!,end,n,key,h,secret)
}

async function collect(input:Options,end:string,n:number,key:string,h:Headers,secret?:string,job?:JobCredential) {
  const cursor=input.cursor
  let stage: Stage = 'AUTH'
  const headers:Record<string,string>={...privacy}
  let delay:number|undefined
  const upstream=async(path:string,auth:string,method='GET')=>{
    const r=await contact(path,auth,method)
    if(r.status===429 || (r.status>=500 && (stage==='AUTH'||r.headers.has('retry-after')))){
      const n=await pauseSeconds(r)
      delay=n===-1||delay===-1?-1:Math.max(n,delay??0)
    }
    return r
  }
  const problemResponse=(phase:Stage,code:Failure)=>{
    const response=unavailable(phase,code)
    if(delay!=null)response.headers.set('X-Puls-Pause',String(delay))
    return response
  }
  try {
    const box=await ticketBox(h,secret)
    let token:string|undefined
    if(job && tokenOK(job.token) && (job.expires??0)>Date.now()){
      token=job.token
    }else if(input?.ticket!=null){
      token=await box?.read(input.ticket)
      if(!token)return fail(409,'De Garmin-sessie is verlopen. Start de synchronisatie opnieuw.')
    }else{
      const start=Date.now()
      const tr=await upstream('/personalapitoken-service/personal-api/personal-api-key/token','ApiKey '+key,'POST')
      if(!tr.ok)return problemResponse(stage,tr.status)
      const raw=(await tr.text()).trim()
      let ttl:number|undefined
      token=raw
      if(raw.startsWith('{')||raw.startsWith('"')){
        const t=JSON.parse(raw)
        token=typeof t==='string'?t:t.access_token||t.accessToken||t.token
        if(t?.expires_in!=null)ttl=Number(t.expires_in)
      }
      if(!tokenOK(token)||ttl!=null&&(!Number.isFinite(ttl)||ttl<=0))return problemResponse(stage,'FORMAT')
      if(job){
        job.token=token
        job.expires=start+Math.min(86400,ttl??86400)*1000-300000
      }
      const issued=await box?.issue(token,start,ttl)
      if(issued&&issued.valid>0){
        headers['X-Puls-Ticket']=issued.ticket
        headers['X-Puls-Valid']=String(issued.valid)
      }
    }
    const auth = 'Bearer ' + token
    if (input?.file != null) {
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
    if (input?.metric === 'sleep') {
      const res = await upstream(nightPath, auth)
      if (res.status===204 || res.status===404) return Response.json({days:[]}, {headers})
      if (!res.ok) return problemResponse(stage, res.status)
      return Response.json({days:readNight(await res.json()).days}, {headers})
    }
    if (input?.metric === 'steps') {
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
    if (input?.metric === 'vo2') {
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
    const today = end === localStamp(Date.now()).slice(0,10)
    const activitySearch = '/activitylist-service/activities/search/activities'
    const primarySummary = '/usersummary-service/usersummary/daily?calendarDate=' + end
    const summaries = '/usersummary-service/v2/dailysummaries'
    const batteryReports:BatteryReports = {}
    let detail = 0
    const battery = (from:string,to:string) => get('energieverloop',
      '/wellness-service/wellness/bodyBattery/reports/daily?startDate='+from+'&endDate='+to,{from,to})

    async function get(name: string, path: string, period?:{from:string;to:string}) {
      if (stopped) return 0
      try {
        const fetchReport = () => upstream(period && batteryChunks[detail]
          ? path+'&chunks='+batteryChunks[detail] : path, auth)
        let r = await fetchReport()
        // Only step down on an explicit parameter rejection. Carry the proven
        // option through the remaining windows of this import.
        while (period && !stopped && delay==null && (r.status===400 || r.status===422) &&
          detail+1<batteryChunks.length && !r.headers.has('retry-after')) {
          await r.body?.cancel()
          detail++
          r = await fetchReport()
        }
        const blankReports = () => {
          if (!period) return
          const checked=Date.now()
          for (let i=0;i<28;i++) {
            const d=shift(period.from,i)
            batteryReports[d]={chunks:batteryChunks[detail],received:0,usable:0,checked}
            if (d===period.to) break
          }
        }
        // The per-night endpoint can use 404 for an as-yet unrecorded night.
        if (r.status === 204 || (path === nightPath && r.status === 404)) {
          blankReports()
          ok++
          return 0
        }
        if (!r.ok) {
          if ([429, 401].includes(r.status) || (job && delay!=null)) stopped = r.status
          if (job && r.status===401) {delete job.token;delete job.expires}
          firstProblem ??= r.status
          warnings.add(name)
          return 0
        }
        const obj = await r.json()
        const payload=name==='weging'?garminRows(obj).sort((a,b)=>String(a.timestampGMT??'').localeCompare(String(b.timestampGMT??''))):obj
        const parsed = path === nightPath ? readNight(obj) : parseGarmin(payload)
        if (period) {
          blankReports()
          parsed.days = parsed.days.filter(d => d.date >= period.from && d.date <= period.to)
          parsed.acts = []
          for (const row of garminRows(obj)) {
            const d=dateFrom(row.calendarDate ?? row.CalendarDate ?? row.date ?? row.summaryDate)
            if (d>=period.from && d<=period.to && batteryReports[d] && Array.isArray(row.bodyBatteryValuesArray))
              batteryReports[d].received+=row.bodyBatteryValuesArray.length
          }
          for (const day of parsed.days) {
            const report=batteryReports[day.date]
            if (report) report.usable=day.batteryReadings?.length ?? 0
          }
        }
        if (today && (path === primarySummary || path.startsWith(summaries+'?')) &&
            !all.days.find(d => d.date === end)?.batterySummary) {
          const day = parsed.days.find(d => d.date === end)
          const summary = liveBatterySummary(payload, end, Date.now())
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
    const delta=input?.metric==='delta'
    const wants=(name:Part)=>!delta||input?.parts?.includes(name)
    // Garmin filters by the activity start, not the date it was approved.
    // Only expand the activity search on today's delta. Historical jobs and
    // all health metrics retain their exact date ranges.
    const activityStart = !job && delta && today && wants('activities') ? recentActivityStart(end) : start
    const activityQuery = '?startDate=' + activityStart + '&endDate=' + end
    // Read the two Body Battery sources first. The remaining Garmin calls can
    // take several seconds, especially when an activity import is in progress.
    await Promise.all([
      wants('summary') && get('laatste dag', primarySummary),
      wants('energy') && battery(end,end),
      job && get('hartslagverloop', '/wellness-service/wellness/dailyHeartRate?date=' + end),
      job && get('stress', '/usersummary-service/stats/stress/daily/'+end+'/'+end),
    ])
    if (delta && wants('summary')) {
      const d = all.days.find(d=>d.date===end)
      const needLatest = today && wants('energy') && !d?.batterySummary &&
        staleTimeline(batteryPoint(d)?.at,Date.now())
      if (d?.steps==null || d.battery==null || needLatest)
        await get('dagoverzicht',summaries+query)
    }
    const current = all.days.find(d=>d.date===end)
    if (today && current?.battery != null && wants('summary') && wants('energy') &&
        h.get('accept') === liveFormat) return batteryFirst(current,finish,headers)
    return await finish()

    async function finish(): Promise<Response> {
      await Promise.all([
        wants('oxygen')&&get('VO₂max', '/metrics-service/metrics/maxmet/daily/' + start + '/' + end),
        !job&&wants('heart')&&get('hartslagverloop', '/wellness-service/wellness/dailyHeartRate?date=' + end),
      ])
      if(delta){
        await Promise.all([
          wants('night')&&get('nachtdetails',nightPath),
          wants('hrv')&&get('HRV','/hrv-service/hrv/'+end),
          wants('weight')&&get('weging','/weight-service/weight/all/'+end+'/'+end),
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
          q = '?startDate=' + a + '&endDate=' + b,
          // The selected day was already sent to the dial. Load earlier
          // timelines in the same bounded windows as the summary import.
          batteryEnd = offset === 0 ? shift(b,-1) : b
        await Promise.all([
          a <= batteryEnd && battery(a,batteryEnd),
          get('dagoverzicht', summaries + q),
          get('slaap', '/sleep-service/sleep/dailySleepSummariesByDate' + q),
          get('HRV', '/hrv-service/hrv/daily/' + a + '/' + b),
          get('stappen', '/usersummary-service/stats/steps/daily/' + a + '/' + b),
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
      return Response.json({ data: all, warnings: [...warnings],
        ...(Object.keys(batteryReports).length?{batteryReports}:{}),
        ...(delay!=null?{retryInSeconds:delay}:{}) }, { headers })
    }
  } catch (error) {
    return problemResponse(stage, problem(error))
  }
}
