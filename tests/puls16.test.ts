import test from 'node:test'
import assert from 'node:assert/strict'
import {demo,type Sample} from '../app/core'
import {route,metres} from '../app/route-data'
import {exposed} from '../app/sharing'

const line:Sample[]=[0,1,2,3].map(i=>({x:0.1+i/1000,y:51.0,sec:i*15,hr:121,gap:i===2}))
test('A viewer only receives coordinates with explicit route permission',()=>{
  const a={...demo('2026-12-19').acts[0],points:line}
  assert.equal(exposed(a,1|2|8|16).points,undefined)
  const shared=exposed(a,4).points!
  assert.ok(shared.every(p=>p.hr==null&&p.sec==null))
  const model=route(shared.map((p,sec)=>({...p,sec})))!
  assert.ok(model.runs.every(r=>r.z===5))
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
