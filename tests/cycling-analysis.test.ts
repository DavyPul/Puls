import test from 'node:test'
import assert from 'node:assert/strict'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {type Activity,type Sample,demo,initial} from '../app/core'
import {detectClimbs,sameClimb,compareClimb,priorRides,best20,steadyDrift,rideReport} from '../app/cycling-analysis'
import {ClimbPanel,CyclingReport} from '../app/cycling-detail'
import {AppContext,type Context} from '../app/context'

const day='2026-12-28'
const ride=(points:Sample[],id='test',date=day):Activity=>({name:'Test bike',id,date,clock:'08:00',sport:'Fietsen',sec:points.at(-1)?.sec??3600,points,km:4,hr:140,power:200})
const near=(actual:number|undefined,expected:number,precision=1)=>assert.ok(actual!=null&&Math.abs(actual-expected)<=precision,`Expected ${expected}, got ${actual}`)
function track(height:(d:number,i:number)=>number,meters=4000,step=25,mult=1,lon=4):Sample[]{
  return Array.from({length:Math.floor(meters/step)+1},(_,i)=>({x:lon,y:50+i*step/111195,sec:Math.round(i*step/5*mult),alt:height(i*step,i),speed:18/mult,hr:140,power:200,rpm:80}))
}
const hill=(d:number)=>100+Math.max(0,Math.min(60,(d-500)*.06))
const multi=(d:number)=>d<1500?hill(d):d<2500?160-(d-1500)*.06:d<3500?100+(d-2500)*.05:150
const samples=(seconds=2400,power=200,hr=140)=>Array.from({length:seconds/10+1},(_,i):Sample=>({sec:i*10,power,hr,speed:30,rpm:85}))

