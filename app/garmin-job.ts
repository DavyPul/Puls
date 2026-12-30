import {collectToday,type JobCredential} from './sync'
import {addMissing,fillSlots,type Day,type Data,type Activity} from './core'
import {batteryPoint,batteryUpdate,maxBatteryReadings} from './body-battery'
import {localStamp} from './sleep-timeline'
import {codec,validated} from './cloud-records'
import {activityKey,equal} from './cloud-model'
import {stepCount} from './steps'

const interval=600_000
type Control={type:'status'|'run'|'stop'}|{type:'start';key:string}
type Claim={generation:string;credential:string;lease:string;slot:number;at:number}
type Encrypted=Awaited<ReturnType<typeof codec>>
type Outcome='saved'|'partial'|'empty'|'limited'|'expired'|'failed'|'idle'|'busy'|'stopped'
type Import={data:Data;warnings?:string[];retryInSeconds?:number}

// Keep the first known value of each actual sample, including 0 for stress.
// Today's aggregates may change; each poll's values are retained in the journal.
// Only the derived pointer to the most recent battery reading moves forward.
export function fillDay(before:Day|undefined,day:Day,at:number){
  const old=before??{date:day.date}
  const out:Day={...day,...old}
  const additions:Day={...day}
  for(const key of ['pulseReadings','stressReadings','hrvReadings','batteryReadings'] as const){
    const incoming=day[key]
    if(!incoming)continue
    const saved=old[key]??[]
    const prior=new Set(saved.map(p=>p.at))
    if(key==='batteryReadings'){
      const point=batteryPoint(old)
      if(point)prior.add(point.at)
    }
    const fresh=incoming.filter(p=>!prior.has(p.at))
    if(fresh.length)additions[key]=fresh
    else delete additions[key]
    const joined=addMissing(saved,fresh)
    if(joined.length>(key==='hrvReadings'?600:maxBatteryReadings))throw Error('sample capacity')
    if(joined.length)out[key]=joined
    else delete out[key]
  }
  for(const key of ['pulse','energy','stressCurve'] as const) {
    if(!day[key])continue
    out[key]=fillSlots(old[key]??[],day[key])
    const fresh=day[key].map((v,i)=>old[key]?.[i]==null?v:null)
    if(fresh.some(v=>v!=null))additions[key]=fresh
    else delete additions[key]
  }
  if(day.stepIntervals && old.stepIntervals) {
    const saved=new Set(old.stepIntervals.map(x=>[x[0],x[1],x[3]].join('/')))
    const fresh=day.stepIntervals.filter(x=>!saved.has([x[0],x[1],x[3]].join('/')))
    out.stepIntervals=[...old.stepIntervals,...fresh]
    if(fresh.length)additions.stepIntervals=fresh
    else delete additions.stepIntervals
  }
  const point=batteryPoint(old)
  const incoming=batteryPoint(day)
  const timed=out.batteryReadings
  // Existing measured instants always win, even with conflicting responses.
  const source:Day={...day,batteryReadings:timed}
  if(incoming && (incoming.at===point?.at || timed?.some(p=>p.at===incoming.at))){
    const value=point?.at===incoming.at?point.value:timed?.find(p=>p.at===incoming.at)?.value
    if(day.batteryAt!=null)source.battery=value
    else if(value!=null)source.batterySample={at:incoming.at,value}
  }
  const energy=out.energy
  Object.assign(out,batteryUpdate(old,source))
  if(energy)out.energy=energy
  const battery=day.batterySummary?.value
  const stress=day.stress,steps=stepCount(day.steps)?day.steps:undefined
  if(battery!=null||stress!=null||steps!=null){
    const check={at,battery,stress,steps}
    out.garminChecks=addMissing(old.garminChecks,[check])
  }
  if(steps!=null){
    const offset=Math.round((Date.parse(localStamp(at).slice(0,16).replace(' ','T')+'Z')-Math.floor(at/60000)*60000)/60000)
    if(Number.isFinite(offset)&&!old.stepChecks?.some(p=>Math.floor(p[0]/60000)===Math.floor(at/60000))){
      const checks=old.stepChecks?.slice()??[]
      checks.push([at,steps,offset])
      out.stepChecks=checks.sort((a,b)=>a[0]-b[0])
    }
  }
  return {out,additions}
}

