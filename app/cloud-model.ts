import { batteryUpdate, batteryPoint } from './body-battery'
import { mergeChecks, mergeIntervals } from './steps'
import { addMissing, fillSlots, sortActs, initial, type Activity, type Data, type Day, type Key, type Pref } from './core'

export type Profile = { pref: Pref; favoriteKeys: Key[] }
export type Snapshot = Profile & { real: Data; last: string }
export type Version = { generation: string; revision: number }
export type Summary = Version & { updated: string; days: number; acts: number }
export type Checkpoint = { status: Summary; base: Snapshot; checked: string }
export type Entry = Day | Activity | Profile | string
export type Change = { key: string; value: Entry | null }
export type JobStatus = {
  enabled:boolean;heartbeat?:number;attempted?:number;succeeded?:number;result?:string;nextTry?:number
  added?:{pulse:number;battery:number;stress:number;average:boolean;overview:boolean}
}
export type CloudResult = { status: Summary | null; changes?: Change[]; cursor?: string;job?:JobStatus }
export type Preference = 'device' | 'online'
export const activityKey = (a: Activity) => a.garminId ? 'a:g'+a.garminId : 'a:l'+a.id

// Explicit allowlist. Sessions, demo values, archive cursors and the separate local vault never travel.
export function documents(s?: Snapshot) {
  const docs = new Map<string,Entry>()
  if (s) {
    for (const d of s.real.days) docs.set('d:'+d.date,d)
    for (const a of s.real.acts) docs.set(activityKey(a),a)
    docs.set('p:profile',{pref:s.pref,favoriteKeys:s.favoriteKeys})
    if (s.last) docs.set('p:last',s.last)
  }
  return docs
}
export function snapshot(docs: Map<string,Entry>, fallback: Snapshot): Snapshot {
  const days:Day[]=[], acts:Activity[]=[]
  for(const [k,v] of docs) {
    if(k.startsWith('d:')) days.push(v as Day)
    if(k.startsWith('a:')) acts.push(v as Activity)
  }
  const profile=docs.get('p:profile') as Profile | undefined
  return {
    real: {days:days.sort((a,b)=>a.date.localeCompare(b.date)), acts:sortActs(acts)},
    pref:profile?.pref ?? fallback.pref, favoriteKeys:profile?.favoriteKeys ?? fallback.favoriteKeys,
    last:(docs.get('p:last') as string | undefined) ?? '',
  }
}
function fields(x:unknown): x is Record<string,unknown> {
  return !!x && typeof x==='object' && !Array.isArray(x)
}
export function equal(a:unknown,b:unknown):boolean {
  if(a===b) return true
  if(Array.isArray(a) && Array.isArray(b))
    return a.length===b.length && a.every((v,i)=>equal(v,b[i]))
  if(!fields(a)||!fields(b)) return false
  return Object.keys(a).every(k=>equal(a[k],b[k])) && Object.keys(b).every(k=>k in a || b[k]===undefined)
}
// Sync clocks can differ between tabs. Keep values from the same measured
// series together, even when the device that saved last has older data.
function alignSamples(local:Day,remote:Day,base?:Day):[Day,Day]{
  const patch:Partial<Day>={}
  if(local.garminChecks || remote.garminChecks)
    patch.garminChecks=addMissing(remote.garminChecks,local.garminChecks)
  for (const k of ['pulseReadings','stressReadings'] as const)
    if(local[k] || remote[k])patch[k]=addMissing(remote[k],local[k])
  for(const k of ['pulse','stressCurve'] as const)
    if(local[k] && remote[k] && !equal(local[k],remote[k]))
      patch[k]=fillSlots(remote[k],local[k])
  if (local.stepChecks && remote.stepChecks) {
    patch.stepChecks = mergeChecks(remote.stepChecks, local.stepChecks)
    const last = patch.stepChecks.at(-1)
    if (last && local.steps === local.stepChecks.at(-1)?.[1] && remote.steps === remote.stepChecks.at(-1)?.[1])
      patch.steps = last[1]
  }
  if (local.stepIntervals && remote.stepIntervals && !equal(local.stepIntervals,remote.stepIntervals)
      && !equal(local.stepIntervals,base?.stepIntervals) && !equal(remote.stepIntervals,base?.stepIntervals)) {
    // When both devices added readings, avoid restoring an old local value
    // over an interval corrected on the remote device.
    patch.stepIntervals = mergeIntervals(remote.stepIntervals, local.stepIntervals, base?.stepIntervals)
  }
  if (batteryPoint(local)?.at !== batteryPoint(remote)?.at ||
      !equal(local.batteryReadings,remote.batteryReadings) || !equal(local.energy,remote.energy) ||
      !equal(local.batterySummary,remote.batterySummary)) {
    Object.assign(patch,batteryUpdate(remote,local,base))
  }
  if(local.cirqa&&remote.cirqa&&local.cirqa.at!==remote.cirqa.at)
    patch.cirqa=local.cirqa.at>remote.cirqa.at?local.cirqa:remote.cirqa
  return [{...local,...patch},{...remote,...patch}]
}
export function mergeField(base:unknown, local:unknown, remote:unknown, conflict:()=>void, choice?:Preference):unknown {
  if(equal(remote,base)||equal(local,remote)) return local
  if(equal(local,base)) return remote
  if(fields(local) && fields(remote) && (base==null||fields(base))) {
    const together: Record<string,unknown>={}
    for (const k of new Set([...Object.keys(local),...Object.keys(remote)])) {
      if(k==='__proto__'||k==='constructor'||k==='prototype') continue
      const v=mergeField(base?.[k],local[k],remote[k],conflict,choice)
      if(v!==undefined) together[k]=v
    }
    return together
  }
  conflict()
  return choice==='online' ? remote : local
}
export function plan(base:Snapshot|undefined, local:Snapshot, received:Change[], choice?:Preference) {
  const before=documents(base), device=documents(local), server=new Map(before)
  const removed=new Set<string>()
  for(const row of received) {
    if(row.value===null){server.delete(row.key);removed.add(row.key)}
    else server.set(row.key,row.value)
  }
  const next = new Map<string,Entry>(), changes:Change[]=[]
  const conflicts:string[]=[]
  for(const key of new Set([...before.keys(),...device.keys(),...server.keys()])) {
    let a=device.get(key)
    const b=server.get(key), old=before.get(key)
    let clash=false
    let value:Entry|undefined
    if(!base && key==='p:profile' && b && equal(local.pref,initial) && equal(local.favoriteKeys,['rest','sleep','hrv','stress'])) value=b
    else if(key==='p:last' && typeof a==='string' && typeof b==='string') value=a>b?a:b
    else if(!base && removed.has(key) && a!=null) {
      clash=true
      value=choice==='online'?undefined:a
    } else {
      // The Garmin number is the identity even if a CSV import initially generated another local ID.
      if(key.startsWith('a:g') && a && b && (a as Activity).id!==(b as Activity).id)
        a={...(a as Activity),id:(b as Activity).id}
      const [left,right]=key.startsWith('d:')&&a&&b?alignSamples(a as Day,b as Day,old as Day|undefined):[a,b]
      value=mergeField(old,left,right,()=>{clash=true},choice) as Entry|undefined
    }
    if(clash) conflicts.push(key)
    if(value!=null) next.set(key,value)
    if(!equal(value,b)) changes.push({key,value:value??null})
  }
  return {merged:snapshot(next,local),changes,conflicts}
}

// Keep edits made while requests were in flight dirty for the next sync.
export function rebase(original:Snapshot, current:Snapshot, accepted:Snapshot) {
  const before=documents(original), latest=documents(current), result=documents(accepted)
  for(const key of new Set([...before.keys(),...latest.keys()])) {
    const a=before.get(key), b=latest.get(key)
    if(equal(a,b)) continue
    const incoming=result.get(key)
    const [left,right]=key.startsWith('d:')&&b&&incoming?alignSamples(b as Day,incoming as Day,a as Day|undefined):[b,incoming]
    const value=mergeField(a,left,right,()=>{},'device') as Entry|undefined
    if(value==null) result.delete(key)
    else result.set(key,value)
  }
  return snapshot(result,current)
}
export function changed(a:Snapshot,b:Snapshot) {
  return a.last!==b.last || !equal(a.pref,b.pref) || !equal(a.favoriteKeys,b.favoriteKeys) || !equal(a.real,b.real)
}
export function sameVersion(a:Version,b:Version) {
  return a.generation===b.generation && a.revision===b.revision
}
