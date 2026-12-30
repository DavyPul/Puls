import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DatabaseSync, type SQLInputValue} from 'node:sqlite'
import {cloudRequest} from '../app/cloud-server'
import {fillDay} from '../app/garmin-job'
import {codec} from '../app/cloud-records'
import {exchange, Overlap, removeOnline, SyncProblem, type Transport} from '../app/cloud-client'
import {rebase, type Snapshot, type Version, type CloudResult} from '../app/cloud-model'
import {initial, range} from '../app/core'
import {parseGarmin} from '../app/garmin'
import {batteryPlot} from '../app/battery-plot'

const origin='https://puls.example.test'
const owner='test@example.test'
const version=({generation,revision}:Version)=>({generation,revision})
function blank():Snapshot {
  return {real:{days:[],acts:[]},pref:{...initial},favoriteKeys:['rest','sleep','hrv','stress'],last:''}
}
function device(count=1) {
  const d=blank()
  d.pref.name='Voorbeeld'
  d.last='2026-12-19T07:56:40.000Z'
  d.real.days=range('2026-12-19',count).map(date=>({date,hrv:44,sleep:420,temp:-0.3,vo2:50,vo2General:47.5}))
  d.real.acts=[{id:'xyz',date:'2026-12-19',sport:'Kracht',name:'Testtraining',clock:'07:40',sec:700,
    garminId:'7463',lifts:[{name:'Squat',kg:45,reps:5}]}]
  return d
}

// In-memory adapter exercises the checked-in migration and exact queries in transactions.
function database() {
  const db=new DatabaseSync(':memory:')
  db.exec(readFileSync('drizzle/0000_fantastic_captain_america.sql','utf8'))
  db.exec(readFileSync('drizzle/0001_sudden_dark_beast.sql','utf8'))
  db.exec(readFileSync('drizzle/0002_garmin_job.sql','utf8'))
  function prepare(sql:string) {
    const indices:number[]=[]
    const stmt=db.prepare(sql.replace(/\?(\d+)/g,(_,i)=>{indices.push(Number(i)-1);return '?'}))
    let params:SQLInputValue[]=[]
    return {
      bind(...values:SQLInputValue[]){params=indices.length?indices.map(i=>values[i]):values;return this},
      first(){return stmt.get(...params)??null},
      all(){return {results:stmt.all(...params)}},
      run(){return {meta:stmt.run(...params)}},
      execute(){return stmt.columns().length?this.all():this.run()},
    }
  }
  const DB={prepare,batch(queries:ReturnType<typeof prepare>[]){
    db.exec('BEGIN')
    try{
      const data=queries.map(q=>q.execute())
      db.exec('COMMIT')
      return data
    }catch(error){db.exec('ROLLBACK');throw error}
  }} as unknown as D1Database
  const headers={'oai-authenticated-user-id':'abc','oai-authenticated-user-email':owner}
  const request=(payload:unknown,user:Record<string,string>=headers)=>cloudRequest(new Request(origin+'/api/cloud',{
    method:'POST',headers:{origin,'content-type':'application/json','x-puls':'database',...user},
    body:JSON.stringify(payload)
  }),{DB,PULS_OWNER:owner,PULS_SEAL:Buffer.alloc(32,9).toString('base64')})
  const sent:string[]=[]
  const transport:Transport=async payload=>{
    sent.push(JSON.stringify(payload))
    const result=await request(payload)
    const body=await result.json() as CloudResult & {code:string}
    if(!result.ok) throw new SyncProblem(body.code)
    return body
  }
  const secret=Buffer.alloc(32,9).toString('base64')
  const tick=async(extra:Record<string,string>={},body='{}')=>cloudRequest(new Request(origin+'/api/cloud',{
    method:'POST',headers:{'content-type':'application/json','x-puls':'garmin-tick',...extra},body
  }),{DB,PULS_OWNER:owner,PULS_SEAL:secret})
  return {request,db,transport,sent,headers,tick,secret}
}

