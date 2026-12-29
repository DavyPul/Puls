import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DatabaseSync, type SQLInputValue} from 'node:sqlite'
import {cloudRequest} from '../app/cloud-server'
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
  db.exec(readFileSync('drizzle/0001_sudden_dark_beast.sql','utf8'))
  db.exec(readFileSync('drizzle/0000_fantastic_captain_america.sql','utf8'))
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
  return {request,db,transport,sent,headers}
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
