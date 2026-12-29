import test from 'node:test'
import assert from 'node:assert/strict'
import {demo} from '../app/core'
import {records,backup,dateOK} from '../app/lab-backup.js'
import {detectClimbs} from '../app/cycling-analysis'
const end='2026-12-29', data=demo(end,1200)
const d={date:end,sleep:460,rest:52,hrv:55,breath:14,temp:0}
const collect=async blob=>Array.fromAsync(records(blob))
const json=x=>new Blob([JSON.stringify({cadans:1,data:x})])
test('zeven beklimmingen met het originele algoritme',()=>{
 const a=data.acts.find(x=>x.id==='demo1')
 assert.equal(detectClimbs(a.points).climbs.length,7)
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