test('Storage requires owner identity, expected origin, explicit activation and a strict schema',async()=>{
  const {request,transport,headers,db}=database()
  const status={action:'status'}
  assert.equal((await request(status,{})).status,401)
  assert.equal((await request(status,{...headers,origin:'https://elsewhere.test'})).status,403)
  assert.equal((await request(status,{'oai-authenticated-user-email':'other@example.test'})).status,403)
  assert.equal((await request(status,{'oai-authenticated-user-id':'new'})).status,403)
  assert.equal((await request({...status,key:'reject'})).status,400)
  assert.deepEqual(await transport(status),{status:null})
  assert.equal(db.prepare('SELECT * FROM puls_account').get(),undefined)
  await assert.rejects(exchange(device(),undefined,{transport}),{code:'removed'})
  const saved=await exchange(device(),undefined,{transport,activate:true})
  const query={action:'read',...version(saved.status),since:0}
  assert.equal((await request(query,{'oai-authenticated-user-id':'abc'})).status,200)
  assert.equal((await request(query,{'oai-authenticated-user-email':owner})).status,200)
  assert.equal((await request(query,{...headers,'oai-authenticated-user-id':'another'})).status,403)
  const bad={action:'write',...version(saved.status),changes:[{key:'d:2026-12-19',value:{date:'2026-12-19',key:'reject'}}]}
  assert.equal((await request(bad)).status,400)
  assert.equal((await request({action:'remove',...version(saved.status)})).status,400)
  assert.match((await request(status)).headers.get('cache-control')!,/no-store/)
  db.close()
})

test('History round-trips across many pages. No demo, vault, archive or session travels',async()=>{
  const {transport,db,sent}=database()
  const local={...device(581),demo:true,vault:'not-for-server',archive:{next:5},session:'not-for-server'}
  const a=await exchange(local,undefined,{activate:true,transport})
  assert.equal(a.status.days,581)
  assert.equal(a.status.acts,1)
  assert.equal(a.status.revision,4)
  assert.doesNotMatch(sent.join(''),/archive|vault|not-for-server|session|demo/)
  const rows=db.prepare('SELECT content FROM puls_activities UNION ALL SELECT content FROM puls_preferences').all()
  assert.doesNotMatch(JSON.stringify(rows),/Testtraining|Squat|Voorbeeld|favoriteKeys/)
  const b=await exchange(blank(),undefined,{activate:true,transport})
  assert.deepEqual(b.base,device(581))
  assert.deepEqual(a.status,b.status)
  const k=sent.length
  await exchange(b.base,b,{transport})
  assert.equal(sent.length-k,1)
  db.close()
})

test('Daily note and Garmin update merge, conflicts require a choice and never overwrite unrelated fields',async()=>{
  const {transport,db}=database()
  const a=await exchange(device(),undefined,{activate:true,transport})
  const b=await exchange(blank(),undefined,{activate:true,transport})
  const phone=structuredClone(a.base)
  phone.real.days[0].hrv=60
  const desktop=structuredClone(b.base)
  desktop.real.days[0].journal={note:'Goed geslapen'}
  const a2=await exchange(phone,a,{transport})
  const b2=await exchange(desktop,b,{transport})
  assert.equal(b2.base.real.days[0].hrv,60)
  assert.equal(b2.base.real.days[0].journal?.note,'Goed geslapen')
  assert.deepEqual(rebase(a.base,desktop,a2.base),b2.base)
  const second=structuredClone(b2.base)
  second.real.days[0].hrv=61
  const b3=await exchange(second,b2,{transport})
  phone.real.days[0].hrv=62
  phone.real.acts[0].favorite=true
  await assert.rejects(exchange(phone,a2,{transport}),Overlap)
  assert.deepEqual((await transport({action:'status'})).status,b3.status)
  const a3=await exchange(phone,a2,{transport,resolve:{choice:'online',status:b3.status}})
  assert.equal(a3.base.real.days[0].hrv,61)
  assert.equal(a3.base.real.acts[0].favorite,true)
  assert.deepEqual((await exchange(b3.base,b3,{transport})).base,a3.base)
  db.close()
})

