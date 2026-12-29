import test from 'node:test'
import assert from 'node:assert/strict'
import {demo} from '../app/core'
import {runReport,timeString} from '../app/run-report.js'
import {session,simulate,retryDelay} from '../app/session.js'
import {records,backup,dateOK} from '../app/lab-backup.js'
import {detectClimbs} from '../app/cycling-analysis'
const end='2026-12-29', data=demo(end)
const d={date:end,sleep:460,rest:52,hrv:55,breath:14,temp:0}
const collect=async blob=>Array.fromAsync(records(blob))
const json=x=>new Blob([JSON.stringify({cadans:1,data:x})])
test('zeven beklimmingen met het originele algoritme',()=>{
 const a=data.acts.find(x=>x.id==='demo1')
 assert.equal(detectClimbs(a.points).climbs.length,7)
})
const run={km:10,sec:3600,points:Array.from({length:361},(_,i)=>({sec:i*10,speed:10,hr:145}))}
test('exact gelijkmatig looptempo en correcte snelste stukken',()=>{
 const report=runReport(run)
 assert.equal(report.splits.length,10)
 for(const s of report.splits){assert.equal(Math.round(s.pace),360);assert.equal(Math.round(s.hr),145)}
 assert.equal(timeString(report.best[5]),'30:00')
 assert.equal(timeString(report.best[10]),'1:00:00')
 assert.ok(Math.abs(report.drift)<1e-8)
})
test('geen records bij meetgaten, pauzes of afstandsconflicten',()=>{
 for(const patch of [{gap:true},{pauseUntil:45},{speed:null},{sec:0}]){
 const a=structuredClone(run);Object.assign(a.points[1],patch);assert.equal(runReport(a),undefined)
 }
 assert.equal(runReport({...run,km:8}),undefined)
})
test('resterende 200 m krijgen eigen rij, geen fictieve 10 km',()=>{
 const x=runReport(data.acts.find(x=>x.id==='demo2'))
 assert.equal(x.splits.length,9);assert.equal(x.best[10],undefined)
 assert.ok(Math.abs(x.splits.at(-1).km-.2)<1e-8)
})
test('Garmin-simulatie bundelt 300 aanvragen en respecteert pauze',async()=>{
 assert.match(await simulate(),/300 detailaanvragen, 1 token/)
})
test('vroeg vervallende sleutel en geen herhaling bij toegangsweigering',async()=>{
 let n=0,now=0
 const s=session({authenticate:async()=>({token:++n,status:200,expiresAt:now+600000}),read:async status=>({status})},()=>now)
 await s.request(200);now=299999;await s.request(200);assert.equal(n,1)
 now++;await s.request(200);assert.equal(n,2)
 await assert.rejects(s.request(403))
 await assert.rejects(s.request(200));assert.equal(n,2)
})
test('wachttijd neemt de langste waarde, ook bij een HTTP-datum',()=>{
 assert.equal(retryDelay({retryInSeconds:120,retryAfter:'400'},0),400000)
 assert.equal(retryDelay({retryInSeconds:-1},0),Infinity)
 assert.equal(retryDelay({retryAfter:new Date(180000).toUTCString()},0),180000)
})
test('v25 JSON met alle 191 dagen en 194 activiteiten is leesbaar',async()=>{
 assert.equal((await collect(json({days:data.days,acts:data.acts}))).length,385)
})
test('stream verwerkt gesplitste quotes, unicode, accolades en omgekeerde veldvolgorde',async()=>{
 const x={acts:[],days:[{date:end,journal:{note:'😀 "deze }], \\" en , tekst"'}}]}
 const bytes=new TextEncoder().encode(JSON.stringify({cadans:1,data:x},null,2))
 const result=await collect({size:bytes.length,stream:()=>new ReadableStream({start(c){for(const b of bytes)c.enqueue(Uint8Array.of(b));c.close()}})})
 assert.deepEqual(result,[['days',x.days[0]]])
})
test('onvolledige, abnormale en gevaarlijke invoer weigeren',async()=>{
 assert.equal(dateOK('2026-02-29'),false)
 for(const blob of [json({days:[{date:end,hrv:'52'}],acts:[]}),json({days:[],acts:[]}),json({days:[{date:end,token:'fake'}],acts:[]}),new Blob(['{"cadans":1,"data":{"days":[{"date":"2026-12-29"}],"acts":['] ),json({days:[{date:'2026-11-31'}],acts:[]}),json({days:[],acts:[{name:'defect'}]})])await assert.rejects(collect(blob))
})
test('controle op tussentijdse wijzigingen bij export',async()=>{
 await assert.rejects(backup({days:[d],acts:[]},()=>{},()=>{throw Error('conflict')}),/conflict/)
})
