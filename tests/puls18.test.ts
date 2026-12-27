import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {AppContext,type Context} from '../app/context'
import {Battery} from '../app/energy-orb'
import {Track} from '../app/track'
import {metres,route,routeReplay} from '../app/route-data'
import {demo,type Sample} from '../app/core'
import {exposed} from '../app/sharing'

const points:Sample[]=[0,5,50,80].map((sec,i)=>({sec,y:50.8,x:5+i/1000,hr:100+10*i}))
test('Playback follows elapsed time through uneven samples and both ends of a track',()=>{
  const replay=routeReplay(route(points)!,true)
  assert.deepEqual(replay.steps,[0,5/80,50/80,1])
  const p=replay.position(.8125)
  assert.equal(p.seconds,65)
  assert.equal(p.i,2)
  assert.equal(p.fraction,.5)
  assert.equal(replay.position(-.1).point,points[0])
  assert.equal(replay.position(1.05).point,points[3])
  assert.equal(replay.position(0).km,0)
  assert.ok(p.km>replay.position(.625).km && p.km<replay.position(1).km)
  replay.steps.forEach((v,i)=>assert.equal(replay.position(v).point,points[i]))
})

test('There is no fictitious motion or distance across a GPS outage or stop',()=>{
  for(const data of [
    points.map((p,i)=>({...p,gap:i===2})),
    points.map((p,i)=>({...p,sec:[0,5,700,705][i]}))
  ]){
    const model=route(data)!
    const replay=routeReplay(model,true)
    const p=replay.position(.5)
    assert.equal(p.gap,true)
    assert.equal(p.fraction,0)
    assert.equal(p.point,undefined)
    assert.equal(p.km,replay.position(replay.steps[1]).km)
    assert.equal(replay.position(replay.steps[2]).gap,false)
    const [a,b,c,d]=model.fixes
    assert.equal(replay.position(1).km,(metres(a,b)+metres(c,d))/1000)
  }
})

test('Playback handles equal times and keeps hidden time and heart rate off a shared track',()=>{
  const same=points.map(p=>({...p,sec:1}))
  const replay=routeReplay(route(same)!,true)
  assert.equal(replay.position(.55).seconds,undefined)
  assert.equal(replay.position(1).point,same[3])
  const shared=exposed({...demo('2026-12-26').acts[0],points},4)
  const hidden=shared.points!.map((p,sec)=>({...p,sec}))
  const html=renderToStaticMarkup(createElement(Track,{points:hidden,timed:false}))
  assert.match(html,/aria-valuetext="0%"/)
  assert.doesNotMatch(html,/00:00:00|Gps-afstand|bpm|Snelheid|Hoogte/)
})

test('The OpenStreetMap button opens an internal viewer without a point or track in a URL',()=>{
  const html=renderToStaticMarkup(createElement(Track,{points}))
  assert.match(html,/Volledige route op OpenStreetMap openen/)
  assert.match(html,/aria-haspopup="dialog"/)
  assert.match(html,/aria-valuetext="00:00:00"/)
  assert.match(html,/OpenStreetMap contributors/)
  assert.doesNotMatch(html,/mlat=|mlon=|#map=|maps\.google|\.gpx\?/)
  const manifest=JSON.parse(readFileSync('public/cadans.webmanifest','utf8'))
  assert.ok(!manifest.shortcuts.some((item:{url:string})=>item.url.includes('view=start')))
  assert.ok(manifest.shortcuts.some((item:{url:string})=>item.url.includes('view=activiteiten')))
})

test('The dial uses the real measurement and an empty dial when it is missing',()=>{
  for(const [battery,tone] of [[undefined,'empty'],[22,'low'],[45,'middle'],[81,'ready'],[100,'ready']] as const){
    const value={day:{date:'2026-12-26',battery}} as Context
    const html=renderToStaticMarkup(createElement(AppContext.Provider,{value},createElement(Battery)))
    assert.ok(html.includes('data-tone="'+tone+'"'))
    assert.doesNotMatch(html,/NaN|undefined|Infinity/)
    if(battery==null){
      assert.match(html,/Nog geen meting/)
      assert.doesNotMatch(html,/dialNeedle/)
    } else {
      assert.ok(html.includes('Body Battery '+battery+' van 100'))
      assert.ok(html.includes('stroke-dashoffset="'+(100-battery)+'"'))
    }
  }
})
