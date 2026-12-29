import type { Saved } from './store'
import { deferred, sortActs, type Activity, type Data, type Day, type Sample } from './core'
import { documents, equal, mergeField, snapshot, type Entry } from './cloud-model'

// Separate points and only keep the previous
// versions of unsynchronised records instead of cloning the entire cloud base.
const stores=['meta','days','activities','tracks','pending'] as const
type Bucket=typeof stores[number]
type Meta=Omit<Saved,'real'|'cloud'> & { cloud?:Omit<NonNullable<Saved['cloud']>,'base'> }
type Row={bucket:Bucket;key:string;before:unknown;after:unknown}
export class TabConflict extends Error {
  constructor(){super('Hetzelfde veld veranderde in een ander venster. Bekijk de bewaarde waarde en voer je wijziging opnieuw in.')}
}
// Upgrading and retiring the old snapshot form one transaction. Duplicate
// keys, invalid input, quota errors or a failed count roll it back to v1.
function upgradeSnapshot(tx:IDBTransaction){
  const local=tx.objectStore('local')
  const get=local.get('data')
  get.onsuccess=()=>{
    try{
      const state:Saved|undefined=get.result
      if(state===undefined)return
      if(!state?.pref||!Array.isArray(state.favoriteKeys)||!Array.isArray(state.real?.days)||
         !Array.isArray(state.real.acts)||state.real.days.some(d=>typeof d.date!=='string'||!d.date)||
         state.real.acts.some(a=>typeof a.id!=='string'||!a.id||(a.points!=null&&!Array.isArray(a.points)))) {
        tx.abort()
        return
      }
      const edits=mutations(undefined,state)
      for(const row of edits)tx.objectStore(row.bucket).add(row.after,row.key)
      tx.objectStore('meta').add(1,'revision')
      const expected:Record<Bucket,number>={meta:2,days:state.real.days.length,
        activities:state.real.acts.length,tracks:state.real.acts.filter(a=>a.points!=null).length,
        pending:edits.filter(e=>e.bucket==='pending').length}
      let left=stores.length
      for(const name of stores){
        const count=tx.objectStore(name).count()
        count.onsuccess=()=>{
          if(count.result!==expected[name]){tx.abort();return}
          if(--left===0)local.delete('data')
        }
      }
    }catch{tx.abort()}
  }
}
export function openRecords(name='cadans-private',blocked?:()=>void){
  return new Promise<IDBDatabase>((ok,fail)=>{
    const req=indexedDB.open(name,2)
    req.onblocked=()=>blocked?.()
    req.onupgradeneeded=event=>{
      const db=req.result
      for(const k of [...stores,'local'])if(!db.objectStoreNames.contains(k))db.createObjectStore(k)
      if(event.oldVersion===1)upgradeSnapshot(req.transaction!)
    }
    req.onerror=()=>fail(req.error)
    req.onsuccess=()=>{req.result.onversionchange=()=>req.result.close();ok(req.result)}
  })
}
function req<T>(r:IDBRequest<T>):Promise<T>{
  return new Promise((ok,fail)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error)})
}
async function run<T>(db:IDBDatabase,mode:IDBTransactionMode,fn:(s:(k:Bucket)=>IDBObjectStore)=>Promise<T>){
  const tx=db.transaction([...stores],mode)
  const done=new Promise<void>((ok,fail)=>{tx.oncomplete=()=>ok();tx.onabort=()=>fail(tx.error??new Error('Transactie afgebroken.'))})
  try{
    const result=await fn(k=>tx.objectStore(k))
    await done
    return result
  }catch(e){try{tx.abort()}catch{} await done.catch(()=>{});throw e}
}
function meta(a?:Saved):Meta|undefined{
  if(!a)return
  const {epoch,ledger,archive,pref,favoriteKeys,demo,last,cloud}=a
  return {epoch,ledger,archive,pref,favoriteKeys,demo,last,cloud:cloud?{status:cloud.status,checked:cloud.checked}:undefined}
}
function pending(a?:Saved){
  const result=new Map<string,Entry|null>()
  if(!a?.cloud)return result
  const old=documents(a.cloud.base),now=documents(a)
  for(const key of new Set([...old.keys(),...now.keys()]))if(!equal(old.get(key),now.get(key)))result.set(key,old.get(key)??null)
  return result
}
function summary(a?:Activity){
  if(!a)return
  const rest={...a}
  delete rest.points
  delete rest[deferred]
  return rest
}
export function mutations(old:Saved|undefined,next:Saved){
  const rows:Row[]=[]
  function add(bucket:Bucket,key:string,before:unknown,after:unknown){
    if(!equal(before,after))rows.push({bucket,key,before,after})
  }
  add('meta','settings',meta(old),meta(next))
  const dayMap=new Map(old?.real.days.map(d=>[d.date,d]))
  for(const d of next.real.days){add('days',d.date,dayMap.get(d.date),d);dayMap.delete(d.date)}
  for(const [k,d] of dayMap)add('days',k,d,undefined)
  const acts=new Map(old?.real.acts.map(a=>[a.id,a]))
  for(const a of next.real.acts){
    const prev=acts.get(a.id)
    if(prev!==a){
      add('activities',a.id,summary(prev),summary(a))
      if(a[deferred] instanceof Blob){
        if(a[deferred]!==prev?.[deferred])rows.push({bucket:'tracks',key:a.id,before:prev?.points,after:a[deferred]})
      }else if(a.points||!a[deferred])add('tracks',a.id,prev?.points,a.points)
    }
    acts.delete(a.id)
  }
  for(const [k,a] of acts){
    add('activities',k,summary(a),undefined)
    rows.push({bucket:'tracks',key:k,before:a.points,after:undefined})
  }
  const was=pending(old),now=pending(next)
  for(const k of new Set([...was.keys(),...now.keys()]))add('pending',k,was.get(k),now.get(k))
  return rows
}
export function repository(db:IDBDatabase){
  let base:Saved|undefined,revision=0
  let queue=Promise.resolve()
  const serial=<T,>(job:()=>Promise<T>)=>{
    const current=queue.then(job)
    queue=current.then(()=>{},()=>{})
    return current
  }
  const rev=async()=>run(db,'readonly',async s=>(await req(s('meta').get('revision')) as number)??0)
  async function load(accept=()=>true){
    const result=await run(db,'readonly',async s=>{
      const settings:Meta|undefined=await req(s('meta').get('settings'))
      if(!settings)return
      const {cloud,...rest}=settings
      const [version,days,acts,ids,paths,keys,changes]=await Promise.all([
        req(s('meta').get('revision')),req(s('days').getAll()),req(s('activities').getAll()),
        req(s('tracks').getAllKeys()),cloud?req(s('tracks').getAll()):undefined,
        req(s('pending').getAllKeys()),req(s('pending').getAll())])
      const index=new Map(ids.map((id,i)=>[id,i]))
      for(const a of acts as Activity[]){
        const i=index.get(a.id)
        if(i==null)continue
        if(paths)a.points=paths[i]
        else a[deferred]=true
      }
      const state:Saved={...rest,real:{days,acts:sortActs(acts)}}
      if(cloud){
        const docs=documents(state)
        keys.forEach((key,i)=>changes[i]==null?docs.delete(String(key)):docs.set(String(key),changes[i]))
        state.cloud={...cloud,base:snapshot(docs,state)}
      }
      return {state,version}
    })
    if(result?.state.cloud){
      for(const a of result.state.real.acts){
        const path:unknown=a.points
        if(path instanceof Blob)a.points=JSON.parse(await path.text())
      }
    }
    if(!accept())return
    revision=result?.version??0
    base=result?.state
    return base
  }
  async function commit(state:Saved){
    if(state===base)return {written:0,review:false,revision}
    const edits=mutations(base,state)
    if(!edits.length){base=state;return {written:0,review:false,revision}}
    const result=await run(db,'readwrite',async s=>{
      const current=(await req(s('meta').get('revision')))??0
      const review=current!==revision
      if(review){
        // A stale device must never publish an incomplete checkpoint or undo a reset.
        const existing=await req(s('meta').get('settings')) as Meta|undefined
        if(!base||!existing||state.cloud||existing.cloud||base.cloud||base.epoch!==existing.epoch||base.epoch!==state.epoch)throw new TabConflict()
        await Promise.all(edits.map(async e=>{
          const stored=await req(s(e.bucket).get(e.key))
          if(e.bucket==='tracks'&&e.after===undefined&&base?.real.acts.find(a=>a.id===e.key)?.[deferred])throw new TabConflict()
          if(e.bucket==='tracks'&&(stored instanceof Blob||e.after instanceof Blob))throw new TabConflict()
          e.after=mergeField(e.before,e.after,stored,()=>{throw new TabConflict()})
        }))
      }
      for(const e of edits){
        if(e.after===undefined)s(e.bucket).delete(e.key)
        else s(e.bucket).put(e.after,e.key)
      }
      s('meta').put(current+1,'revision')
      return {written:edits.length,review,revision:current+1}
    })
    base=state
    // Do not advance the cached revision on a merge until its other edits are loaded.
    if(!result.review)revision=result.revision
    return result
  }
  return {read:(accept?:()=>boolean)=>serial(()=>load(accept)),save:(state:Saved)=>serial(()=>commit(state)),revision:()=>revision,
    changed:()=>serial(async()=>await rev()!==revision),
    paths:(ids:string[],remember=true)=>serial(async()=>{
      const map=await run(db,'readonly',async s=>{
      if((await req(s('meta').get('revision'))??0)!==revision)throw new TabConflict()
      const map=new Map<string,Sample[]>()
      await Promise.all(ids.map(async id=>{
        const points=await req(s('tracks').get(id))
        if(!points)throw new TabConflict()
        map.set(id,points)
      }))
      return map
      })
      for(const [id,path] of map){
        const value:unknown=path
        if(value instanceof Blob)map.set(id,JSON.parse(await value.text()))
      }
      // Remember only open detail views, never the transient export batches.
      if(remember&&base)base={...base,real:hydrate(base.real,map)}
      return map
    })}
}
export function hydrate(real:Data,paths:Map<string,Sample[]>):Data{
  return {...real,acts:real.acts.map(a=>{
    if(!a[deferred]||!paths.has(a.id)||a.points)return a
    const copy={...a,points:paths.get(a.id)}
    delete copy[deferred]
    return copy
  })}
}
export function requiredTracks(acts:Activity[],panel?:string,id?:string){
  const chosen=acts.find(a=>a.id===id)
  const candidates=panel==='activity'&&chosen?[chosen,...(chosen.sport==='Fietsen'?acts.filter(a=>a.sport==='Fietsen'&&a.id!==chosen.id&&a.date+a.clock<chosen.date+chosen.clock&&(a[deferred]||a.points?.length)).slice(0,30):[])]:
    panel==='records'?acts.filter(a=>a.sport==='Hardlopen'):
    panel==='patterns'?acts.filter(a=>a.sport==='Fietsen'):
    panel==='compare'||panel==='cloud'?acts:[]
  return candidates.filter(a=>a[deferred]&&!a.points).map(a=>a.id)
}
export async function selfTest(){
  const name='puls-check-'+crypto.randomUUID()
  const db=await openRecords(name)
  const second=await openRecords(name)
  try{
    const one=repository(db),two=repository(second),date='2026-01-02'
    const initial:Saved={real:{days:[{date}],acts:[]},demo:false,pref:{name:'',steps:0,km:0,times:0,mins:0,sleep:8},favoriteKeys:[],last:''}
    await one.save(initial)
    const s=(await two.read())!
    const updated=(snapshot:Saved,d:Day)=>({...snapshot,real:{days:[d],acts:[]}})
    await one.save(updated(initial,{date,weightKg:80}))
    await two.save(updated(s,{date,labCheck:4}))
    const d=(await one.read())?.real.days[0]
    if(d?.weightKg!==80||d.labCheck!==4)throw Error('Opslagcontrole mislukt.')
    return 'Geslaagd. Twee vensters behielden de weging en de check-in.'
  }finally{second.close();db.close();indexedDB.deleteDatabase(name)}
}