test('Deleted activities stay deleted. A stale copy cannot restore a wiped database',async()=>{
  const {transport,db}=database()
  const a=await exchange(device(),undefined,{activate:true,transport})
  const b=await exchange(blank(),undefined,{activate:true,transport})
  const local=structuredClone(a.base)
  local.real.acts=[]
  const a2=await exchange(local,a,{transport})
  await assert.rejects(removeOnline(a.status,transport),{code:'changed'})
  assert.equal(db.prepare('SELECT content FROM puls_activities').get()?.content,null)
  const b2=await exchange(b.base,b,{transport})
  assert.equal(b2.base.real.acts.length,0)
  await removeOnline(a2.status,transport)
  await assert.rejects(exchange(b2.base,b2,{transport}),{code:'removed'})
  assert.deepEqual(await transport({action:'status'}),{status:null})
  for(const name of ['puls_account','puls_days','puls_activities','puls_preferences'])
    assert.equal(db.prepare('SELECT * FROM '+name).get(),undefined)
  const fresh=await exchange(blank(),undefined,{activate:true,transport})
  assert.notEqual(fresh.status.generation,b2.status.generation)
  await assert.rejects(exchange(b2.base,b2,{transport}),{code:'removed'})
  db.close()
})

test('Retry of an interrupted first upload adds only missing records',async()=>{
  const {transport,db}=database()
  let writes=0
  const interrupted:Transport=async payload=>{
    if(payload.action==='write' && ++writes===2) throw new SyncProblem('offline')
    return transport(payload)
  }
  const first=device(345)
  await assert.rejects(exchange(first,undefined,{activate:true,transport:interrupted}),{code:'offline'})
  assert.equal((await transport({action:'status'})).status?.days,150)
  const retry=await exchange(first,undefined,{activate:true,transport})
  assert.equal(retry.status.revision,3)
  const downloaded=await exchange(blank(),undefined,{activate:true,transport})
  assert.deepEqual(downloaded.base,first)
  db.close()
})

test('Parallel edits use one version and never silently overwrite an intervening write',async()=>{
  const {transport,db}=database()
  const a=await exchange(device(),undefined,{activate:true,transport})
  const b=await exchange(blank(),undefined,{activate:true,transport})
  const x=structuredClone(a.base), y=structuredClone(b.base)
  x.real.acts[0].note='Thuis'
  y.real.days[0].hrv=52
  const results=await Promise.allSettled([exchange(x,a,{transport}),exchange(y,b,{transport})])
  assert.equal(results.filter(i=>i.status==='fulfilled').length,1)
  assert.ok(results.some(i=>i.status==='rejected'&&i.reason.code==='changed'))
  const next=results[0].status==='rejected'?await exchange(x,a,{transport}):await exchange(y,b,{transport})
  assert.equal(next.base.real.days[0].hrv,52)
  assert.equal(next.base.real.acts[0].note,'Thuis')
  db.close()
})

test('A damaged entry cannot be displayed as a valid empty collection',async()=>{
  const {transport,db}=database()
  await exchange(device(),undefined,{activate:true,transport})
  db.exec("UPDATE puls_days SET content=(SELECT content FROM puls_activities LIMIT 1)")
  await assert.rejects(exchange(blank(),undefined,{activate:true,transport}),{code:'unavailable'})
  db.close()
})

test('Puls 12 preserves habits, sleep plan, fitness age and perceived effort across two devices',async()=>{
  const {transport}=database()
  const a=device()
  Object.assign(a.real.days[0],{habits:{work:true,relax:false},loggedNap:25,goalWake:405,fitnessAge:44.5,
    stressCurve:[null,14,55],fatPercent:24,readiness:72})
  Object.assign(a.real.acts[0],{rpe:6,muscleRpe:7})
  const saved=await exchange(a,undefined,{activate:true,transport})
  const restored=await exchange(blank(),undefined,{activate:true,transport})
  assert.deepEqual(restored.base,saved.base)
  assert.deepEqual(restored.base.real,a.real)
})

