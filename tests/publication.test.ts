import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readdirSync, readFileSync } from 'node:fs'
import { freshState } from '../app/store'
import { exportData } from './support/saved'
import { demo, type Activity } from '../app/core'
import { documents } from '../app/cloud-model'
import { exposed } from '../app/sharing'
import { parseFile } from '../app/import'
import { parseGarmin } from '../app/garmin'
import { sync } from '../app/sync'

const date = '2024-02-29'
test('Every migration in order creates only empty application tables', () => {
  const db = new DatabaseSync(':memory:')
  try {
    for (const file of readdirSync('drizzle').filter(f => f.endsWith('.sql')).sort()) {
      const sql = readFileSync('drizzle/' + file, 'utf8')
      assert.doesNotMatch(sql, /\b(insert|replace|update|delete|attach)\b/i)
      db.exec(sql)
    }
    const names = db.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").all().map(row => row.name)
    assert.deepEqual(names, ['puls_account','puls_activities','puls_days','puls_preferences','puls_tracks'])
    for (const name of names) assert.equal(db.prepare('SELECT count(*) AS n FROM ' + name).get()?.n, 0, String(name))
  } finally { db.close() }
})

test('First run and reset have independent, empty state even after generating demo data', () => {
  const old = freshState()
  old.real.days.push({date, steps:800})
  old.pref.name = 'Edited'
  old.favoriteKeys.pop()
  const fresh = freshState()
  assert.ok(demo(date).days.length > 0)
  assert.deepEqual(fresh.real, {days:[], acts:[]})
  assert.equal(fresh.pref.name, 'Athlete')
  assert.equal(fresh.favoriteKeys.length, 4)
  assert.equal(fresh.demo, false)
  assert.equal(fresh.last, '')
  assert.equal(fresh.cloud, undefined)
  assert.deepEqual([...documents(fresh).keys()], ['p:profile'])
})

test('A portable backup only contains days and activities and reimports without the session', async () => {
  const data = {days:[{date, steps:85}], acts:[], session:'marker', vault:'marker', pref:{name:'marker'}}
  const json = await (await exportData(data)).text()
  assert.doesNotMatch(json,/marker/)
  const restored = await parseFile(new File([json], 'backup.json'))
  assert.deepEqual(restored, {days:data.days, acts:[]})
})
test('Import rejects impossible dates and strips extraneous identity fields', async () => {
  const file = (date:string) => new File([JSON.stringify({cadans:1, data:{
    days:[{date, steps:12, account:'marker', key:'marker'}], acts:[]
  }})], 'backup.json')
  await assert.rejects(parseFile(file('2023-02-29')))
  assert.deepEqual(await parseFile(file(date)),{days:[{date,steps:12}],acts:[]})
})
test('Wearable summaries work without a device model and do not leak the serial number', () => {
  for (const model of ['CIRQA','Watch',undefined]) {
    const data = parseGarmin([{calendarDate:date,restingHeartRate:57,deviceName:model,serialNumber:'marker',displayName:'marker'}])
    assert.equal(data.days[0]?.rest,57)
    assert.equal(data.days[0]?.sleep,undefined)
    assert.doesNotMatch(JSON.stringify(data),/marker|CIRQA|Watch/)
  }
})
test('All 32 sharing masks expose exactly the selected fields, including within GPS samples', () => {
  const a:Activity = {id:'private', name:'private', note:'private', sport:'Hardlopen', garminId:'123', date,
    clock:'08:15', sec:90, km:1, hr:111, maxHr:125, power:150, climb:10,
    points:[{sec:40,x:1,y:2,hr:116,power:120,rpm:85},{sec:44,x:1,y:95,hr:120}]}
  for (let mask=0; mask<32; mask++) {
    const expected = {sport:a.sport,
      ...(mask&1 ? {sec:90,km:1}:{}), ...(mask&2 ? {date,clock:a.clock}:{}),
      ...(mask&4 ? {points:[{x:1,y:2,...(mask&1?{sec:40}:{}),...(mask&8?{hr:116}:{})}]}:{}),
      ...(mask&8 ? {hr:111,maxHr:125}:{}), ...(mask&16 ? {power:150,climb:10}:{})}
    assert.deepEqual(exposed(a,mask),expected,'mask '+mask)
  }
})
const origin = 'https://local.example.test'
const req = (fields:object={}, mime='application/json') => new Request(origin+'/api/garmin',{
  method:'POST', headers:{origin,'content-type':mime,'x-cadans':'sync','oai-authenticated-user-id':'fixture'},
  body:JSON.stringify({date,days:7,key:'synthetic-marker',...fields})
})
test('Invalid activity IDs, ambiguous media types and oversized UTF-8 bodies stop before exchange',async t=>{
  const net = t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:500}))
  assert.equal((await sync(req({file:'invalid'}))).status,400)
  assert.equal((await sync(req({},'application/jsonx'))).status,403)
  assert.equal((await sync(req({extra:'é'.repeat(4300)}))).status,413)
  assert.equal(net.mock.callCount(),0)
})
for (const status of [401,429,503]) {
  test('Garmin HTTP '+status+' never echoes private values in responses or logs',async t=>{
    const warnings:string[]=[]
    t.mock.method(console,'warn',(...args:unknown[])=>{warnings.push(JSON.stringify(args))})
    t.mock.method(globalThis,'fetch',async()=>new Response('upstream-marker',{status}))
    const response=await sync(req())
    assert.equal(response.status,status===401?403:status===429?429:502)
    assert.match(response.headers.get('cache-control')!,/no-store/)
    assert.deepEqual(warnings,[JSON.stringify(['Puls GC-AUTH-'+status])])
    assert.doesNotMatch(await response.text(),/synthetic-marker|upstream-marker/)
  })
}