test('detects two distinct uphill segments and calculates time, grade, power, heart rate and cadence',()=>{
  const r=detectClimbs(track(multi))
  assert.equal(r.status,'available')
  assert.equal(r.climbs.length,2)
  const [a,b]=r.climbs
  near(a.distance,1000,30);near(a.gain,60,2);near(a.grade,6,.2);near(a.maxGrade,6,.2)
  near(a.seconds,200,6);near(a.speed,18,.1);near(a.hr,140);near(a.power,200);near(a.rpm,80)
  near(b.distance,1000,30);near(b.gain,50,2)
  assert.ok(a.end<b.start)
  assert.equal(a.profile[0].distance,0)
})
test('flat roads, GPS drift, a brief spike and downhill do not invent climbs',()=>{
  assert.equal(detectClimbs(track((_,i)=>100+Math.sin(i)*2+(i===40?100:0))).climbs.length,0)
  assert.equal(detectClimbs(track(d=>200-d*.03)).climbs.length,0)
  const stationary=track((_,i)=>100+i*2).map(p=>({...p,x:4,y:50,speed:0}))
  assert.equal(detectClimbs(stationary).climbs.length,0)
})
test('short flatter portions do not split one sustained climb',()=>{
  const r=detectClimbs(track(d=>100+Math.max(0,Math.min(30,(d-500)*.06))+Math.max(0,Math.min(30,(d-1075)*.06))))
  assert.equal(r.climbs.length,1);near(r.climbs[0].gain,60,2);near(r.climbs[0].distance,1075,40)
})
test('missing GPS, missing altitude, and isolated short runs are distinguished from flat terrain',()=>{
  assert.equal(detectClimbs(samples()).status,'missing')
  assert.equal(detectClimbs(track(hill).map(p=>({...p,alt:undefined}))).status,'missing')
  assert.equal(detectClimbs(track(hill,100)).status,'short')
  assert.equal(detectClimbs(track(()=>100)).status,'available')
  const broken=track(hill).map((p,i)=>({...p,gap:i%5===0}))
  assert.equal(detectClimbs(broken).status,'short')
  assert.equal(detectClimbs(broken).climbs.length,0)
})
test('does not bridge a lost GPS fix, a teleport or an altitude discontinuity into a false ascent',()=>{
  const broken=track(hill).map((p,i)=>i===40?{...p,x:15,gap:true}:p)
  assert.ok(detectClimbs(broken).climbs.every(c=>c.distance<900))
  const jump=track((d)=>d<2000?100:300)
  assert.equal(detectClimbs(jump).climbs.length,0)
})
test('documented stops count in the elapsed climb time but not in power or heart-rate averages',()=>{
  const pts=track(hill).map((p,i)=>i===40?{...p,pauseUntil:p.sec+120,speed:0}:i>40?{...p,sec:p.sec+120}:p)
  const a=detectClimbs(pts).climbs[0]
  near(a.seconds,320,7);near(a.power,200);near(a.hr,140)
  near(a.speed,11.25,.4)
})
test('absent sensors stay absent and recorded coasting zero is valid',()=>{
  const pts=track(hill).map(p=>({...p,power:0,hr:undefined,rpm:undefined}))
  const c=detectClimbs(pts).climbs[0]
  assert.equal(c.power,0);assert.equal(c.hr,undefined);assert.equal(c.rpm,undefined)
  const partial=track(hill).map((p,i)=>({...p,hr:i%3===0?140:undefined}))
  assert.equal(detectClimbs(partial).climbs[0].hr,undefined)
})
test('same climb recognition uses geography, direction and distance, and compares past rides only',()=>{
  const a=ride(track(hill),'a'),b=ride(track(hill,4000,25,1.2),'b','2026-12-27')
  const c=ride(track(hill,4000,25,1,5),'c','2026-12-26')
  const future=ride(track(hill),'f','2026-12-29')
  const winter=ride(track(hill,4000,25,1.1),'w','2026-12-25')
  const ascent=detectClimbs(a.points!).climbs[0],reference=detectClimbs(b.points!).climbs[0]
  assert.ok(sameClimb(ascent,reference));assert.ok(!sameClimb(ascent,detectClimbs(c.points!).climbs[0]))
  const reverse={...reference,profile:reference.profile.map((p,i)=>({...p,x:reference.profile.at(-1-i)!.x,y:reference.profile.at(-1-i)!.y}))}
  assert.ok(!sameClimb(ascent,reverse))
  const history=priorRides(a,[future,c,winter,b,a])
  assert.deepEqual(history.map(x=>x.id),['b','c','w'])
  const m=compareClimb(ascent,history)
  assert.equal(m.previous?.activity.id,'b');assert.equal(m.best?.activity.id,'w');assert.equal(m.count,2)
})
test('20 minute average uses contiguous measured intervals including zeros, not isolated peaks',()=>{
  assert.equal(best20(samples(1200)),200)
  assert.equal(best20(samples(1190)),undefined)
  assert.equal(best20(samples(1200,0)),0)
  const pts=samples(2400).map((p,i)=>({...p,power:i===120?1000:200}))
  near(best20(pts),206.6666667,.01)
  assert.equal(best20(samples(1200).map((p,i)=>i===60?{...p,gap:true}:p)),undefined)
  assert.equal(best20(samples(1200).map((p,i)=>i>=40&&i<=80?{...p,power:undefined}:p)),undefined)
  assert.equal(best20(samples(1200).map((p,i)=>i===60?{...p,pauseUntil:p.sec+10}:p)),undefined)
  assert.equal(best20([{sec:0,power:200},{sec:1200,power:200}]),undefined)
})
test('steady effort drift requires 20 minutes of contiguous power and heart rate after warmup',()=>{
  const stable=samples(1800).map(p=>({...p,hr:p.sec<=1200?140:154}))
  const d=steadyDrift(stable)!
  assert.equal(d.start,600);near(d.percent,9.92,.1)
  assert.equal(steadyDrift(samples(1500)),undefined)
  assert.equal(steadyDrift(stable.map(p=>({...p,hr:undefined}))),undefined)
  assert.equal(steadyDrift(stable.map((p,i)=>({...p,power:i%2?40:400}))),undefined)
  assert.equal(steadyDrift(stable.map(p=>({...p,power:p.sec<=1200?200:300}))),undefined)
})
test('ride report distinguishes later weaker output from causal assumptions and compares finite prior data',()=>{
  const a=ride(samples(2400).map(p=>({...p,power:p.sec<1600?220:180})))
  const b=ride(samples(2400,190),'previous','2026-12-27')
  const r=rideReport(a,[b])
  near(r.pacing?.first,220);near(r.pacing?.last,180)
  near(r.pacing?.percent,-18.18,.5);near(r.peak,220);near(r.previousBest,190)
  assert.equal(r.comparison,undefined);assert.equal(r.wind,undefined)
  const empty=rideReport(ride([]),[])
  assert.equal(empty.pacing,undefined);assert.equal(empty.peak,undefined);assert.equal(empty.drift,undefined)
})
test('demo has recognizable synthetic hills and no changes are saved by the analysis',()=>{
  const d=demo(day),a=d.acts.find(x=>x.id==='demo1')!
  const before=JSON.stringify(a)
  assert.ok(detectClimbs(a.points!).climbs.length>=3)
  assert.ok(best20(a.points!)!>0)
  assert.equal(JSON.stringify(a),before)
})
function render(a:Activity,previous:Activity[]=[]){
  const value={data:{days:[],acts:[a,...previous]},today:day,pref:initial,connected:false,demo:false} as unknown as Context
  return renderToStaticMarkup(createElement(AppContext.Provider,{value},createElement('div',null,createElement(CyclingReport,{a}),createElement(ClimbPanel,{a}))))
}
test('report and climb cards render real values, comparison and neutral missing-data messages',()=>{
  const a=ride(track(hill)),b=ride(track(hill,4000,25,1.2),'old','2026-12-27')
  const html=render(a,[b])
  assert.match(html,/Jouw rit in één oogopslag/)
  assert.match(html,/Beklimming 1/)
  assert.match(html,/200 W/)
  assert.match(html,/140 bpm/)
  assert.match(html,/sneller/)
  assert.match(html,/Hoogteprofiel/)
  assert.doesNotMatch(html,/NaN|Infinity|undefined/)
  const missing=render(ride([]))
  assert.match(missing,/Onvoldoende GPS- en hoogtegegevens/)
  assert.match(missing,/Onvoldoende meetgegevens/)
  assert.doesNotMatch(missing,/Beklimming 1|NaN|Infinity|undefined/)
})
