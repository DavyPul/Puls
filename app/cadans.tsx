/** @jsxImportSource ./i18n */
'use client'
import {clearClimbConsent} from './climb-labels'
import React, { useCallback, useEffect, useEffectEvent, useRef, useState, useMemo } from 'react'
import {
  House,
  Activity as ActivityIcon,
  HeartPulse,
  ChartNoAxesCombined,
  Target,
  RefreshCw,
  CalendarDays,
  ChevronDown,
  Settings,
  X,
  ChevronLeft,
  LoaderCircle,
  Database,
  UserRound,
} from 'lucide-react'
import {
  type Data,
  defined,
  type Feeling,
  type Activity,
  empty,
  demo as seed,
  iso,
  shift,
  label,
  combine,
  dt,
} from './core'
import { healthTabs, type HealthTab, type HealthPatch, type Context, type Page, type View, AppContext } from './context'
import { CloudLink, useCloud } from './cloud'
import { watchReturns, RefreshQueue } from './live-refresh'
import { readLiveSync, type SyncResult } from './live-sync'
import { PullRefresh } from './use-refresh'
import { observeSteps } from './steps'
import { newStepDays, stepGap } from './step-week'
import {gap,hasTrack,mergeLive,nextDetail,selectParts} from './delta'
import {GarminError,book,clearTicket,resumeGarmin,noteLimit,pauseLabel} from './store'
import {hydrate,requiredTracks,TabConflict} from './local-records'
import {locale} from './locale'
import { withMeasurements } from './overview'
import { ThemeToggle } from './theme'
import { Mark } from './visuals'
import { Home } from './dashboard'
import { Secondary, PanelView } from './pages'
import { useInstallation, ArchiveCard } from './install'
import { splitSessions } from './sports'
import {
  type Archive,
  type Saved,

  storeLocal,
  remember,
  forget,
  freshState,
  recall,
  remote,
  SiteSessionExpired,
} from './store'
const nav = [
  ['Vandaag', House],
  ['Activiteiten', ActivityIcon],
  ['Herstel', HeartPulse],
  ['Trends', ChartNoAxesCombined],
  ['Doelen', Target],
] as const
function isToday() {
  return iso(new Date())
}
export default function Puls({ signInPath }: { signInPath: string }) {
  const installation = useInstallation()
  const [loadingArchive, setLoadingArchive] = useState(false)
  const pause = useRef(false)
  const [expired, setExpired] = useState(false)
  function sessionError(error: unknown) {
    if (!(error instanceof SiteSessionExpired)) return false
    setExpired(true)
    toast('')
    return true
  }
  const [state, set] = useState<Saved>(freshState)
  const { real, pref, demo, last, favoriteKeys } = state
  const [opening,explainOpening]=useState<'loading'|'blocked'|'failed'>('loading')
  const [ready, load] = useState(false),
    [today, dayChange] = useState(''),
    [date, dateChange] = useState(''),
    [page, setPage] = useState<Page>('Vandaag')
  const [stack, setStack] = useState<View[]>([]),
    [info, toast] = useState(''),
    [busy, progress] = useState(''),
    [connected, linked] = useState(false),
    [hidden, noStorage] = useState(false)
  const session = useRef(''),
    started = useRef(false),
    working = useRef(false)
  const patch = (p: Partial<Saved>) => set((old) => ({ ...old, ...p }))
  const sample = useMemo(() => (demo && today ? seed(today) : empty), [demo, today])
  const source = demo ? sample : real
  const { sessions, legs } = useMemo(() => splitSessions(source.acts), [source.acts])
  const data = useMemo(() => ({ ...source, acts: sessions }), [source, sessions])
  const day = data.days.find((d) => d.date === date) ?? { date }
  const panel = stack.at(-1)
  const cloud = useCloud(state, set, ready, demo || !!busy || (!!panel && panel.panel!=='activity') || expired || loadingArchive,
    () => setExpired(true), () => setExpired(false), () => session.current)
  function clearModal() {
    setStack([])
  }
  const [section, setSection] = useState<HealthTab>('Coach')
  const [conditionShortcut, setConditionShortcut] = useState(false)
  function go(p: Page, target: HealthTab = 'Coach') {
    if (p === 'Herstel') setSection(target)
    if(p !== 'Trends') setConditionShortcut(false)
    setPage(p)
    clearModal()
    window.scrollTo(0, 0)
  }
  function choose(d: string) {
    dateChange(d)
    clearModal()
    window.scrollTo(0, 0)
  }
  const open: Context['open'] = (panel, key, id) => setStack(s => {
    // Following the quick links between workouts must not grow an endless back stack.
    const existing = panel==='activity' ? s.findIndex(v=>v.panel==='activity' && v.id===id) : -1
    return existing<0 ? [...s,{panel,key,id}] : s.slice(0,existing+1)
  })
  const close = () => setStack((s) => s.slice(0, -1))
  function adopt(d: Data, stamp?: string) {
    set((s) => ({ ...s, real: combine(s.real, d), demo: false, last: stamp || s.last }))
    const newest = [d.days.at(-1)?.date, d.acts[0]?.date]
      .filter((s): s is string => !!s && s <= today)
      .sort()
      .at(-1)
    dateChange(stamp ? today : newest || today)
  }
  function add(d: Data) {
    clearClimbConsent()
    adopt(d)
    clearModal()
    toast(
      [
        d.acts.length ? d.acts.length + (d.acts.length === 1 ? ' activiteit' : ' activiteiten') : '',
        d.days.length ? d.days.length + (d.days.length === 1 ? ' dag' : ' dagen') : '',
      ]
        .filter(Boolean)
        .join(' en ') + ' verwerkt.',
    )
  }
  function saveHealth(patch: HealthPatch) {
    set(s => {
      const current = s.real.days.find(d => d.date === date)
      const day = defined({ ...current, date, ...patch })
      const days = s.real.days.filter(d => d.date !== date)
      if (Object.keys(day).length > 1) days.push(day)
      return {...s, demo:false, real:{...s.real, days:days.sort((a,b)=>a.date.localeCompare(b.date))}}
    })
    clearModal()
    toast('Je gegevens zijn bijgewerkt.')
  }
  function checkin(feeling?: Feeling) {
    set((s) => {
      const prev = s.real.days.find((d) => d.date === date) || { date }
      const updated = { ...prev, feeling }
      if (!feeling) delete updated.feeling
      const days = s.real.days.filter((d) => d.date !== date)
      if (Object.keys(updated).length > 1) days.push(updated)
      return {
        ...s,
        demo: false,
        real: { ...s.real, days: days.sort((a, b) => a.date.localeCompare(b.date)) },
      }
    })
    clearModal()
    toast(feeling ? 'Je check-in is bewaard.' : 'Check-in verwijderd.')
  }
  async function fetchArchive(key: string, start?: Archive) {
    setLoadingArchive(true)
    pause.current = false
    let rec: Archive = start?.next != null ? start : { next: 0, seen: 0, skipped: 0, updated: '' }
    patch({ archive: rec })
    while (rec.next != null && !pause.current) {
      progress('Historiek ophalen · ' + rec.seen.toLocaleString(locale) + ' verwerkt')
      const startedAt = Date.now()
      const res = await remote(key, today, 7, undefined, rec.next)
      const part = (await res.json()) as { data: Data; next: number | null; skipped: number }
      const tail = part.data.acts.at(-1)?.id
      if (
        part.next != null &&
        (!Number.isSafeInteger(part.next) || part.next <= rec.next || !tail || tail === rec.tail)
      )
        throw new Error('Garmin stuurde geen nieuwe pagina. Je kunt later hervatten.')
      const checkpoint: Archive = {
        next: part.next,
        seen: rec.seen + part.data.acts.length,
        skipped: rec.skipped + part.skipped,
        updated: new Date().toISOString(),
        tail,
      }
      rec = checkpoint
      set((s) => ({ ...s, real: combine(s.real, part.data), archive: checkpoint, demo: false }))
      setExpired(false)
      if (rec.next != null && !pause.current)
        await new Promise((resolve) => setTimeout(resolve, Math.max(300, 3800 - (Date.now() - startedAt))))
    }
    return (
      (rec.next != null ? 'Import gepauzeerd. ' : 'Historiek opgehaald. ') +
      rec.seen.toLocaleString(locale) +
      ' activiteiten verwerkt.' +
      (rec.skipped ? ' ' + rec.skipped + ' vermeldingen overgeslagen.' : '')
    )
  }
  function reportFailure(e: unknown) {
    throttle(e)
    if (!sessionError(e))
      toast(
        e instanceof Error && e.name !== 'TypeError'
          ? e.message
          : 'De verbinding is onderbroken. Probeer het later opnieuw.',
      )
  }
  async function getArchive() {
    if (working.current) return
    if (!session.current) {
      open('connect')
      return
    }
    working.current = true
    try {
      toast(await fetchArchive(session.current, state.archive))
    } catch (e) {
      reportFailure(e)
    } finally {
      working.current = false
      setLoadingArchive(false)
      progress('')
    }
  }
  function showBattery(d:Data['days'][number]) {
    // The full delta is merged again on completion. Its general sync time
    // must not change until the rest of the response has arrived.
    set(s=>({...s,real:combine(s.real,{days:[d],acts:[]})}))
  }
  async function request(k = '', keep = false, n = 1, end = today) {
    if(n===1 && !k && end===today)return refreshLive(true)
    if(n===1 && k)n=7
    if (working.current) return
    const key = k.trim() || session.current
    if (!key) {
      open('connect')
      return
    }
    if(k.trim()){resumeGarmin();cooldown.current=0}
    working.current = true
    progress('Garmin wordt bijgewerkt…')
    try {
      const full = n === 0
      const live = !k.trim() && !demo && end === isToday()
      const response = await remote(key, end, full ? 84 : n, undefined, undefined, undefined, undefined, live)
      const result = await readLiveSync(response,end,d=>{if(live && key===session.current)showBattery(d)})
      if (result.batteryReports)
        set(s=>({...s,ledger:{...s.ledger,battery:{...s.ledger?.battery,...result.batteryReports}}}))
      setExpired(false)
      session.current = key
      lastAuto.current=queue.current.timestamp()
      cooldown.current=warningPause(result)
      issue(cooldown.current?pauseLabel(cooldown.current):'')
      linked(true)
      if (k.trim()) {
        await forget().catch(() => {})
        if (keep)
          try {
            await remember(key)
          } catch {
            result.warnings.push('sleutel alleen in deze sessie')
          }
      }
      const count = result.data.acts.length,
        dn = result.data.days.length
      if (count + dn) {
        if (end === today) {
          const now = new Date()
          adopt(observeSteps(result.data, now), now.toISOString())
        } else set((s) => ({ ...s, real: combine(s.real, result.data), demo: false }))
        if (k.trim()) go('Vandaag')
      } else {
        patch({ demo: false, ...(end === today ? { last: new Date().toISOString() } : {}) })
        if (k.trim()) go('Vandaag')
      }
      const message =
        (count + dn
          ? 'Bijgewerkt · ' + count + ' activiteiten en ' + dn + ' dagen.'
          : 'Geen metingen gevonden in dit tijdvak.') +
        (result.warnings.length ? ' Onvolledig: ' + result.warnings.join(', ') + '.' : '')
      if (
        full &&
        !result.warnings.some((w) => w === 'Garmin-limiet bereikt' || w === 'toegang onderbroken')
      ) {
        const msg = await fetchArchive(key, state.archive)
        toast(msg + (result.warnings.length ? ' Sommige dagmetingen ontbreken.' : ''))
      } else {
        if (full && !state.archive) patch({ archive: { next: 0, seen: 0, skipped: 0, updated: '' } })
        toast(message)
      }
    } catch (e) {
      reportFailure(e)
    } finally {
      setLoadingArchive(false)
      working.current = false
      progress('')
    }
  }
  async function disconnect() {
    if (working.current) return
    await forget().catch(() => noStorage(true))
    clearTicket()
    cooldown.current=0
    session.current = ''
    linked(false)
    toast('Koppeling op dit toestel verwijderd.')
  }
  async function syncBattery() {
    if (working.current) return
    const key=session.current
    if (!key || demo) return open('connect')
    if (queue.current.paused(cooldown.current)) return toast(syncIssue||'Garmin vraagt even te wachten.')
    if (fetchingBattery.current===date) return toast('Puls haalt deze tijdlijn al op.')
    working.current=true
    progress('Body Battery ophalen…')
    try {
      const res=await remote(key,date,1,undefined,undefined,'delta',['energy'])
      const result=await res.json() as SyncResult
      if (key!==session.current) return
      const until=warningPause(result)
      if (until) {cooldown.current=until;issue(pauseLabel(until));return}
      const report=result.batteryReports?.[date]
      set(s=>({...s,real:combine(s.real,result.data),
        ledger:{...s.ledger,battery:{...s.ledger?.battery,[date]:report??null}}}))
      toast(report?.usable ? 'Body Battery bijgewerkt voor '+label(date)+'.' :
        'Geen bruikbare tijdstippen ontvangen. Eerdere metingen blijven bewaard.')
    } catch (e) {
      throttle(e)
      reportFailure(e)
    } finally {
      working.current=false
      progress('')
    }
  }
  async function syncNight() {
    if (working.current) return
    if (!session.current) return open('connect')
    if (queue.current.paused(cooldown.current)) return toast('Garmin vraagt even te wachten.')
    if (fetchingNight.current===date) return toast('Puls haalt deze nacht al op.')
    working.current = true
    progress('Slaapgegevens ophalen…')
    try {
      const res = await remote(session.current, date, 1, undefined, undefined, 'sleep')
      const {days} = await res.json() as {days: Data['days']}
      setExpired(false)
      const now=queue.current.timestamp()
      set(s => ({ ...s, real: combine(s.real, {days, acts: []}),
        ledger:{...s.ledger,sleep:{...s.ledger?.sleep,[date]:now}} }))
      if (days.length) {
        toast(days[0].sleepTimeline ? 'Slaapfasen bijgewerkt voor '+label(date)+'.' :
          'Nacht tot '+label(date)+' bijgewerkt. Garmin gaf geen tijdstippen per fase door.')
      } else toast('Voor deze nacht heeft Garmin geen gegevens doorgegeven.')
    } catch (e) {
      throttle(e)
      reportFailure(e)
    } finally {
      working.current = false
      progress('')
    }
  }
  async function syncOxygen(span: number) {
    if (working.current) return
    if (!session.current) {
      open('connect')
      return
    }
    working.current = true
    progress('VO₂max ophalen…')
    try {
      const res = await remote(session.current, date, span, undefined, undefined, 'vo2')
      const {days} = await res.json() as {days: Data['days']}
      setExpired(false)
      if (days.length) {
        set(s => ({ ...s, real: combine(s.real, {days, acts: []}) }))
        toast('VO₂max bijgewerkt voor ' + days.length + (days.length===1 ? ' dag.' : ' dagen.'))
      } else toast('Geen VO₂max-schattingen ontvangen voor de gekozen periode.')
    } catch (e) {
      reportFailure(e)
    } finally {
      working.current = false
      progress('')
    }
  }
  const backfill=useRef(false), cooldown=useRef(0), lastAuto=useRef(0)
  const queue=useRef(new RefreshQueue())
  const [syncIssue,issue]=useState('')
  const [pending,setPending]=useState('')
  function warningPause({warnings,retryInSeconds}:{warnings:string[];retryInSeconds?:number}){
    if(warnings.includes('toegang onderbroken')){clearTicket();return noteLimit(-1)}
    if(retryInSeconds!=null||warnings.includes('Garmin-limiet bereikt'))return noteLimit(retryInSeconds)
    return 0
  }
  function throttle(err:unknown) {
    if(err instanceof GarminError && err.until){
      cooldown.current=err.until
      issue(err.status===403?'Controleer je Garmin-sleutel en verbind opnieuw.':pauseLabel(err.until))
    }
  }
  async function refreshLive(manual=false){
    if(expired)return
    if(!session.current||demo){if(manual)open('connect');return}
    if(!queue.current.request(working.current,cooldown.current,Date.now())){
      if(manual&&!working.current)toast(syncIssue||'Garmin vraagt even te wachten.')
      return
    }
    lastAuto.current=queue.current.timestamp()
    const end=isToday()
    if(today!==end){dayChange(end);if(date===today)dateChange(end)}
    if(manual && page==='Vandaag' && !panel && date!==end)dateChange(end)
    const key=session.current
    working.current=true
    progress('Garmin synchroniseren…')
    try{
      const cached=real.days.find(d=>d.date===end)
      const wanted=selectParts(cached,true).filter(p=>!['night','hrv','age'].includes(p)||!cached?.sleep||
        Date.now()-(state.ledger?.sleep?.[end]??0)>3*3600000)
      const res=await remote(key,end,1,undefined,undefined,'delta',wanted,true)
      const {data:patchData,warnings,retryInSeconds,batteryReports}=await readLiveSync(res,end,d=>{
        if(key===session.current)showBattery(d)
      })
      if(key!==session.current)return
      const measured=patchData.days.find(d=>d.date===end)
      const now=Date.now()
      const prev=last && Number.isFinite(Date.parse(last))?iso(new Date(last)):end
      const limited=warningPause({warnings,retryInSeconds})
      if(limited)cooldown.current=limited
      const problems=warnings.filter(w=>!['weging','vocht','zuurstof','HRV','fitnessleeftijd','nachtdetails'].includes(w))
      const message=limited?pauseLabel(limited):problems.length?'Onvolledig · '+problems.join(', '):
        !measured?'Vandaag nog geen metingen ontvangen.':!measured.battery?'Geen nieuwe Body Battery ontvangen.':''
      issue(message)
      set(s=>{
        const ledger=s.ledger??{}
        return {...s,real:mergeLive(s.real,observeSteps(patchData, new Date(now)),end),last:measured&&!limited?new Date(now).toISOString():s.last,
          ledger:{...ledger,through:ledger.through??prev,
            battery:batteryReports?{...ledger.battery,...batteryReports}:ledger.battery,
            sleep:wanted.includes('night')&&!warnings.includes('nachtdetails')&&!limited?
              {...ledger.sleep,[end]:now}:ledger.sleep}}
      })
      if(manual||limited)toast(message||'Garmin bijgewerkt')
    }catch(err){
      issue('Sync mislukt · bewaarde gegevens')
      throttle(err)
      reportFailure(err)
    }finally{working.current=false;progress('')}
  }
  async function fileFor(a:Activity,key:string) {
    const res=await remote(key,isToday(),3,a.garminId)
    const {parseFile}=await import('./import')
    const bytes=await res.arrayBuffer()
    // Some original downloads are a ZIP containing GPX/TCX, or the bare XML.
    const head=new TextDecoder().decode(bytes.slice(0,1000))
    const ext=/<gpx[\s>]/i.test(head)?'gpx':/<TrainingCenterDatabase/i.test(head)?'tcx':'fit'
    const parsed=await parseFile(new File([bytes],'garmin.'+ext))
    const file = parsed.acts.find(p=>p.sport===a.sport && p.clock===a.clock)||
      parsed.acts.find(p=>p.sport===a.sport)||parsed.acts[0]
    const intervals = parsed.days.flatMap(({date, stepIntervals}) =>
      stepIntervals && (date === a.date || date === shift(a.date, 1)) ? [{date, stepIntervals}] : [])
    return {file, intervals}
  }
  async function collect(a:Activity,manual:boolean){
    const key=session.current
    if(!key||!a.garminId)return
    setPending(a.id)
    try{
      const {file, intervals}=await fileFor(a,key)
      if(key!==session.current)return
      const track=!!file && hasTrack(file)
      const available=!!file && (!!file.points?.length||!!file.fitSets?.length)
      set(s=>({...s,real:{...s.real,
        days: intervals.length ? combine({days:s.real.days,acts:[]},{days:intervals,acts:[]}).days : s.real.days,
        acts:s.real.acts.map(old=>{
        if(old.id!==a.id || old.garminId!==a.garminId)return old
        const updated=available?withMeasurements(old,file):old
        if(hasTrack(old)&&!track)updated.points=old.points
        return {...updated,detailState:hasTrack(updated)?'done':'no-gps',retryAt:undefined}
      })}}))
      if(manual)toast(track?'Route bijgewerkt':available?'Meetpunten ontvangen zonder gps.':'Geen gps in het Garmin-bestand.')
    }catch(err){
      if(key!==session.current)return
      throttle(err)
      if(sessionError(err))return
      const status=err instanceof GarminError?err.status:0
      if(status!==429 && status!==403){
        const missing=status===404 || status===413
        const retryAt=Date.now()+(missing?86400000*7:3600000)
        set(s=>({...s,real:{...s.real,acts:s.real.acts.map(old=>old.id===a.id?
          {...old,detailState:missing?'unavailable':'failed',retryAt}:old)}}))
      }
      if(manual)reportFailure(err)
    }finally{setPending('')}
  }
  async function syncDetail(a:Activity) {
    if(!session.current)return open('connect')
    if(pending||working.current||Date.now()<cooldown.current)return
    working.current=true
    progress('Route ophalen…')
    try{await collect(a,true)}finally{working.current=false;progress('')}
  }
  const turn=useRef(0), nextDayCheck=useRef(0), fetchingNight=useRef('')
  const fetchingBattery=useRef('')
  const retrySteps = useRef(0)
  const stepViews = useRef<{ home?:string, detail?:string }>({})
  const watchStepWeek = useCallback((start:string, detailed:boolean) => {
    const view = detailed ? 'detail' : 'home'
    stepViews.current[view] = start
    return () => { delete stepViews.current[view] }
  }, [])
  const work=useEffectEvent(async()=>{
    const key=session.current
    if(!ready||demo||!key||expired||working.current||backfill.current||cloud.active||cloud.overlap||
      document.hidden||!navigator.onLine||Date.now()<cooldown.current)return
    const focus=panel?.panel==='activity'?panel.id:undefined
    const job=Date.now()<nextDayCheck.current?undefined:gap(real,state.ledger??{},last,today,date,
      page==='Herstel'&&section==='Slaap',Date.now(),page==='Herstel'&&section==='Energie')
    const activity=nextDetail(real.acts,focus,Date.now())
    const visibleWeek = panel?.panel === 'metric' && panel.key === 'steps' ? stepViews.current.detail :
      !panel && page === 'Vandaag' ? stepViews.current.home : undefined
    const span = visibleWeek && Date.now() >= retrySteps.current && job?.kind !== 'close' ? stepGap(real.days, visibleWeek, today, state.ledger?.steps) : undefined
    backfill.current=true
    try{
      if (span) {
        const res = await remote(key, span.end, span.dates.length, undefined, undefined, 'steps')
        const {days} = await res.json() as {days: Data['days']}
        if (key !== session.current) return
        const now = Date.now()
        set(s => {
          const fresh = newStepDays(s.real.days, span.dates, days)
          const steps = {...s.ledger?.steps}
          for (const date of span.dates) steps[date] = now
          return {...s, ledger:{...s.ledger,steps},
            real: fresh.length ? combine(s.real, {days:fresh, acts:[]}) : s.real}
        })
      } else if(activity && (!job||activity.id===focus||(job.kind!=='night'&&job.kind!=='battery'&&turn.current++%3!==2))){
        await collect(activity,false)
      }else if(job){
        if(job.parts.includes('night'))fetchingNight.current=job.date
        if(job.parts.includes('energy'))fetchingBattery.current=job.date
        nextDayCheck.current=Date.now()+(job.kind==='night'?5000:15000)
        const res=await remote(key,job.date,1,undefined,undefined,'delta',job.parts)
        const {data:d,warnings,retryInSeconds,batteryReports}=await res.json() as SyncResult
        if(key!==session.current)return
        const now=Date.now()
        if(warnings.some(w=>['activiteiten','laatste dag','dagoverzicht'].includes(w)))nextDayCheck.current=now+600000
        const until=warningPause({warnings,retryInSeconds})
        if(until){cooldown.current=until;issue(pauseLabel(until));return}
        set(s=>{
          const l=s.ledger??{}
          const checked=job.kind==='night'||job.kind==='battery'?l.checked:{...l.checked,[job.date]:now}
          const battery=job.parts.includes('energy') ? {...l.battery,[job.date]:batteryReports?.[job.date]??null} : l.battery
          const sleep=job.parts.includes('night')?{...l.sleep,[job.date]:now}:l.sleep
          return {...s,real:combine(s.real,d),ledger:{...l,checked,sleep,battery,
            ...(job.kind==='close'&&!warnings.some(w=>['activiteiten','laatste dag','dagoverzicht'].includes(w))?{through:shift(job.date,1),closed:job.date}:{})}}
        })
      }
    }catch(err){
      if(key!==session.current)return
      throttle(err)
      if(span)retrySteps.current = Date.now() + 600000
      if(!sessionError(err) && !span)cooldown.current=Math.max(cooldown.current,Date.now()+60000)
    }finally{backfill.current=false;fetchingNight.current='';fetchingBattery.current=''}
  })
  useEffect(()=>{
    if(!ready||!connected||demo||expired)return
    const first=setTimeout(()=>void work(),panel?.panel==='activity'?300:2000)
    const loop=setInterval(()=>void work(),5200)
    return ()=>{clearTimeout(first);clearInterval(loop)}
  },[ready,connected,demo,expired,panel?.panel,panel?.id,date,page,section])
  function edit(a: Activity) {
    set((s) => ({ ...s, real: { ...s.real, acts: s.real.acts.map((old) => (old.id === a.id ? a : old)) } }))
  }
  function remove(id: string) {
    set((s) => ({ ...s, real: { ...s.real, acts: s.real.acts.filter((a) => a.id !== id) } }))
    clearModal()
    toast('Activiteit uit Puls verwijderd.')
  }
  function reset() {
    if (working.current || cloud.active) return
    // Keep old activities. Only an explicit reset clears legacy local drafts.
    for(const key of ['puls-draft','puls-cirqa'])void storeLocal(key).catch(()=>noStorage(true))
    try{localStorage.removeItem('puls.maps.browser.v1')}catch{}
    clearClimbConsent()
    cloud.detach()
    void disconnect()
    set({ ...freshState(),epoch:crypto.randomUUID() })
    dateChange(today)
    go('Vandaag')
  }
  function switchDemo(b: boolean) {
    clearClimbConsent()
    patch({ demo: b })
    dateChange(today)
    go(page === 'Trends' ? 'Trends' : 'Vandaag')
  }
  useEffect(() => {
    if (started.current) return
    started.current = true
    document.documentElement.lang=locale
    ;(async () => {
      try {
        const st = await (await book(()=>explainOpening('blocked'))).read()
        if (st) set(st)
        try {
          const key = await recall()
          if (key) {
            session.current = key
            linked(true)
          }
        } catch {
          toast('Koppel Garmin opnieuw op dit toestel.')
        }
      } catch {
        explainOpening('failed')
        return
      }
      {
        const now = isToday()
        dayChange(now)
        const target = new URLSearchParams(location.search).get('view')
        if(target==='klimtest'||location.hash.startsWith('#/klimtest/')){setPage('Activiteiten');setStack([{panel:'klimtest'}])}
        if(target==='nieuw')setStack([{panel:'lab'}])
        if(target==='achtergrond')setStack([{panel:'settings'}])
        if(target==='bestanden')setStack([{panel:'connect',id:'files'}])
        if (target === 'herstel') setPage('Herstel')
        if (target === 'doelen') setPage('Doelen')
        const tab = healthTabs.find(t => t.toLowerCase() === target)
        if (tab) { setSection(tab); setPage('Herstel') }
        if (target === 'opslag') setStack([{panel:'cloud'}])
        if (target === 'bronnen') setStack([{panel:'sources'}])
        if (target === 'conditie') {setConditionShortcut(true); setPage('Trends')}
        if (target === 'activiteiten') setPage('Activiteiten')
        if (target === 'installeren') {
          setStack([{ panel: 'install' }])
          history.replaceState(history.state, '', '/')
        }
        dateChange(now)
        load(true)
      }
    })()
  }, [])
  const pendingWrites=useRef(0)
  const bus=useRef<BroadcastChannel|null>(null)
  const tracks=useMemo(()=>demo&&panel?.panel!=='cloud'?[]:requiredTracks(real.acts,panel?.panel,panel?.id),[demo,real.acts,panel])
  const [failedTracks,failTrack]=useState<string[]>()
  const unavailable=failedTracks===tracks
  const refreshDue=useRef(false)
  const reread=useEffectEvent(async(force=false)=>{
    if(!ready||hidden)return
    if(pendingWrites.current||working.current||cloud.active){refreshDue.current=true;reloadNeeded.current||=force;return}
    refreshDue.current=false
    reloadNeeded.current=false
    try{
      const db=await book()
      if(!force&&!await db.changed())return
      const result=await db.read(()=>pendingWrites.current===0)
      if(!result&&pendingWrites.current){refreshDue.current=true;reloadNeeded.current||=force}
      if(result&&!pendingWrites.current){set(result);toast(force?new TabConflict().message:'Wijzigingen uit een ander venster geladen.')}
    }catch{noStorage(true)}
  })
  useEffect(()=>{
    if(!ready)return
    const refresh=()=>void reread()
    const channel=typeof BroadcastChannel!=='undefined'?new BroadcastChannel('cadans-private-v2'):null
    bus.current=channel
    channel?.addEventListener('message',refresh)
    window.addEventListener('focus',refresh)
    return ()=>{channel?.close();bus.current=null;window.removeEventListener('focus',refresh)}
  },[ready])
  const reloadNeeded=useRef(false)
  useEffect(()=>{
    if(!busy&&!cloud.active&&!loadingArchive&&refreshDue.current)void reread(reloadNeeded.current)
  },[busy,cloud.active,loadingArchive])
  useEffect(()=>{
    if(!ready||hidden)return
    pendingWrites.current++
    void book().then(db=>db.save(state)).then(result=>{
      if(result.written)bus.current?.postMessage(result.revision)
      if(result.review)reloadNeeded.current=true
    }).catch(err=>{
      if(err instanceof TabConflict)reloadNeeded.current=true
      else noStorage(true)
    }).finally(()=>{
      if(--pendingWrites.current===0&&(reloadNeeded.current||refreshDue.current))void reread(reloadNeeded.current)
    })
  },[state,ready,hidden])
  useEffect(()=>{
    if(!tracks.length)return
    let cancelled=false
    void book().then(db=>db.paths(tracks)).then(paths=>{
      if(!cancelled)set(s=>({...s,real:hydrate(s.real,paths)}))
    }).catch(e=>{if(!cancelled){failTrack(tracks);if(e instanceof TabConflict)void reread(true)}})
    return ()=>{cancelled=true}
  },[tracks])
  const syncOnWake = useEffectEvent((reason:'start'|'return'|'timer'|'retry')=>{
    if(document.hidden)return
    const current=isToday()
    if(current!==today){if(date===today)dateChange(current);dayChange(current)}
    if(reason==='return' && page==='Vandaag' && !panel && date!==current)dateChange(current)
    if(demo || expired || !session.current || !navigator.onLine)return
    // Connecting Garmin already fetched today's data. This guard only applies
    // when the effect is installed, never when returning from another app.
    if(reason==='start' && Date.now()-lastAuto.current<1200)return
    if(reason==='timer' && !queue.current.pending && today===current && Date.now()-lastAuto.current<300000)return
    if(reason==='retry' && !queue.current.pending)return
    void refreshLive()
  })
  useEffect(()=>{
    if(!ready)return
    if(demo || !connected)queue.current.clear()
    const start=window.setTimeout(()=>syncOnWake('start'),0)
    const stop=watchReturns(window,document,()=>syncOnWake('return'))
    const timer=window.setInterval(()=>syncOnWake('timer'),60000)
    return ()=>{clearTimeout(start);clearInterval(timer);stop()}
  },[ready,demo,connected])
  useEffect(()=>{
    if(!ready||busy||expired||!queue.current.pending)return
    const retry=window.setTimeout(()=>syncOnWake('retry'),0)
    return ()=>clearTimeout(retry)
  },[ready,busy,expired])
  useEffect(() => {
    if (!info) return
    const id = setTimeout(() => toast(''), 7300)
    return () => clearTimeout(id)
  }, [info])
  const modalOpen = !!panel
  useEffect(() => {
    if (!modalOpen) return
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
    }
  }, [modalOpen])
  const ctx: Context = {
    cloud,
    data,
    day,
    real,
    date,
    today,
    demo,
    pref,
    page,
    section,
    conditionShortcut,
    saveHealth,
    go,
    choose,
    open,
    close,
    toast,
    settings: (p) => patch({ pref: p }),
    edit,
    remove,
    add,
    switchDemo,
    reset,
    busy,
    connected,
    legs,
    checkin,
    installation,
    archive: state.archive,
    loadingArchive,
    stopArchive: () => {
      pause.current = true
      progress('Huidige reeks afronden…')
    },
    getArchive,
    last,
    request,
    disconnect,
    watchStepWeek,
    syncNight,
    syncBattery,
    batteryReport:state.ledger?.battery?.[date],
    syncOxygen,
    syncDetail,
    pending,syncIssue,
    favoriteKeys,
    pin: (favoriteKeys) => patch({ favoriteKeys }),
    hidden,
  }
  if(!ready && opening!=='loading')return (
    <main className="inset stack" role="alert" style={{maxWidth:460,margin:'12vh auto'}}>
      <h2>Puls v27</h2>
      <p>{opening==='blocked'?'Sluit de andere vensters van Puls op dit toestel. De update gaat daarna automatisch verder.':
        'Je lokale gegevens konden niet worden geopend. Wis je browsergegevens niet. Controleer de vrije opslagruimte en probeer opnieuw.'}</p>
      {opening==='failed'&&<button className="btn" onClick={()=>location.reload()}>Opnieuw proberen</button>}
    </main>
  )
  if (!ready)
    return (
      <div className="loader launch">
        <svg viewBox="0 0 180 110" aria-hidden="true"><path pathLength="1" d="M5 70 Q37 73 43 54 T68 39 L83 78 L98 12 L109 64 L129 48 Q140 41 156 56 T174 29"/></svg>
        <span><Mark /> Puls</span>
      </div>
    )
  const signIn = (
    <div role="alert" className={panel ? 'flash login-prompt' : 'alert login-prompt'}>
      <strong>Je aanmelding bij Puls is verlopen.</strong>
      <span>Meld je aan met je ChatGPT-account en probeer de synchronisatie opnieuw.</span>
      <a className="btn" href={signInPath} target="_top">
        Aanmelden met ChatGPT
      </a>
    </div>
  )
  const home = page === 'Vandaag'
  const detail = page === 'Herstel' && section !== 'Coach'
  const title = detail ? (section === 'Energie' ? 'Body Battery' : section) : page
  return (
    <AppContext.Provider value={ctx}>
      <PullRefresh blocked={!!panel||!!busy} run={()=>void refreshLive(true)}/>
      <header className={home ? 'homeHeader' : ''}>
        <div className="container head">
          <button
            className="logo"
            onClick={() => {
              dateChange(today)
              go('Vandaag')
            }}
          >
            <Mark />
            Puls
          </button>
          <nav aria-label="Hoofdnavigatie">
            {nav.map(([title, I]) => (
              <button
                key={title}
                aria-current={page === title ? 'page' : undefined}
                onClick={() => {
                  if (title === 'Vandaag') dateChange(today)
                  go(title)
                }}
              >
                <I size={20} />
                {title}
              </button>
            ))}
          </nav>
          <div className="actions">
            {demo && (
              <button className="demo" aria-label="Demodata" onClick={() => open('connect')}>
                <Database size={14} />
                <span>Demo<span className="suffix">data</span></span>
              </button>
            )}
            <ThemeToggle />
            <button className="avatar" aria-label="Overzicht en profiel" onClick={() => open('overview')}>
              {pref.name.slice(0, 1).toUpperCase() || <UserRound />}
            </button>
          </div>
        </div>
      </header>
      <main className={home ? 'container homeMain' : 'container'}>
        {!home && <div className="pagehead">
          <div className="viewTitle">
            {detail && <button className="iconbtn" aria-label="Terug naar herstel" onClick={()=>go('Herstel')}><ChevronLeft/></button>}
            <h1>{title}</h1>
          </div>
          <button className="date" onClick={() => open('calendar')} aria-label={'Datum wijzigen, '+label(date,'full')}>
            <CalendarDays size={17} />
            {label(date, dt(date).getFullYear() === dt(today).getFullYear()?'short':'full')}
            <ChevronDown size={16} />
          </button>
        </div>}
        {expired && !panel && signIn}
        {cloud.enabled && (cloud.issue || cloud.overlap) && !expired && <CloudLink compact/>}
        {hidden && (
          <p role="alert" className="alert">
            Opslag is hier niet beschikbaar. Exporteer een back-up vóór je dit scherm sluit.
          </p>
        )}
        {!home && page !== 'Activiteiten' && !demo && (loadingArchive || (!busy && state.archive?.next != null)) && (
          <ArchiveCard compact />
        )}
        {page === 'Vandaag' ? <Home /> : <Secondary key={page + date} />}
        <footer>
          <button onClick={() => open('connect')}>
            <RefreshCw size={16} className={busy?'rotate':''}/>
            {demo
              ? 'Je bekijkt voorbeeldgegevens'
              : last
                ? 'Laatste Garmin-sync op ' + new Date(last).toLocaleString(locale)
                : 'Je gegevens staan op dit toestel'}
          </button>
          <button onClick={() => open('cloud')}>
            <Database size={16}/> {cloud.enabled ? cloud.dirty ? 'Opslag in afwachting' : 'Opslag online' : 'Online opslag'}
          </button>
          <button onClick={() => open('lab')}>Wat is nieuw?</button>
          <button onClick={() => open('settings')}>
            <Settings size={16} /> Instellingen · Puls v27
          </button>
        </footer>
      </main>
      {panel && (
        <Dialog activity={panel.panel==='activity'} back={stack.length > 1} close={close} dismiss={clearModal} key={stack.length+':'+panel.panel+':'+(panel.id??'')}>
          {tracks.length? <p role="status">{unavailable?'Het spoor kon niet worden geladen. Sluit dit venster en probeer opnieuw.':'Meetpunten laden…'}</p>:<PanelView view={panel} />}
          {expired && !busy && (panel.panel === 'connect' || panel.panel === 'activity' || panel.panel === 'cloud') && signIn}
          {!loadingArchive && (busy || info) && (
            <div className="flash" role="status">
              {busy || info}
            </div>
          )}
        </Dialog>
      )}
      {!panel && !loadingArchive && (busy || info) && (
        <button className="toast" role="status" onClick={() => toast('')}>
          {busy && <LoaderCircle className="rotate" size={16} />}
          {busy || info}
        </button>
      )}
    </AppContext.Provider>
  )
}
function Dialog({
  activity,
  back,
  close,
  dismiss,
  children,
}: {
  activity: boolean
  back: boolean
  close: () => void
  dismiss: () => void
  children: React.ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={activity?'trainingDialog':undefined}
      aria-labelledby="modalHeading"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) dismiss()
      }}
    >
      <div className="sheet">
        <div className="dialogTools">
          {activity && <ThemeToggle />}
          {back && (
            <button aria-label="Terug" onClick={close}>
              <ChevronLeft />
            </button>
          )}
          <button aria-label="Sluiten" onClick={dismiss}>
            <X size={21} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
