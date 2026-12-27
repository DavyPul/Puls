/** @jsxImportSource ./i18n */
'use client'
import {useEffect,useState} from 'react'
import {Copy,LockKeyhole,UsersRound} from 'lucide-react'
import {activityKey} from './cloud-model'
import {useApp} from './context'
import {type Activity,dur,label,number} from './core'
import {options,type Shared} from './sharing'
import {Track} from './track'
import {hasTrack} from './delta'

async function shareApi(body:Record<string,unknown>,view=false){
  const result=await fetch('/api/cloud',{method:'POST',cache:'no-store',redirect:'error',credentials:'same-origin',
    headers:{'X-Puls':'database','Content-Type':'application/json',...(view?{'X-Track':'view'}:{})},body:JSON.stringify(body)})
  if(!result.ok)throw Error()
  return result.json() as Promise<{fields:number;link?:string;track?:Shared}>
}
export function Permissions({a}:{a:Activity}){
  const {cloud,open,demo}=useApp()
  const generation=cloud.status?.generation,id=activityKey(a)
  const [enabled,show]=useState(false),[busy,wait]=useState(false),[message,notify]=useState('')
  const [saved,apply]=useState<{fields:number;link?:string}>(),[fields,edit]=useState(0)
  useEffect(()=>{
    if(!enabled||!generation||!cloud.enabled)return
    let cancelled=false
    void shareApi({action:'track',id,generation}).then(s=>{
      if(!cancelled){apply(s);edit(s.fields);notify('')}
    }).catch(()=>{if(!cancelled)notify('Instellingen niet bereikbaar. Open opnieuw.')})
    return ()=>{cancelled=true}
  },[enabled,id,generation,cloud.enabled])
  if(demo)return null
  const link=saved?.link?location.origin+'/gedeeld#'+saved.link:''
  const save=async(value:number)=>{
    wait(true)
    try{
      const data=await shareApi({action:'track',generation,id,fields:value})
      apply(data);edit(data.fields);notify(value?'Deellink klaar. Eerdere links zijn ingetrokken.':'Alleen jij kunt deze activiteit zien.')
    }catch{notify('Wijziging niet bewaard. Controleer je online opslag en probeer opnieuw.')}
    finally{wait(false)}
  }
  return <details className="inset shareBlock" onToggle={e=>show(e.currentTarget.open)}>
    <summary><UsersRound size={17}/> Zichtbaarheid per activiteit {saved&&(saved.fields?'· Gedeeld':'· Privé')}</summary>
    {!cloud.enabled?<><p>Privé. Voor delen is online opslag nodig.</p>
      <button className="link" onClick={()=>open('cloud')}>Online opslag</button></>:<>
      {saved&&<><p>Alleen ingelogde kijkers met toegang tot deze Puls-site én de link. Je sport is zichtbaar. Kies wat je verder deelt.</p>
        <div className="shareFields">{options.map(([bit,name])=>
          <label key={bit}><input type="checkbox" checked={!!(fields&bit)} disabled={busy||(!(fields&bit)&&bit===4&&!hasTrack(a))}
            onChange={()=>edit(fields^bit)}/>{name}</label>)}</div>
        {!!(fields&4)&&<small>De volledige route kan je thuisadres verraden.</small>}
        <div className="row wrap">
          <button className="btn quiet" disabled={busy||!fields||cloud.dirty||cloud.active||!!cloud.overlap} onClick={()=>save(fields)}>{link?'Nieuwe link maken':'Deellink maken'}</button>
          {link&&<button className="link red" disabled={busy} onClick={()=>save(0)}><LockKeyhole size={15}/> Privé maken</button>}
        </div>
        {cloud.dirty&&<small>Wacht tot de online opslag is bijgewerkt.</small>}
        {link&&<><input readOnly value={link} aria-label="Deellink" onFocus={e=>e.target.select()}/>
          <button className="link" onClick={async()=>{try{await navigator.clipboard.writeText(link);notify('Link gekopieerd.')}catch{notify('Selecteer en kopieer de link.')}}}><Copy size={15}/>Kopieer huidige link</button></>}
        <small>Geldt alleen in Puls. Garmin Connect heeft eigen privacyinstellingen.</small></>}
      {!saved&&!message&&<small>Controleren…</small>}
    </>}
    {message&&<small role="status">{message}</small>}
  </details>
}
export function Viewer(){
  const [data,set]=useState<Shared>(),[failed,fail]=useState(false)
  useEffect(()=>{
    let seq=0
    const refresh=async()=>{
      const current=++seq
      if(document.hidden){set(undefined);return}
      const link=location.hash.slice(1)
      try{
        if(!link)throw Error()
        const res=await shareApi({link},true)
        if(current===seq){set(res.track);fail(false)}
      }catch{if(current===seq){set(undefined);fail(true)}}
    }
    void refresh()
    const change=()=>{set(undefined);void refresh()}
    const timer=setInterval(refresh,60000)
    window.addEventListener('hashchange',change)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{seq++;clearInterval(timer);window.removeEventListener('hashchange',change);document.removeEventListener('visibilitychange',refresh)}
  },[])
  return <main className="container shareViewer"><h1>Puls</h1>
    {!data?<p>{failed?'Deze activiteit is privé of de link is niet meer beschikbaar.':'Activiteit ophalen…'}</p>:
    <div className="box pad stack"><h2>{data.sport}</h2>
      {data.date&&<b>{label(data.date,'full')} · {data.clock}</b>}
      <div className="factgrid">{[[data.km,'km'],[data.sec,'tijd'],[data.hr,'bpm gem.'],[data.maxHr,'bpm max.'],[data.power,'W'],[data.climb,'m stijging']].map(([value,name])=>typeof value==='number'&&
        <div key={name}><b>{name==='tijd'?dur(value,true):number(value,name==='km'?2:0)+' '+name}</b></div>)}</div>
      {data.points&&<Track timed={data.sec!=null} points={data.points.map((p,i)=>({...p,sec:p.sec??i}))}/>}
    </div>}
  </main>
}