test('Sleep timeline survives online storage, a summary update and a second device',async()=>{
  const {transport,db}=database()
  const original=device()
  const d=original.real.days[0]
  const start=Date.parse('2026-12-18T22:10:00Z')
  const mid=start+200*60000
  d.sleepTimeline={source:'fit',segments:[
    {stage:'light',start,end:mid},
    {stage:'awake',start:mid,end:mid+60000},
    {stage:'rem',start:mid+60000,end:mid+221*60000}
  ]}
  d.awakeCount=1
  const checkpoint=await exchange(original,undefined,{activate:true,transport})
  const phone=await exchange(blank(),undefined,{activate:true,transport})
  assert.deepEqual(phone.base.real.days[0].sleepTimeline,d.sleepTimeline)
  const changed=structuredClone(original)
  changed.real.days[0].score=85
  await exchange(changed,checkpoint,{transport})
  const refreshed=await exchange(phone.base,phone,{transport})
  assert.deepEqual(refreshed.base.real.days[0],changed.real.days[0])
  db.close()
})

test('Per-track visibility, viewer permissions, link rotation, revocation and automatic cleanup',async()=>{
  const {request,transport,db}=database()
  const profile=device()
  const base=profile.real.acts[0]
  Object.assign(base,{note:'personal',hr:115,km:4,points:[{sec:25,hr:135,x:5.1,y:50.1}]})
  profile.real.acts.push({...base,garminId:'14',id:'other',note:'hidden',km:10})
  const cp=await exchange(profile,undefined,{activate:true,transport})
  const share={action:'track',id:'a:g7463',generation:cp.status.generation}
  const visitor={'oai-authenticated-user-email':'friend@example.test','oai-authenticated-user-id':'viewer'}
  const view=(link:string)=>request({link},{...visitor,'x-track':'view'})
  const set=async(fields:number)=>(await (await request({...share,fields})).json() as {link:string}).link
  assert.deepEqual(await (await request(share)).json(),{fields:0})
  assert.equal((await request({...share,fields:1},visitor)).status,403)
  const link=await set(1)
  assert.equal((await request({link},{'x-track':'view'})).status,401)
  assert.equal((await request({action:'status'},visitor)).status,403)
  assert.deepEqual(await (await view(link)).json(),{track:{sport:'Kracht',sec:700,km:4}})
  assert.deepEqual(await (await request({...share,id:'a:g14'})).json(),{fields:0})
  const next=await set(4)
  assert.equal((await view(link)).status,404)
  assert.deepEqual(await (await view(next)).json(),{track:{sport:'Kracht',points:[{x:5.1,y:50.1}]}})
  await set(0)
  assert.equal((await view(next)).status,404)
  const last=await set(12)
  profile.real.acts.shift()
  await exchange(profile,cp,{transport})
  assert.equal((await view(last)).status,404)
  assert.equal(db.prepare('SELECT * FROM puls_tracks').all().length,0)
})

test('Sync across devices keeps the newest measured Body Battery and Cirqa sample with the correct readings',async()=>{
  const {transport,db}=database()
  const a=await exchange(device(),undefined,{activate:true,transport})
  const b=await exchange(blank(),undefined,{activate:true,transport})
  const phone=structuredClone(a.base),desktop=structuredClone(b.base)
  const t=Date.parse('2026-12-19T08:30:00Z')
  Object.assign(phone.real.days[0],{batteryAt:t,battery:45,energy:[52,45],cirqa:{percent:13,at:t,source:'Bluetooth'}})
  Object.assign(desktop.real.days[0],{batteryAt:t-600000,battery:52,energy:[52],cirqa:{percent:14,at:t-600000,source:'FIT'},sleep:430})
  const current=await exchange(phone,a,{transport})
  const next=await exchange(desktop,b,{transport})
  const merged={...current.base.real.days[0],sleep:430}
  assert.deepEqual(next.base.real.days[0],merged)
  assert.deepEqual(rebase(b.base,desktop,current.base).real.days[0],merged)
  assert.deepEqual((await exchange(current.base,current,{transport})).base.real.days[0],merged)
  db.close()
})

