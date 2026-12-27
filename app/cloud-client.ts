import {plan, changed, sameVersion, type CloudResult, type Checkpoint, type Preference, type Summary, type Snapshot, type Change, type Version} from './cloud-model'
import {SiteSessionExpired} from './store'

export type Transport = (payload: Record<string,unknown>)=>Promise<CloudResult>
const messages:Record<string,string>={
  owner:'Meld je aan met het account van de eigenaar van Puls.',
  origin:'Open de privélink van Puls opnieuw.',
  setup:'De online opslag is nog niet klaar.',
  format:'Een gegeven heeft een onverwacht formaat. Maak een lokale back-up en probeer het opnieuw.',
  changed:'Er kwam intussen een wijziging binnen. Tik op Nu bijwerken om beide versies te vergelijken.',
  removed:'Deze online collectie bestaat niet meer. Je lokale gegevens blijven bewaard. Koppel dit toestel los om opnieuw te beginnen.',
  limit:'Een meting of activiteit is te groot voor de online opslag. Je lokale gegevens blijven behouden.',
  offline:'Puls kon de database niet bereiken. Je kunt lokaal verder werken en later opnieuw proberen.',
}
export class SyncProblem extends Error {
  constructor(public code:string) { super(messages[code]??messages.offline) }
}
export class Overlap extends Error {
  constructor(public conflicts:string[], public status:Summary) {
    super('Je hebt dezelfde gegevens op twee toestellen gewijzigd.')
  }
}
export const send:Transport=async payload=>{
  const result=await fetch('/api/cloud',{method:'POST',credentials:'same-origin',cache:'no-store',
    redirect:'manual',headers:{'X-Puls':'database','Content-Type':'application/json'},
    signal:AbortSignal.timeout(35000),body:JSON.stringify(payload)})
  if(result.status===401 || result.type==='opaqueredirect' || (result.status>=300 && result.status<400)
    || result.headers.get('content-type')?.includes('text/html')) throw new SiteSessionExpired()
  const data=(await result.json().catch(()=>({}))) as CloudResult & {code?:string}
  if(!result.ok) throw new SyncProblem(data.code||'offline')
  if(!data || typeof data!=='object' || !('status' in data)) throw new SyncProblem('offline')
  return data
}
const at=(s:Version)=>({generation:s.generation,revision:s.revision})
export async function removeOnline(s:Summary,transport=send) {
  return transport({action:'remove',...at(s),confirm:'remove-online-copy'})
}
function batches(changes:Change[]) {
  const pages:Change[][]=[]
  const enc=new TextEncoder()
  let bytes=0, page:Change[]=[]
  for(const item of changes){
    const len=enc.encode(JSON.stringify(item)).length+1
    if(len>1050000) throw new SyncProblem('limit')
    if(page.length===150 || (page.length && len+bytes>850000)) {
      pages.push(page)
      bytes=0
      page=[]
    }
    page.push(item)
    bytes+=len
  }
  if(page.length) pages.push(page)
  return pages
}
type Options = {
  activate?:boolean
  resolve?:{status:Summary;choice:Preference}
  progress?:(message:string)=>void
  transport?:Transport
}
export async function exchange(local:Snapshot,checkpoint:Checkpoint|undefined,options:Options={}) {
  const transport=options.transport??send
  const report=options.progress??(()=>{})
  if(!checkpoint&&!options.activate) throw new SyncProblem('removed')
  report('Online gegevens controleren…')
  let {status}=await transport({action:'status'})
  if(!status && options.activate && !checkpoint && !options.resolve)
    status=(await transport({action:'activate'})).status
  if(!status || (checkpoint && (status.generation!==checkpoint.status.generation ||
    status.revision<checkpoint.status.revision))) throw new SyncProblem('removed')
  if(checkpoint && sameVersion(checkpoint.status,status) && !changed(local,checkpoint.base))
    return {...checkpoint,checked:new Date().toISOString()}
  const since=checkpoint?.status.revision??0
  const incoming:Change[]=[]
  if(status.revision>since){
    let cursor:string|undefined
    do {
      report('Ophalen · '+incoming.length+' verwerkt')
      const next:CloudResult=await transport({action:'read',...at(status),since,cursor})
      if(!next.status || !sameVersion(status,next.status)||!Array.isArray(next.changes)) throw new SyncProblem('changed')
      if(next.cursor && next.cursor===cursor) throw new SyncProblem('offline')
      incoming.push(...next.changes)
      cursor=next.cursor
    } while(cursor)
  }
  const decision=options.resolve && sameVersion(status,options.resolve.status) ? options.resolve.choice:undefined
  const result=plan(checkpoint?.base,local,incoming,decision)
  if(result.conflicts.length && !decision) throw new Overlap(result.conflicts,status)
  let done=0
  for(const changes of batches(result.changes)) {
    report('Bewaren · '+done+' van '+result.changes.length)
    const written=await transport({action:'write',...at(status),changes})
    if(!written.status || written.status.generation!==status.generation ||
      written.status.revision!==status.revision+1) throw new SyncProblem('changed')
    status=written.status
    done+=changes.length
  }
  if(status.days!==result.merged.real.days.length || status.acts!==result.merged.real.acts.length)
    throw new SyncProblem('changed')
  // The caller can keep editing its copy. Keep the comparison version independent.
  return {status,base:structuredClone(result.merged),checked:new Date().toISOString()} satisfies Checkpoint
}

