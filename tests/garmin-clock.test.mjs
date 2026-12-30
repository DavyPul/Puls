import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import worker,{tick} from '../scheduler/tick.mjs'

// Reserved, synthetic settings. No network request leaves the test.
const config={PULS_SITE_HOST:'private-puls.example.chatgpt.site',PULS_SITE_ACCESS:'synthetic-value'}

test('A standalone timer wakes Puls once every ten minutes with no Garmin details',async t=>{
  const source=readFileSync('scheduler/wrangler.toml','utf8')
  assert.match(source,/crons = \["\*\/10 \* \* \* \*"\]/)
  assert.match(source,/workers_dev = false/)
  assert.equal(worker.fetch,undefined)
  const send=t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(url,'https://'+config.PULS_SITE_HOST+'/api/cloud')
    assert.equal(options.redirect,'manual')
    assert.equal(options.method,'POST')
    assert.equal(options.body,'{}')
    assert.equal(options.headers['OAI-Sites-Authorization'],'Bearer '+config.PULS_SITE_ACCESS)
    assert.equal(options.headers['X-Puls'],'garmin-tick')
    assert.equal(options.headers['Content-Type'],'application/json')
    return Response.json({outcome:'idle',heartbeat:Date.now()})
  })
  await worker.scheduled({},config)
  assert.equal(send.mock.callCount(),1)
})

test('Disallow arbitrary origins, unsafe credentials, redirects and unexpected responses',async()=>{
  for(const host of ['other.example.test','example.chatgpt.site@host.test','example.chatgpt.site/path','user:pass@'+config.PULS_SITE_HOST]){
    await assert.rejects(tick({...config,PULS_SITE_HOST:host},()=>Promise.reject(Error())),/Missing private/)
  }
  await assert.rejects(tick({...config,PULS_SITE_ACCESS:''}),/Missing private/)
  let calls=0
  await assert.rejects(tick(config,()=>{calls++;return new Response(null,{status:302,headers:{Location:'https://example.test'}})}),/rejected/)
  assert.equal(calls,1)
  await assert.rejects(tick(config,()=>Response.json({outcome:'idle'})),/Unexpected/)
  await assert.rejects(tick(config,()=>Response.json({heartbeat:Date.now(),outcome:'expired'})),/Check job/)
  assert.equal(await tick(config,()=>Response.json({heartbeat:Date.now(),outcome:'limited'})),'limited')
})
