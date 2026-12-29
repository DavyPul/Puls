import {openRecords,repository} from './local-records'
import { liveFormat } from './live-sync'
import { initial, type Data, type Pref, type Key } from './core'
export type Archive = { next: number | null; seen: number; skipped: number; updated: string; tail?: string }
export type Saved = {
  epoch?: string
  ledger?: import('./delta').Ledger
  cloud?: import('./cloud-model').Checkpoint
  archive?: Archive
  real: Data
  pref: Pref
  favoriteKeys: Key[]
  demo: boolean
  last: string
}
export function freshState(): Saved {
  return {
    real: { days: [], acts: [] },
    pref: { ...initial },
    favoriteKeys: ['rest', 'sleep', 'hrv', 'stress'],
    last: '',
    demo: false,
  }
}

export function exportBackup({ days, acts }: Data) {
  return JSON.stringify({ cadans: 1, data: { days, acts } })
}

type Vault = { lock: CryptoKey; iv: Uint8Array<ArrayBuffer>; encrypted: ArrayBuffer }
let db: Promise<IDBDatabase> | undefined
function conn(blocked?:()=>void){return db??=openRecords(undefined,blocked)}
let recordBook:ReturnType<typeof repository>|undefined
export async function book(blocked?:()=>void){const d=await conn(blocked);return recordBook??=repository(d)}
export async function read<T>(k: string): Promise<T | undefined> {
  const d = await conn()
  return new Promise((ok, err) => {
    const rq = d.transaction('local').objectStore('local').get(k)
    rq.onsuccess = () => ok(rq.result)
    rq.onerror = () => err(rq.error)
  })
}
export async function storeLocal(k: string, v?: unknown) {
  const d = await conn()
  return new Promise<void>((ok, err) => {
    const t = d.transaction('local', 'readwrite')
    const s = t.objectStore('local')
    if (v === undefined) s.delete(k)
    else s.put(v, k)
    t.oncomplete = () => ok()
    t.onabort = () => err(t.error)
    t.onerror = () => err(t.error)
  })
}

export const forget = () => storeLocal('vault')
export async function remember(key: string) {
  const lock = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, lock, new TextEncoder().encode(key))
  await storeLocal('vault', { lock, iv, encrypted })
}
export async function recall() {
  const v = await read<Vault>('vault')
  if (!v) return ''
  return new TextDecoder().decode(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: v.iv }, v.lock, v.encrypted),
  )
}
export class SiteSessionExpired extends Error {
  constructor() {
    super('Je aanmelding bij Puls is verlopen.')
  }
}

export class GarminError extends Error {
  constructor(public status:number,message:string,public until=0){super(message)}
}
// Per-tab memory only. Neither ticket nor visitor id is written to browser storage.
const pauseKey='puls.garmin.pause'
let grant:{key:string;ticket:string;until:number}|undefined,tab='',until=0,failures=0,denied=''
export function clearTicket(){grant=undefined;tab='';denied=''}
export function resumeGarmin(){
  clearTicket()
  if(garminUntil()===Infinity){
    until=0
    try{localStorage.removeItem(pauseKey)}catch{}
  }
}
export function garminUntil(){
  try{
    const stored=Number(localStorage.getItem(pauseKey))
    if(stored===-1)return Infinity
    if(stored>0)return Math.max(stored,until)
    if(until===Infinity)until=0
  }catch{}
  return until
}
export function noteLimit(retryInSeconds?:number){
  const fallback=Math.min(3600,60*2**Math.min(6,failures++))
  until=Math.max(garminUntil(),retryInSeconds===-1?Infinity:Date.now()+1000*Math.max(fallback,retryInSeconds||0))
  try{localStorage.setItem(pauseKey,until===Infinity?'-1':String(until))}catch{}
  return until
}
export function pauseLabel(end:number){
  return end===Infinity?'Garmin gaf geen hervattijd op. Automatische aanvragen zijn gepauzeerd. Controleer je sleutel en verbind opnieuw.':
    'Garmin vraagt een pauze van minstens '+Math.max(1,Math.ceil((end-Date.now())/60000))+' min.'
}
export async function remote(key: string, date: string, days: number, file?: string, cursor?: number, metric?: 'vo2' | 'sleep' | 'delta' | 'steps',parts?:import('./delta').Part[], live=false) {
  const start=Date.now(),pause=garminUntil()
  if(pause>start)throw new GarminError(429,pauseLabel(pause),pause)
  if(denied===key)throw new GarminError(403,'Controleer je Garmin-sleutel en verbind opnieuw.',Infinity)
  if(grant&&(grant.key!==key||grant.until<=start))grant=undefined
  const session=tab||=crypto.randomUUID()
  const auth=grant?{ticket:grant.ticket}:{key}
  const res = await fetch('/api/garmin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Cadans': 'sync', 'X-Puls-Session':session, Accept: live ? liveFormat : 'application/json' },
    cache: 'no-store',
    credentials: 'same-origin',
    redirect: 'manual',
    body: JSON.stringify({ ...auth, date, days, file, cursor, metric, parts }),
  })
  // A private-site session can expire while the installed web app is still open.
  // Never replay a Garmin key at a redirected sign-in URL.
  if (
    res.status === 401 ||
    res.type === 'opaqueredirect' ||
    (res.status >= 300 && res.status < 400) ||
    res.headers.get('Content-Type')?.toLowerCase().includes('text/html')
  ) {
    clearTicket()
    throw new SiteSessionExpired()
  }
  if (!res.ok) {
    const msg = (await res.json().catch(() => ({}))) as { message?: string }
    if(res.status===409||res.status===403)grant=undefined
    if(res.status===403)denied=key
    const delay=Number(res.headers.get('X-Puls-Pause'))
    if(res.status===429||res.status>=500){
      const end=noteLimit(Number.isFinite(delay)?delay:undefined)
      throw new GarminError(res.status,res.status===429?pauseLabel(end):msg.message||'Garmin is tijdelijk niet bereikbaar.',end)
    }
    throw new GarminError(res.status,msg.message || 'Garmin is tijdelijk niet bereikbaar.',res.status===403?Infinity:0)
  }
  const ticket=res.headers.get('X-Puls-Ticket'),ttl=Number(res.headers.get('X-Puls-Valid'))
  if(ticket&&tab===session&&ttl>5&&ttl<=86400)grant={key,ticket,until:start+(ttl-5)*1000}
  failures=0
  return res
}
