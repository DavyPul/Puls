import 'fake-indexeddb/auto'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {openRecords,repository,hydrate,mutations,requiredTracks,TabConflict} from '../app/local-records'
import {combine,range,initial,shift,deferred,type Data,type Activity,type Day} from '../app/core'
import type {Saved} from '../app/store'
import {parseBackup} from '../app/import'
import {exportData} from '../app/pages'
import {hasTrack} from '../app/delta'
import {seasonFor} from '../app/season'
import {band,signalsFor,loadContext,rollingHRV,weekLoad} from '../app/reference'
import {recovery,classicRecovery} from '../app/guidance'
import {ask} from '../app/ask-puls'
import {buildup} from '../app/condition'
const date='2026-12-29'
const day:Day={date,sleep:480,hrv:60,rest:50,breath:13,temp:0}
const history=(n=28):Data=>({days:range(shift(date,-1),n).map(date=>({...day,date})),acts:[]})
const ride=(n=0):Activity=>({name:'Test',date:shift(date,n),sport:'Fietsen',id:'a'+n,clock:'11:00',sec:3600,load:100,
  points:[{sec:0,x:3.1,y:50.1},{sec:42,x:3.12,y:50.12}]})
const saved=():Saved=>({demo:false,pref:initial,favoriteKeys:[],last:'',real:{days:[day],acts:[ride()]}})
const update=(s:Saved,changes:Partial<Day>):Saved=>({...s,real:{...s.real,days:[{...s.real.days[0],...changes}]}})
const two=async()=>{
  const name='test-'+crypto.randomUUID()
  const db=await openRecords(name),other=await openRecords(name)
  const a=repository(db),b=repository(other)
  await a.save(saved())
  return {a,b,done:()=>{db.close();other.close();indexedDB.deleteDatabase(name)}}
}
test('maandgrenzen in België, originele piste en handmatige seizoenskeuze',()=>{
  assert.deepEqual(range('2026-12-12',12).map((_,i)=>seasonFor('2026-'+String(i+1).padStart(2,'0')+'-01')),[3,3,0,0,0,1,1,1,2,2,2,3])
  assert.equal(seasonFor('2028-02-29'),3)
  assert.equal(seasonFor(date,'Origineel'),-1)
  assert.equal(seasonFor(date,'Zomer'),1)
  assert.equal(seasonFor(date,'Onbekend'),3)
  const assets=['day','evening'].flatMap(theme=>[0,1,2,3].map(i=>readFileSync('public/'+theme+'-'+i+'.webp')))
  assert.ok(assets.every(a=>a.toString('ascii',8,12)==='WEBP'&&a.length>40000))
  assert.equal(new Set(assets.map(a=>a.toString('base64'))).size,8)
})
test('twee echte verbindingen voegen verschillende velden samen, één weging schrijft één document',async t=>{
  const {a,b,done}=await two();t.after(done)
  const s=(await a.read())!,other=(await b.read())!
  assert.equal((await a.save(update(s,{weightKg:82}))).written,1)
  assert.equal(await b.changed(),true)
  assert.equal((await b.save(update(other,{labCheck:4}))).review,true)
  assert.ok(await b.changed())
  assert.deepEqual((await b.read())!.real.days,[{...day,weightKg:82,labCheck:4}])
  assert.equal(await b.changed(),false)
})
test('één conflict verwerpt de hele transactie en een oud venster kan een reset niet terugdraaien',async t=>{
  const {a,b,done}=await two();t.after(done)
  const s=(await a.read())!,other=(await b.read())!
  await a.save(update(s,{weightKg:82}))
  await assert.rejects(b.save({...update(other,{weightKg:90}),last:'incorrect'}),TabConflict)
  assert.equal((await a.read())?.last,'')
  await a.save({...s,epoch:'new',real:{days:[],acts:[]}})
  await assert.rejects(b.save(update(other,{labCheck:4})),TabConflict)
  assert.deepEqual((await b.read())?.real,{days:[],acts:[]})
})
test('uitgestelde GPS-punten blijven intact na bewerken, laden en verwijderen',async t=>{
  const {a,done}=await two();t.after(done)
  const s=(await a.read())!,r=s.real.acts[0]
  assert.equal(r.points,undefined);assert.equal(r[deferred],true);assert.ok(hasTrack(r))
  const edit={...s,real:{days:s.real.days,acts:[{...r,note:'aantekening'}]}}
  assert.deepEqual(mutations(s,edit).map(e=>e.bucket),['activities'])
  await a.save(edit)
  const hydrated=hydrate(edit.real,await a.paths([r.id]))
  assert.deepEqual(hydrated.acts[0].points,ride().points)
  assert.equal((await a.save({...edit,real:hydrated})).written,0)
  assert.equal((await a.save({...edit,real:{...hydrated,acts:[]}})).written,2)
  await assert.rejects(a.paths([r.id]),TabConflict)
})
test('route voor een detailvenster omvat hoogstens dertig eerdere ritten',()=>{
  const rows=Array.from({length:43},(_,i)=>({...ride(1-i),points:undefined,[deferred]:true as const}))
  assert.deepEqual(requiredTracks(rows,'activity','a0'),rows.slice(1,32).map(r=>r.id))
  assert.deepEqual(requiredTracks(rows,'records'),[])
  assert.deepEqual(requiredTracks(rows,'settings'),[])
  assert.equal(requiredTracks(rows,'cloud').length,43)
})
test('herimport op dezelfde activiteit vervangt een ingepakt spoor, Garmin-samenvatting laat het staan',async t=>{
  const {a,done}=await two();t.after(done)
  const points=[{sec:0,x:4,y:50},{sec:300,x:4.1,y:50}]
  const blob=await exportData({days:[],acts:[{...ride(),points}]})
  const parsed=await parseBackup(blob),s=(await a.read())!
  const real=combine(combine(s.real,parsed),{days:[],acts:[{...ride(),points:undefined}]})
  assert.equal(real.acts.length,1);assert.ok(real.acts[0][deferred] instanceof Blob)
  assert.deepEqual((await parseBackup(await exportData(real),false)).acts[0].points,points)
  await a.save({...s,real})
  const row=(await a.read())!.real.acts[0]
  assert.equal(row[deferred],true);assert.deepEqual((await a.paths([row.id])).get(row.id),points)
})
test('online basis herstelt gewijzigde, verwijderde en toegevoegde records na herladen',async t=>{
  const {a,done}=await two();t.after(done)
  const {real,pref,favoriteKeys,last}=saved()
  const base={real,pref,favoriteKeys,last}
  const cloud={base,checked:'2026',status:{generation:crypto.randomUUID(),revision:1,updated:'2026',days:1,acts:1}}
  const change={...saved(),cloud,real:{days:[{...day,labCheck:4}],acts:[ride(-1)]}}
  await a.save(change)
  const got=(await a.read())!
  assert.deepEqual(got.cloud?.base,base)
  assert.deepEqual(got.real,change.real)
  const next={...got,cloud:{...cloud,base:{...base,real:change.real}}}
  await a.save(next)
  assert.deepEqual((await a.read())!.cloud?.base.real,change.real)
})
test('duplicaten en demo-exports blijven buiten de eigen gegevens',async()=>{
  await assert.rejects(parseBackup(await exportData(saved().real,true)),/demo/)
  await assert.rejects(parseBackup(await exportData({days:[day,day],acts:[]})),/Dubbele/)
})
test('een back-up boven de oude 25 MB bevat ook het laatste GPS-punt',async()=>{
  const points=Array.from({length:2900},(_,i)=>({sec:i*2,alt:123.75,hr:121,x:4.123456,y:50.123456,rpm:73,speed:30.1,power:213}))
  const acts=Array.from({length:106},(_,i)=>({...ride(-i),points}))
  const file=await exportData({days:[day],acts})
  assert.ok(file.size>25*1024*1024)
  const data=await parseBackup(file)
  assert.equal(data.acts.length,106)
  assert.ok(data.acts.every(a=>!a.points&&a[deferred] instanceof Blob))
  assert.deepEqual(JSON.parse(await (data.acts.at(-1)![deferred] as Blob).text()).at(-1),points.at(-1))
})
test('14 eerdere nachten per signaal, temperatuur nul blijft geldig, handmatig gemeten temperatuur blijft apart',()=>{
  assert.equal(recovery(history(13),day,initial).score,undefined)
  assert.equal(recovery(history(14),day,initial).score,75)
  assert.equal(signalsFor(history(),day).length,5)
  assert.equal(signalsFor(history(),{...day,tempManual:true}).length,4)
  assert.equal(recovery(history(),{date,temp:0,rest:50,breath:13},initial).score,undefined)
  assert.equal(recovery(history(),{date,hrv:60,rest:50,temp:0},initial).score,75)
})
test('geen bonus voor uitzonderlijk hoge HRV, geen wijzigingen door toekomstige dagen of één uitschieter',()=>{
  const data=history()
  data.days[0].hrv=700
  data.days.push({...day,hrv:1},{...day,date:shift(date,1),hrv:1})
  assert.equal(recovery(data,{...day,hrv:220},initial).score,75)
  assert.equal(signalsFor(data,day)[1].n,28)
  assert.equal(band(data.days,'hrv').ref?.median,60)
  assert.equal(rollingHRV(data,shift(date,-1),1)[0].value,60)
  delete data.days[25].hrv
  assert.equal(rollingHRV(data,shift(date,-1),1)[0].value,undefined)
})
test('de oude score gebruikt de gewone mediaan, v26 gebruikt een logaritmische HRV-referentie',()=>{
  const d=history(14)
  d.days.forEach((v,i)=>{v.hrv=i<7?40:90})
  const measured={...day,hrv:45}
  assert.equal(classicRecovery(d,measured,initial).parts.find(x=>x.key==='hrv')?.score,69)
  assert.equal(signalsFor(d,measured).find(x=>x.key==='hrv')?.median,60)
})
test('check-in, korte slaap t.o.v. doel en zware rit geven eigen context bij dezelfde meetwaarden',()=>{
  const data=history(),score=recovery(data,day,initial).score
  assert.equal(recovery(data,{...day,labCheck:1},initial).mode,'rest')
  assert.equal(recovery(data,{...day,labCheck:1},initial).score,score)
  assert.equal(recovery(data,{...day,sleepNeed:545},initial).mode,'easy')
  data.acts=[{...ride(-1),sec:25200}]
  assert.equal(recovery(data,day,initial).mode,'easy')
  assert.equal(recovery(data,day,initial).score,score)
})
test('Garmin-punten en sessie-RPE worden apart berekend, lege en onvolledige weken krijgen geen verzonnen punten',()=>{
  const d=history()
  assert.equal(loadContext(d,date).week.total,undefined)
  d.acts=[{...ride(-1),load:200,rpe:5},ride(-8),ride(-15),ride(-22),ride(-29),ride()]
  assert.equal(loadContext(d,date).change,100)
  assert.equal(loadContext(d,date).week.rpe,300)
  d.acts.push({...ride(-2),load:undefined,rpe:0})
  assert.equal(loadContext(d,date).change,undefined)
  assert.equal(weekLoad(d,shift(date,-1)).efforts,2)
  assert.equal(weekLoad(d,shift(date,-1)).total,200)
})
test('één ontbrekende Garmin-score verandert de eenheid van 139 gemeten inspanningen niet',()=>{
  const acts=Array.from({length:140},(_,i)=>({...ride(-i),load:i?100:undefined}))
  const model=buildup({days:[],acts},date,28)
  assert.equal(model.mode,'load');assert.equal(model.now.missed,1);assert.equal(model.change,undefined)
  assert.equal(buildup({days:[],acts},date,28,'Alle sporten','time').mode,'time')
})
test('een vraag naar gewicht toont de laatste gekende weging en geen slaapduur',()=>{
  assert.match(ask({days:[{...day,weightKg:84},{date:shift(date,1),weightKg:76}],acts:[]},date,initial,'Hoeveel weeg ik?',28).text,/84.*kg/)
  assert.match(ask(history(),date,initial,'Hoeveel weeg ik?',28).text,/Geen weging/)
})
