// Transport is injected. Puls only calls this with an in-memory simulator.
// A production Worker must also persist cooldowns across instances and scope
// each session to the signed-in visitor and key version.
export function retryDelay(response,now){
  const seconds=response.retryInSeconds
  if(seconds===-1)return Infinity
  const h=response.retryAfter
  const server=Number.isFinite(Number(h))?Number(h)*1000:Date.parse(h)-now
  return Math.max(Number.isFinite(seconds)?seconds*1000:0,Number.isFinite(server)?server:0,0)
}
export function session(io,now=()=>Date.now()){
  let current,expires=0,until=0,failures=0,pending=Promise.resolve()
  const check=r=>{
    if(r.status===429||r.status>=500){
      const fallback=Math.min(3600000,60000*2**Math.min(6,failures++))
      until=now()+Math.max(fallback,retryDelay(r,now()))
      throw Error('pause')
    }
    if([401,403].includes(r.status)){
      current=undefined
      until=Infinity
      throw Error('authorization')
    }
    if(r.status<200||r.status>=300)throw Error('response')
  }
  async function send(item){
    if(now()<until)throw Error('pause')
    try{
      if(!current||now()>=expires){
        const start=now(),auth=await io.authenticate()
        check(auth)
        expires=Math.min(start+86400000,auth.expiresAt??Infinity)-300000
        if(!auth.token||!(expires>now())){until=Infinity;throw Error('authorization')}
        current=auth.token
      }
      const result=await io.read(item,current)
      check(result)
      failures=0
      return result
    }catch(e){
      if(now()>=until)until=now()+Math.min(3600000,60000*2**Math.min(6,failures++))
      throw e
    }
  }
  return {request(item){
    const job=pending.then(()=>send(item))
    pending=job.catch(()=>{})
    return job
  },resumeAt:()=>until}
}
export async function simulate(){
  let tokens=0,files=0,now=0
  const s=session({authenticate:async()=>({status:200,token:++tokens}),read:async i=>{
    files++
    return i==='wait'?{status:429,retryInSeconds:900}:i==='stop'?{status:429,retryInSeconds:-1}:{status:200}
  }},()=>now)
  await Promise.all(Array.from({length:300},(_,i)=>s.request(i)))
  const total=tokens
  await s.request('wait').catch(()=>{})
  now+=899999
  await s.request(1).catch(()=>{})
  const held=files===301
  now++
  await s.request(2)
  await s.request('stop').catch(()=>{})
  now+=86400000
  await s.request(3).catch(()=>{})
  if(!held||files!==303||total!==1||s.resumeAt()!==Infinity)throw Error('Controle mislukt.')
  return '300 detailaanvragen, 1 token. Een wachttijd van 15 minuten werd gerespecteerd. Bij een onbekende eindtijd (−1) stopten alle volgende aanvragen.'
}
