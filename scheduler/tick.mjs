// Standalone scheduler client. No Garmin credentials or measurements.
const results = new Set(['idle','empty','saved','partial','limited','stopped','expired','failed','busy'])
export async function tick({PULS_SITE_HOST:host,PULS_SITE_ACCESS:access},send=fetch) {
  if(typeof host!=='string' || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.chatgpt\.site$/.test(host)
    ||typeof access!=='string'||!/^[!-~]{8,8192}$/.test(access))throw Error('Missing private scheduler configuration')
  // Only dispatch to the configured native Site origin. Reject redirects
  // before they can carry the platform credential to a second host.
  let response
  try{
    response=await send('https://'+host+'/api/cloud',{
      method:'POST',redirect:'manual',signal:AbortSignal.timeout(105000),
      headers:{'OAI-Sites-Authorization':'Bearer '+access,'Content-Type':'application/json','X-Puls':'garmin-tick'},
      body:'{}'
    })
  }catch{throw Error('Site unavailable')}
  if(response.status!==200||!response.headers.get('content-type')?.includes('application/json'))
    throw Error('Site dispatch rejected')
  const result=await response.json().catch(()=>null)
  if(!Number.isSafeInteger(result?.heartbeat)||!results.has(result.outcome))throw Error('Unexpected dispatch response')
  if(['expired','failed','busy'].includes(result.outcome))throw Error('Check job status in Puls')
  return result.outcome
}

export default {
  async scheduled(_event,env){await tick(env)}
}
