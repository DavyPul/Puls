import { liveFormat } from './live-sync'
import { initial, type Data, type Pref, type Key } from './core'
export type Archive = { next: number | null; seen: number; skipped: number; updated: string; tail?: string }
export type Saved = {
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
function conn() {
  return (db ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('cadans-private', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('local')
    req.onerror = () => reject(req.error)
    req.onsuccess = () => resolve(req.result)
  }))
}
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
export const save = (s: Saved) => storeLocal('data', s)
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

export class GarminError extends Error {constructor(public status:number,message:string){super(message)}}
export async function remote(key: string, date: string, days: number, file?: string, cursor?: number, metric?: 'vo2' | 'sleep' | 'delta' | 'steps',parts?:import('./delta').Part[], live=false) {
  const res = await fetch('/api/garmin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Cadans': 'sync', Accept: live ? liveFormat : 'application/json' },
    cache: 'no-store',
    credentials: 'same-origin',
    redirect: 'manual',
    body: JSON.stringify({ key, date, days, file, cursor, metric, parts }),
  })
  // A private-site session can expire while the installed web app is still open.
  // Never replay a Garmin key at a redirected sign-in URL.
  if (
    res.status === 401 ||
    res.type === 'opaqueredirect' ||
    (res.status >= 300 && res.status < 400) ||
    res.headers.get('Content-Type')?.toLowerCase().includes('text/html')
  ) {
    throw new SiteSessionExpired()
  }
  if (!res.ok) {
    const msg = (await res.json().catch(() => ({}))) as { message?: string }
    throw new GarminError(res.status,msg.message || 'Garmin is tijdelijk niet bereikbaar.')
  }
  return res
}
