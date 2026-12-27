/** @jsxImportSource ./i18n */
import {locale} from './locale'
import {useEffect, useEffectEvent, useMemo, useRef, useState, type Dispatch, type SetStateAction} from 'react'
import {Cloud, CloudCheck, CloudOff, Database, RefreshCw, ShieldCheck, Smartphone, Trash2} from 'lucide-react'
import {useApp} from './context'
import {SiteSessionExpired, type Saved} from './store'
import {exchange, Overlap, removeOnline, send, SyncProblem} from './cloud-client'
import {changed, rebase, type Preference, type Summary} from './cloud-model'
import {number} from './core'

const timestamp=(value:string)=>new Date(value).toLocaleString(locale,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
type Operation = 'connect'|'sync'|'remove'|'inspect'
export function useCloud(state:Saved,set:Dispatch<SetStateAction<Saved>>,ready:boolean,paused:boolean,
  onExpired:()=>void,onSuccess:()=>void) {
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
  return {run,detach,enabled,status,checked:saved?.checked,dirty,issue,overlap,active,message}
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
      <div className="inset cloudInfo">
        <h3 className="inline"><ShieldCheck size={18} color="var(--green)"/>Privé voor jouw account</h3>
        <p>De server versleutelt de inhoud van je gegevens voor opslag. Je Garmin-sleutel blijft buiten de database. Puls haalt nieuwe metingen op als je de app opent met een onthouden Garmin-koppeling.</p>
        <p>Als Puls gesloten is, blijft je online kopie bewaard. Er worden dan geen nieuwe gegevens bij Garmin opgehaald.</p>
      </div>
      <button className="link" onClick={()=>open('connect',undefined,'files')}>Een eigen back-up maken</button>
      {c.enabled && <details className="entryMore">
        <summary>Opslag beheren</summary>
        <div className="stack">
          <p>Loskoppelen stopt het bijwerken op dit toestel. De lokale en online gegevens blijven bestaan.</p>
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
