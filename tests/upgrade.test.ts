import 'fake-indexeddb/auto'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {deferred,initial} from '../app/core'
import {openRecords,repository,hydrate} from '../app/local-records'
import type {Saved} from '../app/store'
import {exportData} from './support/saved'
import {parseFile} from '../app/import'

const date='2026-12-28'
const snapshot=():Saved=>({
  real:{days:[{date,rest:58}],acts:[{id:'sample',name:'Rit',date,clock:'10:00',sport:'Fietsen',sec:150,
    points:[{sec:0,x:0.1,y:51},{sec:150,x:0.11,y:51}]}]},
  pref:{...initial,name:'Example'},demo:false,favoriteKeys:['rest','sleep'],last:date,
  archive:{seen:4,skipped:1,next:5,updated:date},ledger:{through:date}
})
function legacy(name:string,data?:unknown){
  return new Promise<IDBDatabase>((ok,fail)=>{
    const req=indexedDB.open(name,1)
    req.onupgradeneeded=()=>{
      const local=req.result.createObjectStore('local')
      if(data!==undefined)local.add(data,'data')
      local.add({marker:1},'vault')
      local.add('draft','puls-cirqa')
    }
    req.onerror=()=>fail(req.error)
    req.onsuccess=()=>ok(req.result)
  })
}
function get(db:IDBDatabase,key:string){
  return new Promise((ok,fail)=>{
    const req=db.transaction('local').objectStore('local').get(key)
    req.onsuccess=()=>ok(req.result)
    req.onerror=()=>fail(req.error)
  })
}
test('v25 overzetten bij een open tab bewaart profiel, archief, historiek, kluis en concept precies één keer',async()=>{
  const name=crypto.randomUUID(),source=snapshot()
  const old=await legacy(name,source)
  let blocked=0
  const db=await openRecords(name,()=>{blocked++;old.close()})
  assert.equal(blocked,1)
  assert.equal(db.version,2)
  const repo=repository(db),state=(await repo.read())!
  assert.equal(state.real.acts[0][deferred],true)
  const real=hydrate(state.real,await repo.paths(['sample']))
  assert.deepEqual(JSON.parse(JSON.stringify({...state,real})),source)
  assert.equal(await get(db,'data'),undefined)
  assert.deepEqual(await get(db,'vault'),{marker:1})
  assert.equal(await get(db,'puls-cirqa'),'draft')
  db.close()
  const next=await openRecords(name),again=repository(next)
  assert.equal((await again.read())?.real.acts.length,1)
  assert.equal(again.revision(),1)
  next.close()
  indexedDB.deleteDatabase(name)
})
test('v25 bewaart online basis, nieuwe lokale dagen, lokale verwijderingen en wijzigingen in demomodus',async()=>{
  const name=crypto.randomUUID(),state=snapshot(),base=snapshot()
  base.real.days.push({date:'2026-12-29',rest:55})
  state.demo=true
  state.real.days[0].rest=54
  state.real.days.unshift({date:'2026-12-27',rest:60})
  state.cloud={checked:date,status:{revision:7,generation:'g',updated:date,days:2,acts:1},
    base:{pref:base.pref,real:base.real,favoriteKeys:base.favoriteKeys,last:base.last}}
  ;(await legacy(name,state)).close()
  const db=await openRecords(name),repo=repository(db)
  const copy=(await repo.read())!
  assert.deepEqual(JSON.parse(JSON.stringify(copy)),state)
  assert.equal((await repo.save(copy)).written,0)
  db.close()
  indexedDB.deleteDatabase(name)
})
test('bij dubbele of beschadigde gegevens blijft de volledige v25-database intact',async()=>{
  const duplicate=snapshot()
  duplicate.real.acts.push({...duplicate.real.acts[0],name:'Tweede'})
  for(const data of [duplicate,{real:{days:[]}}]){
    const name=crypto.randomUUID()
    ;(await legacy(name,data)).close()
    await assert.rejects(openRecords(name))
    const db=await legacy(name)
    assert.equal(db.version,1)
    assert.deepEqual(Array.from(db.objectStoreNames),['local'])
    assert.deepEqual(await get(db,'data'),data)
    assert.deepEqual(await get(db,'vault'),{marker:1})
    db.close()
    indexedDB.deleteDatabase(name)
  }
})
test('een lege v25-opslag behoudt de overige lokale sleutels zonder een demo aan te maken',async()=>{
  const name=crypto.randomUUID()
  ;(await legacy(name)).close()
  const db=await openRecords(name)
  assert.equal(await repository(db).read(),undefined)
  assert.equal(await get(db,'puls-cirqa'),'draft')
  db.close()
  indexedDB.deleteDatabase(name)
})
test('de v26-back-up gebruikt het Puls-formaat en houdt de persoonlijke instellingen buiten het bestand',async()=>{
  const data=snapshot()
  const file=await exportData(data.real)
  const json=await file.text()
  assert.equal(JSON.parse(json).cadans,1)
  assert.doesNotMatch(json,/Example|favoriteKeys|vault|pulsLab|ledger/)
  assert.deepEqual(await parseFile(new File([file],'Puls.json')),data.real)
})
