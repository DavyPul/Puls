/** @jsxImportSource ./i18n */
import {l,locale} from './locale'
import {useEffect, useEffectEvent, useMemo, useRef, useState, type Dispatch, type SetStateAction} from 'react'
import {Cloud, CloudCheck, CloudOff, Database, RefreshCw, ShieldCheck, Smartphone, Trash2} from 'lucide-react'
import {useApp} from './context'
import {SiteSessionExpired, type Saved} from './store'
import {exchange, Overlap, removeOnline, send, SyncProblem} from './cloud-client'
import {changed, rebase, type JobStatus, type Preference, type Summary} from './cloud-model'
import {number} from './core'

const timestamp=(value:string)=>new Date(value).toLocaleString(locale,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
type Operation = 'connect'|'sync'|'remove'|'inspect'
export function useCloud(state:Saved,set:Dispatch<SetStateAction<Saved>>,ready:boolean,paused:boolean,
  onExpired:()=>void,onSuccess:()=>void,sessionKey:()=>string) {
  const [message,display]=useState('')
  const [issue,warn]=useState('')
  const [overlap,conflict]=useState<Overlap>()
  const [remote,seen]=useState<Summary|null>()
  const [active,working]=useState(false)
  const lock=useRef(false)
  const saved=state.cloud
  const dirty=useMemo(()=>!!saved && changed(state,saved.base),[saved,state])
  const enabled=!!saved

  function detach(){
    if(lock.current) return
    set(s=>({...s,cloud:undefined}))
    conflict(undefined)
    warn('')
    display('')
  }

  async function run(op:Operation,choice?:Preference){
    if(lock.current || !ready || (op==='sync'&&!saved)) return
    lock.current=true
    working(true)
    display(op==='remove'?'Online gegevens wissen…':'Database controleren…')
    warn('')
    try{
      if(op==='inspect') {
        seen(undefined)
        seen((await send({action:'status'})).status)
      } else if(op==='remove') {
        if(!saved) return
        await removeOnline(saved.status)
        set(s=>({...s,cloud:undefined}))
        conflict(undefined)
        seen(null)
      } else {
        const checkpoint=await exchange(state,saved,{
          activate:op==='connect', progress:display,
          resolve:choice && overlap?{choice,status:overlap.status}:undefined
        })
        set(current=>{
          const next=current===state?checkpoint.base:rebase(state,current,checkpoint.base)
          return {...current,...next,cloud:checkpoint,demo:op==='connect'?false:current.demo}
        })
        conflict(undefined)
        seen(checkpoint.status)
      }
      onSuccess()
    } catch(e) {
      if(e instanceof Overlap) {
        conflict(e)
        seen(e.status)
      } else {
        if(e instanceof SiteSessionExpired) onExpired()
        warn(e instanceof SyncProblem||e instanceof SiteSessionExpired?e.message:new SyncProblem('offline').message)
      }
    } finally {
      lock.current=false
      working(false)
      display('')
    }
  }

  const auto=useEffectEvent(()=>{
    if(ready && saved && !lock.current && !paused && !overlap && document.visibilityState!=='hidden') void run('sync')
  })
  // On open and foreground, pull changed rows. Send new local edits after a short quiet window.
  useEffect(()=>{
    if(!enabled || !ready || paused) return
    const refresh=()=>auto()
    const first=window.setTimeout(refresh,100)
    const timer=window.setInterval(refresh,120000)
    window.addEventListener('online',refresh)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{
      clearTimeout(first)
      clearInterval(timer)
      window.removeEventListener('online',refresh)
      document.removeEventListener('visibilitychange',refresh)
    }
  },[enabled,ready,paused])
  useEffect(()=>{
    if(!ready||!dirty||paused||active||issue||overlap) return
    const id=window.setTimeout(()=>auto(),850)
    return ()=>clearTimeout(id)
  },[ready,dirty,state.real,state.pref,state.favoriteKeys,state.last,paused,active,issue,overlap])

  const status=enabled?saved.status:remote
  async function job(type:'start'|'stop'|'status'|'run'){
    if(!saved)throw new SyncProblem('removed')
    try{
      const operation=type==='start'?{type,key:sessionKey()}:{type}
      const result=await send({action:'job',generation:saved.status.generation,operation})
      if(!result.job)throw new SyncProblem('offline')
      return result.job
    }catch(error){
      if(error instanceof SiteSessionExpired)onExpired()
      throw error
    }
  }
  return {run,job,detach,enabled,status,checked:saved?.checked,dirty,issue,overlap,active,message}
}
export type CloudState=ReturnType<typeof useCloud>

export function CloudLink({compact=false}:{compact?:boolean}) {
  const {cloud:c,open}=useApp()
  const Icon=c.issue||c.overlap?CloudOff:c.active?RefreshCw:c.enabled&&!c.dirty?CloudCheck:Cloud
  const status=c.overlap?'Wijzigingen bekijken':c.issue?'Controle nodig':c.active?'Bezig…':c.dirty?'In afwachting':c.enabled?'Actief':'Op dit toestel'
  return <button className={'pulsCloudLink row full'+(compact?' compact':'')} onClick={()=>open('cloud')}>
    <span className="inline"><Icon className={c.active?'rotate':''} size={19}/>Online opslag</span>
    <small>{status}</small>
  </button>
}

const Count=({days,acts}:{days:number;acts:number})=>
    <span className="cloudCount"><b>{number(days)}</b> {days===1?'dag':'dagen'} · <b>{number(acts)}</b> {acts===1?'activiteit':'activiteiten'}</span>

export function CloudPanel(){
  const {cloud:c,real,demo,hidden,busy,open}=useApp()
  const [confirm,ask]=useState(false)
  const [removed,mark]=useState(false)
  const [agreed,agree]=useState(false)
  const inspect=useEffectEvent(()=>{ if(!c.overlap && !busy) void c.run(c.enabled?'sync':'inspect') })
  useEffect(()=>{if(!busy) inspect()},[busy])
  const disabled=c.active||!!busy
  const status=c.status
  const problem=c.issue||c.overlap
  return <>
    <h2 id="modalHeading" className="inline"><Cloud size={24} color="var(--green)"/>Online opslag</h2>
    <div className="stack cloudBox">
      <section className="inset">
        <div className="row wrap">
          <h3 className="inline"><Smartphone size={19}/>Dit toestel</h3>
          <Count days={real.days.length} acts={real.acts.length}/>
        </div>
        <div className="row wrap">
          <h3 className="inline"><Database size={19}/>Puls online</h3>
          {status?<Count days={status.days} acts={status.acts}/>:<span>{status===null?'Nog leeg':c.active?'Controleren…':'Onbekend'}</span>}
        </div>
        <div className="cloudState" role="status" aria-live="polite">
          {c.active?<><RefreshCw className="rotate" size={17}/>{c.message}</>:
          problem?<><CloudOff size={17}/>Controle nodig</>:
          c.enabled ? c.dirty?'Wijzigingen staan klaar':<><CloudCheck size={18}/>Bijgewerkt · {timestamp(c.checked!)}</>:
          removed && status===null?'De online gegevens zijn gewist.':'Dit toestel is nog niet verbonden.'}
        </div>
      </section>
      {demo && <p className="demoNotice">Je ziet de demo. Alleen je eigen gegevens tellen mee. Na het verbinden zie je je eigen overzicht.</p>}
      {!c.enabled && status===null && !real.days.length && !real.acts.length &&
        <p className="demoNotice">Verwacht je hier je historiek? Open Puls dan eerst via het pictogram of de browser waarin je je eigen gegevens ziet. Op een nieuw toestel kun je ook met een lege database starten.</p>}
      {hidden && <p role="alert">Opslag in deze browser lukt niet. Maak eerst een lokale back-up.</p>}
      {c.issue && <p role="alert" className="cloudWarning">{c.issue}</p>}
      {c.overlap && <section className="stack inset">
        <h3>Dezelfde gegevens zijn twee keer gewijzigd</h3>
        <p>Dit geldt voor {c.overlap.conflicts.length} {c.overlap.conflicts.length===1?'onderdeel':'onderdelen'}. Je keuze geldt alleen voor de velden die botsen. Andere wijzigingen worden samengevoegd.</p>
        <small>{c.overlap.conflicts.slice(0,5).map(k=>k.startsWith('d:')?k.slice(2):k.startsWith('a:')?'Activiteit':'Profiel').join(' · ')}</small>
        <button className="btn quiet" disabled={disabled} onClick={()=>void c.run(c.enabled?'sync':'connect','online')}>Online versie gebruiken</button>
        <button className="btn quiet" disabled={disabled} onClick={()=>void c.run(c.enabled?'sync':'connect','device')}>Versie van dit toestel gebruiken</button>
      </section>}
      {!c.enabled && !c.overlap && <>
        <div>
          <h3>{status?'Ook op dit toestel gebruiken':'Je historiek bewaren'}</h3>
          <p>Verbind je gsm en pc met dezelfde privéapp. Puls voegt je eigen gegevens samen. Je houdt ook een kopie in deze browser.</p>
        </div>
        <label className="cloudConsent">
          <input type="checkbox" checked={agreed} onChange={e=>agree(e.target.checked)}/>
          <span>Ik wil mijn gezondheidsmetingen, dagboek, profiel, doelen en activiteiten met eventuele gps-sporen online bewaren en wijzigingen tussen mijn verbonden toestellen delen.</span>
        </label>
        {c.issue && <button className="link" disabled={disabled} onClick={()=>void c.run('inspect')}>Opnieuw controleren</button>}
        <button disabled={disabled||hidden||!agreed||status===undefined} className="btn" onClick={()=>{mark(false);void c.run('connect')}}>
          <Cloud size={19}/>{status?'Dit toestel verbinden':'Online opslag aanzetten'}
        </button>
      </>}
      {c.enabled && <>
        {!c.overlap && <button disabled={disabled} className="btn" onClick={()=>void c.run('sync')}>
          <RefreshCw size={17} className={c.active?'rotate':''}/>Nu bijwerken
        </button>}
        <p>Puls haalt wijzigingen op bij het openen en bewaart je nieuwe invoer automatisch. Verwijderingen worden ook online verwerkt. Maak een eigen back-up als je ze later wilt kunnen terugzetten.</p>
        <p>Open Puls met hetzelfde account op een ander toestel. Kies daar ook <b>Online opslag</b> en verbind het toestel.</p>
      </>}
      {c.enabled && <GarminJobPanel/>}
      <div className="inset cloudInfo">
        <h3 className="inline"><ShieldCheck size={18} color="var(--green)"/>Privé voor jouw account</h3>
        <p>Je online gegevens zijn versleuteld. Alleen als je achtergrondsync inschakelt, bewaart de server ook je Garmin-sleutel. Online gegevens wissen stopt de job en wist het logboek en de serversleutel.</p>
      </div>
      <button className="link" onClick={()=>open('connect',undefined,'files')}>Een eigen back-up maken</button>
      {c.enabled && <details className="entryMore">
        <summary>Opslag beheren</summary>
        <div className="stack">
          <p>Loskoppelen stopt het bijwerken op dit toestel. Je gegevens en de instelling voor achtergrondsync blijven bestaan.</p>
          <button className="btn quiet" disabled={disabled} onClick={()=>{agree(false);ask(false);c.detach()}}>Dit toestel loskoppelen</button>
          {!confirm?<button className="link red" disabled={disabled} onClick={()=>ask(true)}><Trash2 size={16}/>Online gegevens wissen</button>:
            <>
              <p role="alert">Dit wist de online gegevens voor alle toestellen. Je kopieën in browsers en je Garmin-account blijven bestaan. Je moet opnieuw verbinden om weer online te bewaren.</p>
              <button className="btn danger" disabled={disabled} onClick={()=>{mark(true);ask(false);agree(false);void c.run('remove')}}>Ja, mijn online gegevens wissen</button>
              <button className="link" onClick={()=>ask(false)}>Annuleren</button>
            </>}
        </div>
      </details>}
    </div>
  </>
}

export function GarminJobPanel(){
  const {cloud,connected,busy,open,demo}=useApp()
  const [status,show]=useState<JobStatus>()
  const [pending,setPending]=useState(false)
  const [problem,setProblem]=useState('')
  const [now,clock]=useState(()=>Date.now())
  const active=useRef(false)
  async function command(type:'status'|'start'|'stop'|'run'){
    if(active.current)return
    active.current=true
    setPending(true)
    setProblem('')
    try{
      const data=await cloud.job(type)
      show(data)
      clock(Date.now())
      if((type==='start'||type==='run')&&data.succeeded&&!cloud.overlap)void cloud.run('sync')
    }catch(e){
      setProblem(e instanceof SyncProblem?e.message:'Kan de job niet controleren. Vernieuw de status.')
    }finally{
      active.current=false
      setPending(false)
    }
  }
  const refresh=useEffectEvent(()=>{if(document.visibilityState!=='hidden')void command('status')})
  useEffect(()=>{
    refresh()
    const timer=setInterval(()=>refresh(),60000)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh)}
  },[])
  const when=(n:number)=>timestamp(new Date(n).toISOString())
  const disabled=pending || !!busy || cloud.active
  const canStart=connected&&!demo&&!cloud.overlap
  const late=!status?.heartbeat||now-status.heartbeat>25*60000
  const outcomes:Record<string,string>={
    saved:'Gegevens opgehaald',partial:'Een deel van de bronnen kon niet worden opgehaald.',
    empty:'Garmin gaf geen daggegevens terug.',running:'Gegevens ophalen…',ready:'Wacht op de volgende ronde.',
    expired:'Garmin weigerde de sleutel. Koppel Garmin opnieuw.',limited:'Garmin vraagt om te wachten.',
    failed:'Ophalen mislukt. Puls probeert het bij een volgende ronde opnieuw.',
    busy:'Je gegevens veranderden tijdens het opslaan. Puls probeert het later opnieuw.'
  }
  return <section className="stack inset">
    <h3 className="inline"><RefreshCw size={18}/>{l('Achtergrondsync','Background sync','Hintergrundsync','Synchronisation en arrière-plan')}</h3>
    <p>Een gekoppelde planner kan elke 10 minuten de daggegevens ophalen bij Garmin Connect. Je CIRQA moet ze eerst doorsturen.</p>
    {status && <div role="status" className="stack">
      <b>{status.enabled?'Serverkoppeling ingeschakeld':'Serverkoppeling uitgeschakeld'}</b>
      {status.result && outcomes[status.result]&&<small>{outcomes[status.result]}</small>}
      {status.attempted?<small>Laatste poging · {when(status.attempted)}</small>:null}
      {status.succeeded?<small>Laatst opgeslagen · {when(status.succeeded)}</small>:null}
      {status.added&&<>
        <small>Nieuwe meetpunten bij de laatste opslag</small>
        <div className="trio">
          <div><small>Hartslag</small><b>+{status.added.pulse}</b></div>
          <div><small>Body Battery</small><b>+{status.added.battery}</b></div>
          <div><small>Stress</small><b>+{status.added.stress}</b></div>
        </div>
        {(status.added.overview||status.added.average)&&<small>Apart bewaard · {[
          status.added.overview?'laatste Body Battery':'',status.added.average?'gemiddelde stress':''
        ].filter(Boolean).join(' en ')}</small>}
      </>}
      {status.heartbeat?<small>Laatste externe oproep · {when(status.heartbeat)}</small>:null}
      {status.nextTry && status.nextTry>now?<small>Onderbroken tot {when(status.nextTry)}</small>:null}
      {late&&<p className="cloudWarning">Geen recente oproep van de planner. Automatisch ophalen is nog niet bevestigd.</p>}
    </div>}
    {problem&&<small role="alert">{problem}</small>}
    {status?.enabled ? <>
      <small>Stoppen wist de online sleutel en de Garmin-sessie. Je metingen blijven bewaard.</small>
      <button disabled={disabled} className="btn quiet" onClick={()=>void command('run')}>Nu ophalen indien nodig</button>
      <button disabled={pending} className="link red" onClick={()=>void command('stop')}>Stoppen en serversleutel wissen</button>
    </> : status && <>
      <small>Bij het inschakelen bewaart Puls je Garmin-sleutel versleuteld in je privédatabase en haalt het meteen gegevens op. Herhaling vereist een aparte planner. Je kunt de serverkoppeling hier stoppen, ook als je Garmin op dit toestel loskoppelt.</small>
      {canStart ? <button className="btn" disabled={disabled} onClick={()=>void command('start')}>
        {l('Achtergrondsync inschakelen','Enable background sync','Hintergrundsync aktivieren','Activer la synchronisation en arrière-plan')}
      </button>:<button className="link" disabled={disabled} onClick={()=>open('connect')}>Eerst Garmin koppelen</button>}
    </>}
    <button className="link" disabled={pending} onClick={()=>void command('status')}>{pending?'Bezig…':'Status vernieuwen'}</button>
  </section>
}
