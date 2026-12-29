// Opaque ticket, never persisted. The site supplies the visitor identity, the tab supplies
// a random identifier. The AAD domain is distinct from the database's puls-v1/ prefix.
const bytes=new TextEncoder()
const decode=(s:string)=>Uint8Array.from(atob(s),x=>x.charCodeAt(0))
const encode=(s:Uint8Array)=>btoa(String.fromCharCode(...s))
export const tokenOK=(x:unknown):x is string=>typeof x==='string'&&/^[!-~]{10,8192}$/.test(x)
export async function ticketBox(h:Headers,secret?:string){
  const tab=h.get('x-puls-session')
  const owner=h.get('oai-authenticated-user-id')?.trim()
  const email=h.get('oai-authenticated-user-email')?.trim().toLowerCase()
  if(!secret||!tab||!/^[-a-f0-9]{36}$/.test(tab)||(!owner&&!email))return
  const additionalData=bytes.encode(JSON.stringify(['puls-garmin/1',h.get('origin'),owner??'',email??'',tab]))
  const key=await crypto.subtle.importKey('raw',decode(secret),'AES-GCM',false,['encrypt','decrypt'])
  return {
    async issue(token:string,start:number,ttl?:number){
      const seconds=Number.isFinite(ttl)?Math.min(86400,ttl!):86400
      const end=start+1000*seconds-Math.min(300000,Math.max(5000,seconds*100))
      if(end<=Date.now())return
      const iv=crypto.getRandomValues(new Uint8Array(12))
      const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData},key,bytes.encode(JSON.stringify({token,end})))
      const ticket=encode(iv)+'.'+encode(new Uint8Array(data))
      if(ticket.length>12000)return
      return {ticket,valid:Math.floor((end-Date.now())/1000)}
    },
    async read(ticket:string){
      if(ticket.length>12000||!/^[-A-Za-z0-9+/]{16}\.[A-Za-z0-9+/]+=*$/.test(ticket))return
      try{
        const [iv,body]=ticket.split('.')
        const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(iv),additionalData},key,decode(body))
        const data=JSON.parse(new TextDecoder().decode(raw))
        if(tokenOK(data.token)&&Number.isFinite(data.end)&&data.end>Date.now())return data.token as string
      }catch{ /* Treat a stale or unrelated ticket as an expired session. */ }
    }
  }
}

export async function pauseSeconds(r:Response){
  const h=r.headers.get('retry-after')
  let seconds=0
  if(h)seconds=/^\d+$/.test(h)?Number(h):Math.ceil((Date.parse(h)-Date.now())/1000)
  if(!Number.isFinite(seconds)||seconds<0)seconds=0
  if(r.status===429&&Number(r.headers.get('content-length'))<=16384){
    const detail=await r.json().catch(()=>null) as {retryInSeconds?:number}|null
    const n=detail?.retryInSeconds
    if(n===-1)return -1
    if(typeof n==='number'&&Number.isFinite(n))seconds=Math.max(seconds,Math.ceil(n))
  }
  return Math.max(seconds,60)
}
