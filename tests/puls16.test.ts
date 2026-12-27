import test from 'node:test'
import assert from 'node:assert/strict'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {demo,empty,type Sample} from '../app/core'
import {AppContext,type Context} from '../app/context'
import {SyncStatus} from '../app/sync-status'
import {Track} from '../app/track'
import {route,streetGeometry,nearestFix,metres} from '../app/route-data'
import {exposed} from '../app/sharing'

const line:Sample[]=[0,1,2,3].map(i=>({x:0.1+i/1000,y:51.0,sec:i*15,hr:121,gap:i===2}))
test('OpenStreetMap keeps same-colour runs separate across a gap',()=>{
  const geometry=streetGeometry(route(line)!)
  assert.equal(geometry.paths[2].length,2)
  assert.deepEqual(geometry.paths[2],[geometry.locations.slice(0,2),geometry.locations.slice(2)])
  const html=renderToStaticMarkup(createElement(Track,{points:line}))
  assert.match(html,/OpenStreetMap contributors/)
  assert.match(html,/Hele route tonen/)
  assert.doesNotMatch(html,/maps\.google|Google Maps|key=|browsersleutel/i)
  assert.equal(renderToStaticMarkup(createElement(Track,{points:[{sec:0,hr:123}]})),'')
})
test('A selected point crosses the date line without a world-spanning line or health parameters',()=>{
  const model=route([{sec:0,x:179.99,y:-22,hr:140},{sec:10,x:-179.99,y:-22,hr:142}])!
  const {locations}=streetGeometry(model)
  assert.ok(Math.abs(locations[1][1]-locations[0][1])<.03)
  const i=nearestFix(locations,-22,180.012)
  assert.equal(i,1)
})
test('A viewer only receives coordinates with explicit route permission',()=>{
  const a={...demo('2026-12-19').acts[0],points:line}
  assert.equal(exposed(a,1|2|8|16).points,undefined)
  const shared=exposed(a,4).points!
  assert.ok(shared.every(p=>p.hr==null&&p.sec==null))
  const model=route(shared.map((p,sec)=>({...p,sec})))!
  assert.ok(model.runs.every(r=>r.z===5))
})
test('Sync shows no device charge, even if a historical record has one',()=>{
  const legacy={percent:17,at:1,source:'Garmin'}
  const ctx={demo:false,connected:true,real:{...empty,days:[{date:'2026-12-19',cirqa:legacy}]}} as unknown as Context
  const html=renderToStaticMarkup(createElement(AppContext.Provider,{value:ctx},createElement(SyncStatus)))
  assert.match(html,/Garmin Connect/)
  assert.doesNotMatch(html,/17%|batterij|opladen|accu|battery/i)
})
test('Demo distances match the geographic dimensions of their sample tracks',()=>{
  const activities=demo('2026-12-19').acts.filter(a=>a.points?.[0]?.x!=null)
  assert.equal(activities.length,3)
  for(const a of activities) {
    const {fixes}=route(a.points!)!
    const distance=fixes.slice(1).reduce((total,p,i)=>total+metres(fixes[i],p),0)
    assert.ok(Math.abs(distance-a.km!*1000)<50)
  }
})