test('Different fragments with the same last sample survive encrypted storage and a second device',async()=>{
  const {transport,db}=database()
  try {
    const date='2026-12-19'
    const sample=(minute:number,value:number)=>[Date.parse(date+'T10:00:00Z')+minute*60000,'MEASURED',value]
    const fragment=(minute:number,value:number)=>parseGarmin([{date,bodyBatteryValuesArray:[
      sample(minute,value),sample(10,55)
    ]}]).days[0]
    const first=device()
    first.real.days=[fragment(0,63)]
    const a=await exchange(first,undefined,{activate:true,transport})
    const second=device()
    second.real.days=[fragment(5,57)]
    const b=await exchange(second,undefined,{activate:true,transport})
    const back=await exchange(a.base,a,{transport})
    const restored=await exchange(blank(),undefined,{activate:true,transport})
    for (const result of [b,back,restored]) {
      const plot=batteryPlot(result.base.real.days[0])
      assert.deepEqual(plot.ticks,['11:00','11:05','11:10'])
      assert.deepEqual(plot.list,[63,57,55])
    }
    assert.doesNotMatch(JSON.stringify(db.prepare('SELECT content FROM puls_days').all()),/batteryReadings/)
  }finally{db.close()}
})

test('Status and invalid writes leave all tables empty. Removal also clears active shares',async()=>{
  const {request,db,transport}=database()
  const counts=()=>['account','days','activities','preferences','tracks'].map(table=>
    db.prepare('SELECT count(*) AS n FROM puls_'+table).get()?.n)
  try {
    assert.equal((await request({action:'status'})).status,200)
    assert.equal((await request({action:'activate',secret:'marker'})).status,400)
    assert.deepEqual(counts(),[0,0,0,0,0])
    const cp=await exchange(device(),undefined,{activate:true,transport})
    const link=await request({action:'track',id:'a:g7463',generation:cp.status.generation,fields:1})
    assert.equal(link.status,200)
    assert.deepEqual(counts(),[1,1,1,2,1])
    await removeOnline(cp.status,transport)
    assert.deepEqual(counts(),[0,0,0,0,0])
  } finally { db.close() }
})

test('Puls bewaart de check-in en eigen hellingnaam versleuteld, met behoud van het traject op een tweede toestel',async()=>{
  const {transport,db}=database()
  try{
    const original=device()
    original.real.days[0].labCheck=4
    Object.assign(original.real.acts[0],{sport:'Fietsen',labClimbs:{0:{name:'Mijn lokale helling',path:[{x:3,y:50},{x:3.1,y:50.1}]}}})
    await exchange(original,undefined,{activate:true,transport})
    const content=db.prepare('SELECT content FROM puls_activities UNION ALL SELECT content FROM puls_days').all()
    assert.doesNotMatch(JSON.stringify(content),/Mijn lokale helling|labCheck|labClimbs/)
    const restored=await exchange(blank(),undefined,{activate:true,transport})
    assert.deepEqual(restored.base.real,original.real)
  }finally{db.close()}
})

const day='2026-03-29'
const noon=Date.parse(day+'T12:00:00+02:00')
const first=noon-900000
const later=noon-300000
const jobKey='test-key-for-job'
async function jobFixture(t:import('node:test').TestContext) {
  const {request,db,transport,headers,tick,secret}=database()
  let now=noon
  t.mock.method(Date,'now',()=>now)
  const increase=(minutes=10)=>{now+=minutes*60000}
  const initial=blank()
  initial.real.days=[{date:day,steps:300,stress:28,thermometer:{time:'09:00',site:'Oor',celsius:37},
    battery:71,batteryAt:first,batteryReadings:[{at:first,value:71}]}]
  const saved=await exchange(initial,undefined,{activate:true,transport})
  const generation=saved.status.generation
  const payload=(type:string)=>({action:'job',generation,operation:type==='start'?{type,key:jobKey}:{type}})
  const control=async(type:string)=>{
    const res=await request(payload(type))
    const raw=await res.text()
    assert.equal(res.status,200,raw)
    assert.doesNotMatch(raw,/test-key-for-job|test-access|credential|thermometer|batteryReadings/)
    return JSON.parse(raw).job
  }
  const history=()=>db.prepare('SELECT slot,content FROM puls_garmin_history ORDER BY slot').all()
  const run=async()=>{const r=await tick();assert.equal(r.status,200);return await r.json() as {outcome:string;heartbeat:number}}
  return {db,transport,headers,request,run,tick,history,secret,increase,saved,generation,control,payload}
}

