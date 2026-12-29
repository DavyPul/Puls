import test from 'node:test'
import assert from 'node:assert/strict'
import {sync} from '../app/sync'
import {ticketBox,pauseSeconds} from '../app/garmin-ticket'
import {remote,clearTicket,resumeGarmin,GarminError} from '../app/store'
const origin='https://lab.example.test'
const date='2026-12-29'
const secret=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
const headers={'x-puls-session':crypto.randomUUID(),'x-cadans':'sync','content-type':'application/json',origin,'oai-authenticated-user-id':'test-owner'}
const call=(auth:object,h:Record<string,string>={})=>sync(new Request(origin+'/api/garmin',{
  method:'POST',headers:{...headers,...h},body:JSON.stringify({date,metric:'steps',days:1,...auth})}),secret)
const access='demo-opaque-access-001'
test('300 opeenvolgende detailaanvragen via de echte client en route met een testserver, één sleuteluitwisseling',async t=>{
  clearTicket()
  t.after(clearTicket)
  let count=0,files=0,keys=0
  t.mock.method(globalThis,'fetch',async(url:string,init:RequestInit)=>{
    if(url==='/api/garmin'){
      const body=JSON.parse(String(init.body))
      if(body.key)keys++
      if(files)assert.ok(body.ticket&&!body.key)
      const res=await sync(new Request(origin+url,{...init,headers:{...headers,...Object.fromEntries(new Headers(init.headers))}}),secret)
      assert.ok(!JSON.stringify([...res.headers]).includes(access))
      return res
    }
    const auth=new Headers(init.headers).get('authorization')
    if(init.method==='POST'){
      assert.equal(auth,'ApiKey mock-key-0123');count++
      return Response.json({access_token:access,expires_in:3600})
    }
    assert.equal(auth,'Bearer '+access);files++
    return new Response('fictief bestand')
  })
  for(let i=0;i<300;i++){
    const response=await remote('mock-key-0123',date,3,String(i+1))
    assert.equal(await response.text(),'fictief bestand')
  }
  assert.deepEqual([count,keys,files],[1,1,300])
})
test('een toegangsbewijs is gebonden aan de bezoeker en het tabblad, zonder nieuwe netwerkpoging bij een mismatch',async t=>{
  const net=t.mock.method(globalThis,'fetch',async(_url:string,init:RequestInit)=>init.method==='POST'?new Response(access):Response.json([]))
  const first=await call({key:'fixture-one'})
  const ticket=first.headers.get('X-Puls-Ticket')!
  assert.ok(ticket&&!ticket.includes(access))
  assert.ok(Number(first.headers.get('X-Puls-Valid'))<=86100)
  assert.equal((await call({ticket})).status,200)
  assert.equal((await call({ticket},{'oai-authenticated-user-id':'different-fixture'})).status,409)
  assert.equal((await call({ticket},{'x-puls-session':crypto.randomUUID()})).status,409)
  assert.equal((await call({ticket,key:'fixture-one'})).status,400)
  assert.equal(net.mock.callCount(),3)
})
test('het kortste verval geldt, verlopen toegangsbewijzen zijn onbruikbaar',async t=>{
  let now=Date.now()
  t.mock.method(Date,'now',()=>now)
  const box=(await ticketBox(new Headers(headers),secret))!
  const issued=(await box.issue(access,now,120))!
  assert.ok(issued.valid<120)
  assert.equal(await box.read(issued.ticket),access)
  now+=120000
  assert.equal(await box.read(issued.ticket),undefined)
  assert.equal(await box.issue(access,now,0),undefined)
})
test('de langste pauze wint, een onbepaalde limiet zet volgende clientaanvragen stil',async t=>{
  const header={'Retry-After':'600'}
  assert.equal(await pauseSeconds(Response.json({retryInSeconds:1200},{status:429,headers:header})),1200)
  assert.equal(await pauseSeconds(Response.json({retryInSeconds:30},{status:429,headers:header})),600)
  const net=t.mock.method(globalThis,'fetch',async()=>Response.json({retryInSeconds:-1},{status:429,headers:header}))
  const error=await call({key:'dummy-key'})
  assert.equal(error.status,429)
  assert.equal(error.headers.get('X-Puls-Pause'),'-1')
  net.mock.mockImplementation(async()=>error)
  await assert.rejects(remote('mock-key-0123',date,7),e=>e instanceof GarminError&&e.until===Infinity)
  await assert.rejects(remote('mock-key-0123',date,7),/geen hervattijd/)
  assert.equal(net.mock.callCount(),2)
  resumeGarmin()
})
test('een gedeeltelijke dag bewaart het wel ontvangen deel en vermeldt de wachttijd',async t=>{
  t.mock.method(globalThis,'fetch',async(url:string,init:RequestInit)=>{
    if(init.method==='POST')return new Response(access)
    if(url.includes('usersummary/daily'))return Response.json({calendarDate:date,totalSteps:1654})
    return Response.json({retryInSeconds:900},{status:429})
  })
  const r=await sync(new Request(origin+'/api/garmin',{method:'POST',headers,body:JSON.stringify({key:'fixture-one',days:1,metric:'delta',parts:['summary','energy'],date})}),secret)
  const result=await r.json() as {retryInSeconds?:number;warnings:string[];data:{days:{steps:number}[]}}
  assert.equal(result.retryInSeconds,900)
  assert.ok(result.warnings.includes('Garmin-limiet bereikt'))
  assert.equal(result.data.days[0].steps,1654)
})
