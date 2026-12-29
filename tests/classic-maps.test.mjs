import test from 'node:test'
import assert from 'node:assert/strict'
import {roads} from '../app/roads.js'
import {localRecord,remembered,resultLabel} from '../app/climb-names.js'
import {examples} from '../app/matching.js'
import {localName,matchTrail,lookup,nearby} from '../app/matching.js'
import {tileKeys,tileXY,toPoint,urlFor,decodeTile,makeTiles} from '../app/openmap.js'
import {validate,backup,records} from '../app/lab-backup.js'
const shift=(c,dy)=>({...c,profile:c.profile.map(p=>({...p,y:p.y+dy/111195}))})
const turn=c=>({...c,profile:c.profile.toReversed()})
const area=(roads=[],peaks=[],places=[])=>({roads,peaks,places,missing:0})
const road=(name,c)=>({name,path:c.profile})
const line=(x=5.1,y=50.8)=>({gain:30,distance:500,profile:Array.from({length:21},(_,i)=>({x:x+i*25/(111195*Math.cos(y*Math.PI/180)),y}))})
const sample=line()
const practice=examples()
test('v25 detecteert vijf afzonderlijke proefklimmen op de openbare referentiewegen',()=>{
  assert.deepEqual(practice.map(c=>localName(c).name),['Paterberg','Koppenberg','Taaienberg','Oude Kwaremont','Muur van Geraardsbergen'])
  practice.forEach((c,i)=>{
    assert.equal(localName(shift(c,6)).name,roads[i].name)
    assert.equal(lookup(c,area([road(roads[i].road.split(' · ')[0],turn(c))])).verified,true)
  })
})
test('tegenrichting, parallel traject en daling krijgen geen lokale klimnaam',()=>{
  for(const c of practice){
    assert.equal(localName(turn(c)),undefined)
    assert.equal(localName(shift(c,55)),undefined)
    assert.equal(localName({...c,gain:-3}),undefined)
  }
  assert.equal(localName({profile:[]}),undefined)
})
test('een onvolledig en licht afwijkend Paterbergspoor wordt herkend',()=>{
  // Independently sampled GPS-like trace, not produced by examples().
  const path=[[3.54432,50.78272],[3.54472,50.78274],[3.54505,50.7826],[3.54535,50.78264],[3.54575,50.7825],[3.54607,50.78255],[3.54637,50.7824],[3.54677,50.7823],[3.54715,50.78223],[3.54752,50.78216],[3.54786,50.78221],[3.54824,50.78214],[3.54854,50.78208]]
  const c={profile:path.map(([x,y])=>({x,y})),gain:36,distance:305}
  assert.equal(localName(c).name,'Paterberg')
  assert.equal(matchTrail(c,roads[1].path),undefined)
})
test('de rijrichting van de kaartgeometrie is vrij, een kruising telt niet',()=>{
  const mid=sample.profile[10],cross={name:'Zijweg',path:[{...mid,y:mid.y-.003},{...mid,y:mid.y+.003}]}
  assert.equal(lookup(sample,area([cross])),undefined)
  assert.deepEqual(lookup(sample,area([cross,road('Dorpsstraat',turn(sample))])),{name:'Dorpsstraat',source:'road',road:'Dorpsstraat'})
})
test('even aannemelijke parallelwegen krijgen geen naam, twee opeenvolgende straten wel',()=>{
  const a=road('A',shift(sample,3)),b=road('B',shift(sample,-3))
  assert.equal(lookup(sample,area([a,b])),undefined)
  const pair=lookup(sample,area([{name:'B',path:sample.profile.slice(10)},{name:'A',path:sample.profile.slice(0,11)}]))
  assert.deepEqual(pair,{name:'A → B',source:'pair'})
})
test('een wielernaam op basis van de weg is streekgebonden',()=>{
  const c=line(5.71,50.5)
  assert.equal(lookup(c,area([road('Rue du Fond Jamin',c)])).name,'Côte de La Redoute')
  assert.equal(lookup(sample,area([road('Rue du Fond Jamin',sample)])).source,'road')
  assert.equal(lookup(c,area([road('andere straat',c)])).source,'road')
})
test('onderscheid tussen pas, nabijgelegen top, plaats en onbekend',()=>{
  const top={...sample.profile.at(-1),name:'Top X',kind:'peak'}
  const near=lookup(sample,area([],[top]))
  assert.equal(resultLabel(near,1,false),'Bij Top X')
  assert.equal(lookup(sample,area([],[{...top,kind:'saddle'}])).source,'landmark')
  assert.equal(lookup(sample,area([],[top,{...top,name:'Andere top'}])),undefined)
  assert.equal(resultLabel(lookup(sample,area([],[],[top])),1,false),'Helling bij Top X')
  assert.equal(lookup(sample,area([],[],[{...top,y:top.y+.1}])),undefined)
  assert.equal(resultLabel(undefined,1,false),'Beklimming 2')
  assert.equal(resultLabel(undefined,1,true),'Demohelling 2')
})
test('onvolledige kaart geeft geen onterechte zekerheid en laat lokale herkenning werken',()=>{
  const a=nearby(practice[0],new Map())
  assert.ok(a.missing>0)
  assert.equal(lookup(practice[0],a).name,'Paterberg')
  assert.equal(lookup(sample,{...area([road('A',sample)]),missing:1}),undefined)
})
test('eigen namen gaan mee in een Puls-back-up en worden alleen eenduidig hergebruikt',async()=>{
  const c=practice[3],record=localRecord(c,'Mijn helling')
  assert.ok(record.path.length<=101)
  assert.deepEqual(Object.keys(record.path[0]),['x','y'])
  const act={id:'a',sport:'Fietsen',clock:'10:00',date:'2026-12-29',sec:1500,name:'Testrit',labClimbs:{0:record}}
  const blob=await backup({days:[],acts:[act]},async()=>[],async()=>{})
  const [[,a]]=await Array.fromAsync(records(blob))
  assert.equal(remembered(c,[a],'a',0).source,'own')
  assert.equal(remembered(shift(c,5),[a],'b',3).name,'Mijn helling')
  assert.equal(remembered(turn(c),[a],'b',0),undefined)
  assert.equal(remembered(c,[a,{...a,id:'c',labClimbs:{0:localRecord(c,'Andere naam')}}],'b',0),undefined)
  for(const bad of [{...record,name:' '},{...record,path:[]},{...record,name:'x'.repeat(86)},{...record,path:[{x:1,y:99},{}]}]){
    assert.throws(()=>validate('acts',{...act,labClimbs:{0:bad}}))
  }
})
test('GPS naar kaartvakken en terug, alleen geldige gehele kaartnummers in URL',()=>{
  const p=sample.profile[0],xy=tileXY(p),back=toPoint(xy.x,xy.y)
  assert.ok(Math.abs(back.x-p.x)<1e-8&&Math.abs(back.y-p.y)<1e-8)
  const keys=tileKeys([p,p,{x:NaN,y:30},{x:0,y:95}])
  assert.equal(keys.length,1)
  assert.match(urlFor(keys[0]),/^https:\/\/tiles\.openfreemap\.org\/planet\/latest\/14\/\d+\/\d+\.pbf$/)
  for(const bad of ['1/123456','1/16384','1/2?x=3','../user','3.5/2'])assert.throws(()=>urlFor(bad))
})
test('één aanvraag per kaartvak, zonder cookies, referrer, locatieparameters of body',async t=>{
  const spy=t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:204}))
  const tiles=makeTiles(),signal=new AbortController().signal
  const keys=['10/20','10/20','11/20']
  await tiles.get(keys,signal);await tiles.get(keys,signal)
  assert.equal(spy.mock.callCount(),2)
  for(const {arguments:[url,opts]} of spy.mock.calls){
    assert.ok([urlFor('10/20'),urlFor('11/20')].includes(url))
    assert.equal(opts.credentials,'omit');assert.equal(opts.referrerPolicy,'no-referrer')
    assert.equal(opts.body,undefined);assert.equal(opts.redirect,'error')
  }
  tiles.clear()
  await tiles.get(keys,signal)
  assert.equal(spy.mock.callCount(),4)
})
test('een netwerkstoring kan opnieuw geprobeerd worden, afbreken stopt nieuwe aanvragen',async()=>{
  const stop=new AbortController()
  let calls=0
  const tiles=makeTiles(async()=>{if(!calls++)throw Error();return area()})
  assert.equal((await tiles.get(['1/2'],stop.signal)).missing,1)
  assert.equal((await tiles.get(['1/2'],stop.signal)).missing,0)
  stop.abort()
  await assert.rejects(tiles.get(['4/5'],stop.signal),{name:'AbortError'})
  assert.equal(calls,2)
})
test('vectorlagen uit een eigen kleine protobuf-tegel, inclusief gebroken invoer',()=>{
  const txt=s=>[...new TextEncoder().encode(s)]
  const field=(n,v)=>[8*n+2,v.length,...v]
  const layer=(name,label,kind,path)=>field(3,[
    ...field(1,txt(name)),...field(2,[...field(2,[0,0,1,1]),24,path.length===3?1:2,...field(4,path)]),
    ...field(3,txt('name')),...field(3,txt('class')),...field(4,field(1,txt(label))),...field(4,field(1,txt(kind)))])
  const body=new Uint8Array([...layer('transportation_name','Weg','minor',[9,8,2,10,4,1]),
    ...layer('mountain_peak','Top','peak',[9,12,16]),...layer('place','Dorp','village',[9,12,16])])
  const a=decodeTile(body,'2/4')
  assert.equal(a.roads[0].name,'Weg')
  assert.equal(a.roads[0].path.length,2)
  assert.equal(a.peaks[0].name,'Top')
  assert.equal(a.places[0].name,'Dorp')
  for(const bad of [[],[26,2,10],[128],[0,0]])assert.throws(()=>decodeTile(new Uint8Array(bad),'2/4'))
})