// Called only after the normal cloud handler has verified origin, owner and
// the active collection generation. Neither status nor a backup contains keys.
export async function jobControl(db:D1Database,secret:string,generation:string,op:Control){
  const now=Date.now()
  if(op.type==='stop'){
    await db.prepare(`UPDATE puls_garmin_job SET credential=NULL,lease=NULL,lease_until=NULL,result='stopped'
      WHERE singleton=1 AND generation=?`).bind(generation).run()
  }
  if(op.type==='start'){
    const box=await codec(secret,generation)
    const credential=await box.seal('job:credential',{key:op.key})
    await db.prepare(`INSERT INTO puls_garmin_job(singleton,generation,credential,result)
      SELECT 1,generation,?,'ready' FROM puls_account WHERE singleton=1 AND generation=?
      ON CONFLICT(singleton) DO UPDATE SET generation=excluded.generation,credential=excluded.credential,
      result='ready' WHERE puls_garmin_job.credential IS NULL`).bind(credential,generation).run()
  }
  if(op.type==='start'||op.type==='run')await run(db,secret,now,generation)
  const row=await db.prepare(`SELECT credential IS NOT NULL AS enabled,heartbeat,attempted,succeeded,result,
    lease_until AS leaseUntil,next_try AS nextTry FROM puls_garmin_job
    WHERE singleton=1 AND (generation=? OR generation IS NULL)`).bind(generation).first()
  const status={...row,enabled:!!row?.enabled}
  if(!row?.succeeded)return status
  const last=await db.prepare('SELECT slot,content FROM puls_garmin_history ORDER BY slot DESC LIMIT 1')
    .first<{slot:number;content:string}>()
  if(!last)return status
  const box=await codec(secret,generation)
  const report=await box.unseal('job:slot:'+last.slot,last.content) as {day?:Day}
  const d=report.day
  return {...status,added:{
    pulse:d?.pulseReadings?.length??0,battery:d?.batteryReadings?.length??0,
    stress:d?.stressReadings?.length??0,average:d?.stress!=null,overview:d?.batterySummary!=null
  }}
}

export async function jobTick(db:D1Database,secret:string){
  const at=Date.now()
  await db.prepare(`INSERT INTO puls_garmin_job(singleton,heartbeat) VALUES(1,?)
    ON CONFLICT(singleton) DO UPDATE SET heartbeat=excluded.heartbeat`).bind(at).run()
  const heartbeat=(await db.prepare('SELECT heartbeat FROM puls_garmin_job WHERE singleton=1').first<{heartbeat:number}>())?.heartbeat
  if(!heartbeat||heartbeat<at)throw Error('dispatch unavailable')
  const outcome=await run(db,secret,at)
  return {outcome,heartbeat}
}

async function run(db:D1Database,secret:string,at:number,ownerGeneration?:string):Promise<Outcome>{
  const slot=Math.floor(at/interval)
  const lease=crypto.randomUUID()
  const claim=await db.prepare(`UPDATE puls_garmin_job SET lease=?,lease_until=?,attempted=?,result='running'
    WHERE singleton=1 AND credential IS NOT NULL AND COALESCE(lease_until,0)<=?
      AND COALESCE(next_try,0)<=? AND COALESCE(attempted,0)<?
      AND generation=COALESCE(?,generation)
      AND generation=(SELECT generation FROM puls_account WHERE singleton=1)
      AND NOT EXISTS(SELECT 1 FROM puls_garmin_history WHERE slot=?)`)
    .bind(lease,at+180000,at,at,at,slot*interval,ownerGeneration??null,slot).run()
  if(!claim.meta.changes)return 'idle'
  const row=await db.prepare('SELECT generation,credential FROM puls_garmin_job WHERE singleton=1 AND lease=?')
    .bind(lease).first<{generation:string;credential:string}>()
  if(!row)return 'stopped'
  const {generation,credential}=row
  let next:number|null=null,encrypted:string|null=credential
  async function release(result:Outcome){
    await db.prepare(`UPDATE puls_garmin_job SET lease=NULL,lease_until=NULL,credential=?,result=?,next_try=?
      WHERE singleton=1 AND generation=? AND lease=?`).bind(encrypted,result,next,generation,lease).run()
    return result
  }
  try{
    const box=await codec(secret,generation)
    const creds=await box.unseal('job:credential',credential) as JobCredential
    const date=localStamp(at).slice(0,10)
    const cached=!!creds.token && (creds.expires??0)>at
    const r=await collectToday(creds,date)
    const body=r.ok?await r.json() as Import:null
    const pause=Number(body?.retryInSeconds??r.headers.get('x-puls-pause'))
    if(pause||r.status===429)next=Date.now()+(pause<0?86400:Math.max(pause,600))*1000
    if(r.status===403) {
      // A stale bearer gets a fresh exchange on the next tick. A refused
      // API key disarms the job until the owner explicitly reconnects.
      encrypted=cached?await box.seal('job:credential',{key:creds.key}):null
      return await release(cached?'failed':'expired')
    }
    encrypted=await box.seal('job:credential',creds)
    if(!body)return await release(next?'limited':'failed')
    const result=next?'limited':body.warnings?.length?'partial':
      body.data.days.length||body.data.acts.length?'saved':'empty'
    // Rebase on a fresh revision if the phone saved an edit while fetching.
    for(let i=0;i<3;i++){
      const applied=await commit(db,box,{generation,lease,at,slot,credential:encrypted!},date,body.data,result,next)
      if(applied)return result
    }
    return await release('busy')
  }catch{
    return await release('failed')
  }
}