test('Service dispatch only wakes the job. No visitor can submit service requests or change its target',async t=>{
  const f=await jobFixture(t)
  const calls=t.mock.method(globalThis,'fetch',async()=>{throw Error()})
  assert.equal((await f.run()).outcome,'idle')
  assert.equal((await f.control('status')).heartbeat,noon)
  assert.equal((await f.tick(f.headers)).status,403)
  assert.equal((await f.tick({origin})).status,403)
  assert.equal((await f.tick({},'{"date":"2026-01-01"}')).status,400)
  assert.equal((await f.tick({'oai-authenticated-user-id':'','oai-authenticated-user-email':'','cookie':''})).status,200)
  assert.equal((await f.tick({'sec-fetch-site':'same-origin'})).status,403)
  assert.equal((await f.request(f.payload('start'),{'oai-authenticated-user-email':'other@example.test'})).status,403)
  assert.equal((await f.request(f.payload('start'),{})).status,401)
  assert.equal((await f.request({...f.payload('start'),generation:crypto.randomUUID()})).status,410)
  assert.equal((await f.request({...f.payload('start'),target:'test'})).status,400)
  assert.equal(calls.mock.callCount(),0)
  assert.equal(f.history().length,0)
  f.db.close()
})

test('Two actual ten-minute windows append missing Garmin points once, preserve existing values, and hydrate a fresh phone',async t=>{
  const f=await jobFixture(t)
  let tokens=0,round=0
  const paths:string[]=[]
  t.mock.method(globalThis,'fetch',async (path:string,init:RequestInit)=>{
    const url=new URL(path)
    assert.equal(url.origin,'https://personal.connectapi.garmin.com')
    const auth=new Headers(init.headers).get('authorization')
    if(init.method==='POST'){
      assert.equal(auth,'ApiKey '+jobKey)
      tokens++
      return Response.json({access_token:'test-access-token',expires_in:86400})
    }
    assert.equal(auth,'Bearer test-access-token')
    paths.push(url.pathname)
    if(url.pathname.includes('usersummary/daily')){
      round++
      return Response.json({calendarDate:day,bodyBatteryMostRecentValue:65-round,totalSteps:900+round,averageStressLevel:20})
    }
    if(url.pathname.includes('bodyBattery')){
      assert.equal(url.searchParams.get('chunks'),'288')
      return Response.json([{calendarDate:day,bodyBatteryValuesArray:[[first,44],[later,70-round],...(round===2?[[noon,67]]:[])]}])
    }
    if(url.pathname.includes('dailyHeartRate'))return Response.json({calendarDate:day,
      heartRateValues:[[first,65+round],[later,81],...(round===2?[[noon,75]]:[])]})
    if(url.pathname.includes('stats/stress'))return Response.json([{calendarDate:day,averageStressLevel:24,
      stressValuesArray:[[first,0],[later,-1],...(round===2?[[noon,35]]:[])]}])
    if(url.pathname.includes('activities/search'))return Response.json([{activityId:81,startTimeLocal:day+' 10:00:00',
      activityName:'Test activity',duration:360,activityType:{typeKey:'cycling'}}])
    return new Response(null,{status:204})
  })
  const armed=await f.control('start')
  assert.equal(armed.enabled,true)
  assert.equal(armed.result,'saved')
  assert.deepEqual(armed.added,{pulse:2,battery:1,stress:1,average:true,overview:true})
  assert.equal(f.history().length,1)
  const previous=f.history()[0]
  assert.equal((await f.run()).outcome,'idle')
  f.increase()
  const outcomes=await Promise.all([f.run(),f.run()])
  assert.deepEqual(outcomes.map(x=>x.outcome).sort(),['idle','saved'])
  assert.equal(tokens,1)
  assert.equal(round,2)
  assert.deepEqual((await f.control('status')).added,{pulse:1,battery:1,stress:1,average:true,overview:true})
  assert.equal(paths.filter(x=>x.includes('/stats/stress/')).length,2)
  assert.equal(f.history().length,2)
  assert.deepEqual(previous,f.history()[0])
  assert.doesNotMatch(JSON.stringify([...f.history(),...f.db.prepare('SELECT * FROM puls_garmin_job').all()]),
    /test-access-token|test-key-for-job|batteryReadings|pulseReadings|thermometer/)
  const last=f.history()[1]
  const crypt=await codec(f.secret,f.generation)
  const decoded=await crypt.unseal('job:slot:'+last.slot,String(last.content)) as {day:import('../app/core').Day}
  assert.deepEqual(decoded.day.batteryReadings,[{at:noon,value:67}])
  assert.deepEqual(decoded.day.pulseReadings,[{at:noon,value:75}])
  assert.equal(decoded.day.steps,902)
  const current=await exchange(blank(),undefined,{activate:true,transport:f.transport})
  const d=current.base.real.days[0]
  assert.equal(d.thermometer?.celsius,37)
  assert.equal(d.steps,300)
  assert.equal(d.stress,28)
  assert.equal(d.stepChecks?.[0][2],120)
  assert.deepEqual(d.batteryReadings?.map(p=>p.value),[71,69,67])
  assert.deepEqual(d.pulseReadings?.map(p=>p.value),[66,81,75])
  assert.deepEqual(d.stressReadings?.map(p=>p.value),[0,35])
  assert.deepEqual(d.garminChecks?.map(p=>p.battery),[64,63])
  assert.equal(current.base.real.acts.length,1)
  assert.equal((await f.control('stop')).enabled,false)
  assert.equal(f.db.prepare('SELECT credential FROM puls_garmin_job').get()?.credential,null)
  f.increase()
  assert.equal((await f.run()).outcome,'idle')
  assert.equal(f.history().length,2)
  await removeOnline(current.status,f.transport)
  assert.equal(f.history().length,0)
  assert.equal(f.db.prepare('SELECT * FROM puls_garmin_job').get(),undefined)
  f.db.close()
})

