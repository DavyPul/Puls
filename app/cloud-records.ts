import {z} from 'zod'
import {keys} from './core'
import {activityKey, type Entry} from './cloud-model'
import {backupSchema} from './records'
const enc=new TextEncoder()
const scalar=z.number().finite().min(0).max(1e7)
const profile=z.object({
  pref:z.object({name:z.string().max(80),steps:scalar,km:scalar,mins:scalar,sleep:scalar.max(24),
    times:scalar,ftp:scalar.optional(),weight:scalar.optional()}).strict(),
  favoriteKeys:z.array(z.enum(keys)).max(keys.length),
}).strict()
export function validated(key:string,value:unknown):Entry|null {
  if(value===null && (key.startsWith('a:') || key.startsWith('d:') || key==='p:last')) return null
  if(key==='p:profile') return profile.parse(value)
  if(key==='p:last') return z.string().datetime().parse(value)
  if(key.startsWith('d:')) {
    const d=backupSchema.shape.days.element.strict().parse(value)
    if(key!=='d:'+d.date) throw Error()
    return d
  }
  const a=backupSchema.shape.acts.element.strict().parse(value)
  if(key!==activityKey(a) || /^demo(?:-gym)?\d+$/.test(a.id)) throw Error()
  return a
}
function decode(s:string){return Uint8Array.from(atob(s),x=>x.charCodeAt(0))}
function encode(bytes:Uint8Array) {
  let str=''
  for(let i=0;i<bytes.length;i+=8192) str+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return btoa(str)
}
// Use the managed runtime secret. No database field or HTTP response carries this key.
export async function codec(secret:string,group:string) {
  const key=await crypto.subtle.importKey('raw',decode(secret),'AES-GCM',false,['encrypt','decrypt'])
  const aad=(id:string)=>enc.encode('puls-v1/'+group+'/'+id)
  return {
    async seal(id:string,data:unknown) {
      if(data==null) return null
      const iv=crypto.getRandomValues(new Uint8Array(12))
      const bytes=enc.encode(JSON.stringify(data))
      const buffer=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(id)},key,bytes)
      return encode(iv)+'.'+encode(new Uint8Array(buffer))
    },
    async open({id,content}:{id:string;content:string|null}) {
      if(content===null) return {key:id,value:null}
      return {key:id,value:validated(id,await this.unseal(id,content))}
    },
    async unseal(id:string,content:string):Promise<unknown> {
      const [iv,encrypted]=content.split('.')
      const buffer=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(iv),additionalData:aad(id)},key,decode(encrypted))
      return JSON.parse(new TextDecoder().decode(buffer))
    }
  }
}