// The journal insert, revisioned views, lease release and account revision
// form one D1 batch. Every statement checks the same generation and lease.
async function commit(db:D1Database,box:Encrypted,c:Claim,date:string,data:Data,result:Outcome,next:number|null){
  const {slot,at,generation,lease,credential}=c
  const id='d:'+date
  const row=await db.prepare(`SELECT a.revision,d.record_id AS id,d.content FROM puls_account a
    LEFT JOIN puls_days d ON d.record_id=? WHERE a.singleton=1 AND a.generation=?`).bind(id,generation)
    .first<{revision:number;id:string|null;content:string|null}>()
  if(!row)return false
  const revision=row.revision
  const guard=`EXISTS(SELECT 1 FROM puls_account a JOIN puls_garmin_job j ON j.generation=a.generation
    WHERE a.singleton=1 AND a.generation=? AND a.revision=? AND j.lease=? AND j.credential IS NOT NULL)`
  const gated=(sql:string,...args:(string|number|null)[])=>db.prepare(sql).bind(...args,generation,revision,lease)
  const queries:D1PreparedStatement[]=[]
  const day=data.days.find(d=>d.date===date)
  let delta:Day|undefined
  // Respect explicit tombstones. Do not recreate a user-deleted record.
  if(day && (!row.id||row.content!=null)){
    const old=row.content==null?undefined:(await box.open({id,content:row.content})).value as Day
    const {out,additions}=fillDay(old,day,at)
    delta=additions
    if(!equal(out,old)){
      const content=await box.seal(id,validated(id,out))
      queries.push(gated(`INSERT INTO puls_days(record_id,revision,content) SELECT ?,?,? WHERE ${guard}
        ON CONFLICT(record_id) DO UPDATE SET revision=excluded.revision,content=excluded.content`,id,revision+1,content))
    }
  }
  const candidates=new Map(data.acts.filter(a=>a.garminId&&a.date===date).map(a=>[activityKey(a),a]))
  if(candidates.size){
    const known=await db.prepare('SELECT record_id FROM puls_activities WHERE record_id IN (SELECT value FROM json_each(?))')
      .bind(JSON.stringify([...candidates.keys()])).all<{record_id:string}>()
    for(const a of known.results)candidates.delete(a.record_id)
  }
  const acts:Activity[]=[]
  const newRows=[]
  for(const [key,a] of candidates){
    const value=validated(key,a) as Activity
    acts.push(value)
    newRows.push({id:key,content:await box.seal(key,value)})
  }
  if(newRows.length)queries.push(gated(`INSERT OR IGNORE INTO puls_activities(record_id,revision,content)
    SELECT json_extract(value,'$.id'),?,json_extract(value,'$.content') FROM json_each(?) WHERE ${guard}`,revision+1,JSON.stringify(newRows)))
  const changed=queries.length>0
  const journal=await box.seal('job:slot:'+slot,{at,date,day:delta,acts,result})
  queries.push(gated(`INSERT INTO puls_garmin_history(slot,content) SELECT ?,? WHERE ${guard}`,slot,journal))
  if(changed)queries.push(gated(`UPDATE puls_account SET revision=revision+1,updated=? WHERE singleton=1 AND ${guard}`,
    new Date().toISOString()))
  // The slot cannot already exist when a lease is granted. Its presence in
  // this transaction proves that the guarded batch actually ran.
  queries.push(db.prepare(`UPDATE puls_garmin_job SET credential=?,lease=NULL,lease_until=NULL,
    succeeded=?,result=?,next_try=? WHERE singleton=1 AND generation=? AND lease=?
    AND EXISTS(SELECT 1 FROM puls_garmin_history WHERE slot=?)`)
    .bind(credential,Date.now(),result,next,generation,lease,slot))
  const applied=await db.batch(queries)
  return applied.at(-1)?.meta.changes===1
}