test('Rate limiting persists across calls, then a denied key is erased without changing health data',async t=>{
  const f=await jobFixture(t)
  let requests=0
  t.mock.method(globalThis,'fetch',async()=>++requests===1?
    Response.json({retryInSeconds:1700},{status:429,headers:{'retry-after':'1800'}}):new Response(null,{status:403}))
  const job=await f.control('start')
  assert.equal(job.result,'limited')
  assert.equal(job.nextTry,noon+1800000)
  f.increase(20)
  assert.equal((await f.run()).outcome,'idle')
  f.increase(10)
  assert.equal((await f.run()).outcome,'expired')
  assert.equal((await f.control('status')).enabled,false)
  f.increase(10)
  assert.equal((await f.run()).outcome,'idle')
  assert.equal(requests,2)
  assert.equal(f.history().length,0)
  assert.equal((await f.transport({action:'status'})).status?.revision,f.saved.status.revision)
  f.db.close()
})

test('A job stopped during the Garmin call cannot re-arm itself or commit a partial snapshot',async t=>{
  const f=await jobFixture(t)
  t.mock.method(globalThis,'fetch',async(_:string,init:RequestInit)=>{
    if(init.method==='POST'){
      await f.control('stop')
      return new Response('test-access-token')
    }
    return Response.json({calendarDate:day,totalSteps:999})
  })
  assert.equal((await f.control('start')).enabled,false)
  assert.equal(f.history().length,0)
  assert.equal((await f.transport({action:'status'})).status?.revision,f.saved.status.revision)
  f.db.close()
})

test('Missing slots are filled without moving or replacing previous readings and daily means remain separate',()=>{
  const {out}=fillDay({date:day,stressCurve:[0,null,52],pulse:[60,null],hrvReadings:[{at:first,value:43}]},
    {date:day,stressCurve:[66,20],pulse:[75,85],hrvReadings:[{at:first,value:46},{at:later,value:45}],
    stress:37,batterySummary:{receivedAt:noon,value:35}},noon)
  assert.deepEqual(out.pulse,[60,85])
  assert.deepEqual(out.stressCurve,[0,20,52])
  assert.deepEqual(out.hrvReadings?.map(p=>p.value),[43,45])
  assert.equal(out.batteryReadings,undefined)
  assert.equal(out.stressReadings,undefined)
  assert.equal(out.garminChecks?.[0].stress,37)
})
