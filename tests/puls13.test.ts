import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { AppContext, type Context, type HealthTab, type Page } from '../app/context'
import { initial, demo, empty, combine, range, shift, type Data, type Day, type Activity } from '../app/core'
import { Home } from '../app/dashboard'
import { Secondary, PanelView } from '../app/pages'
import { TrendsSummary } from '../app/condition-panel'
import { activityRead, dayRead } from '../app/garmin'
import { calendarData } from '../app/activity-calendar'
import { recovery } from '../app/guidance'
import { sessionStats } from '../app/health'
import {
  activityCaption, bandPosition, batteryView, coachText, liftGroups, pace, peakPower, sessionWeek,
  shortTime, signalHistory, withMeasurements, workoutFacts,
} from '../app/overview'

const date='2026-12-24'
const run:Activity={id:'run',name:'Avondloop',sport:'Hardlopen',date,clock:'18:00',km:8.4,sec:2520}
const demoData=demo(date)
const noop=()=>{}
function view(element:ReactElement,data:Data=demoData,page:Page='Vandaag',section:HealthTab='Coach') {
  const ctx={
    date, today:date, data, real:empty, demo:true, pref:initial, day:data.days.find(d=>d.date===date)??{date},
    section,page,legs:[],favoriteKeys:['sleep','hrv','rest','steps'], cloud:{enabled:false}, installation:{installed:false},
    open:noop,go:noop,choose:noop,close:noop
  } as unknown as Context
  return renderToStaticMarkup(createElement(AppContext.Provider,{value:ctx},element))
}

test('Body Battery geeft de recentste echte dagwaarde voorrang en vermeldt het verschil',()=>{
  const d={date,energy:[39,null,78,null],wakeBattery:85}
  assert.deepEqual(batteryView(d),{title:'Body Battery',value:78,max:100,caption:'-7 sinds opstaan'})
  assert.equal(batteryView({...d,battery:89}).caption,'+4 sinds opstaan')
  assert.equal(batteryView({...d,battery:85}).caption,'0 sinds opstaan')
})
test('Een losse ochtendwaarde en een eigen check-in blijven herkenbaar zonder eindmeting',()=>{
  const feeling={energy:6,legs:8,drive:7,strength:4,note:''}
  assert.deepEqual(batteryView({date,feeling}),{value:6,title:'Mijn energie',max:10,caption:'Eigen check-in'})
  assert.equal(batteryView({date,feeling,wakeBattery:46}).caption,'Bij het opstaan')
  assert.equal(batteryView({date,energy:[null]}).value,undefined)
})
test('Zeven dagen herstel gebruiken per dag alleen de dan beschikbare meetgeschiedenis',()=>{
  const h=signalHistory(demoData,date,initial)
  assert.equal(h.length,7)
  const days=demoData.days.slice(-7)
  days.forEach((day,i)=>{
    const data={days:demoData.days.filter(d=>d.date<=day.date),acts:[]}
    assert.equal(h[i].recovery,recovery(data,day,initial).score)
    assert.equal(h[i].hrv,day.hrv)
  })
  const withFuture={...demoData,days:[...demoData.days,{date:shift(date,1),sleep:1200,rest:180}]}
  assert.deepEqual(signalHistory(withFuture,date,initial),h)
  assert.ok(signalHistory(empty,date,initial).every(d=>d.recovery==null))
})
test('Coach vergelijkt met eerdere nachten en maakt een ontbrekende nacht niet nul',()=>{
  const days:Day[]=range(shift(date,-1),7).map(date=>({date,sleep:420}))
  const day={date,sleep:462}
  const msg=coachText({days:[...days,day,{date:shift(date,1),sleep:800}],acts:[]},day,initial)
  assert.equal(msg,'Je sliep 42 min langer dan gemiddeld.')
  assert.doesNotMatch(coachText(empty,day,initial),/gemiddeld/)
  assert.match(coachText(empty,{date,sleep:300},initial),/korter/)
})
test('Persoonlijk bereik blijft leesbaar bij gelijke metingen en uitschieters',()=>{
  for (const [lo,hi,v] of [[50,70,42],[50,70,85],[61,61,61],[-.2,.36,.15],[0,0,-.8]]) {
    const {start,width,marker}=bandPosition(lo,hi,v)
    assert.ok([start,width,marker].every(Number.isFinite))
    assert.ok(marker>=0&&marker<=100&&start>=0&&width>=0&&start+width<=100)
    if(v<lo) assert.ok(marker<start)
    if(v>hi) assert.ok(marker>start+width)
  }
})
test('Nulafstand levert geen fictief tempo op, afronding draagt seconden over',()=>{
  assert.equal(pace(run),'5:00 /km')
  assert.deepEqual(activityCaption(run),['8,4 km','42 min','5:00 /km'])
  assert.equal(pace({...run,sec:2996,km:10}),'5:00 /km')
  assert.equal(pace({...run,km:0}),undefined)
  assert.equal(pace({...run,sec:0}),undefined)
  assert.equal(shortTime(.1),'< 1 min')
  assert.equal(shortTime(59.6),'1 u 00')
  assert.equal(shortTime(undefined),'–')
})
test('Fietsen toont snelheid en beschikbare pieken, geen uitgevonden wattages',()=>{
  const a:Activity={...run,sport:'Fietsen',km:48.6,sec:5880}
  assert.deepEqual(workoutFacts(a)[2],['Snelheid','29,8 km/u'])
  assert.equal(peakPower([]),undefined)
  assert.equal(peakPower([{sec:0,power:0},{sec:5,power:289},{sec:6}]),289)
})
test('Krachtsets worden alleen gegroepeerd bij dezelfde oefening, herhalingen en gewicht',()=>{
  const lift={name:'Squat',kg:70,reps:8}
  const lifts=[lift,{...lift,name:'squat '},{...lift,kg:65},{...lift,reps:6},{name:'Plank'}]
  assert.deepEqual(liftGroups(lifts).map(g=>g.count),[2,1,1,1])
  const a:Activity={...run,sport:'Kracht',lifts,fitSets:[lift],sets:99}
  assert.equal(workoutFacts(a)[0][1],'2')
  assert.equal(workoutFacts(a)[2][1],'5')
  assert.equal(sessionStats(a).volume.kg,2060)
})
test('Een langzame FIT-download behoudt nieuwe favorieten, notities en aangepaste sets',()=>{
  const a={...run,favorite:true,note:'Pas aangepast',lifts:[{name:'Roeien',kg:25}],rpe:6,zones:[50,0,0,0,0]}
  const file={...run,id:'fit',name:'Oud',points:[{sec:10,hr:155}],fitSets:[{name:'Squat'}],zones:[0,20,0,0,0]}
  const updated=withMeasurements(a,file)
  assert.deepEqual(updated,{...a,points:file.points,fitSets:file.fitSets})
  assert.equal(withMeasurements({...a,sec:0},file).sec,2520)
  assert.deepEqual(withMeasurements(updated,{...file,points:[],fitSets:[]}),updated)
})
test('Een verplaatste training houdt geen oude sleutel vast bij een import in dezelfde minuut',()=>{
  const a={...run,garminId:'27'}
  const data=combine({days:[],acts:[a]},{days:[],acts:[{...a,clock:'19:00'},{...run,id:'new'}]})
  assert.deepEqual(data.acts.map(a=>[a.id,a.clock]),[['run','19:00'],['new','18:00']])
})
test('De korte kalender begint maandag en loopt tot de gekozen dag, ook over de jaargrens',()=>{
  for(const until of ['2027-01-01','2026-03-29','2026-10-25','2026-12-21']){
    const model=calendarData([{...run,date:until},{...run,date:shift(until,1)}],until,'16w')
    assert.equal(model.weeks,16)
    assert.equal(model.end,until)
    assert.equal(model.offset,0)
    assert.equal(model.active,1)
    assert.ok(model.days.length>=106&&model.days.length<=112)
    assert.equal(model.days.at(-1)?.date,until)
  }
})
test('Weekcijfers tellen geen latere trainingen en maken een onvolledige duur zichtbaar',()=>{
  const w=sessionWeek([run,{...run,date:'2026-12-20'},{...run,date:'2026-12-25'},{...run,km:undefined,sec:0}],date)
  assert.equal(w.minutes,42)
  assert.equal(w.missing,1)
  assert.equal(w.distance,8.4)
  assert.equal(w.start,'2026-12-21')
  assert.equal(w.end,'2026-12-27')
  assert.equal(sessionWeek([{...run,sec:0}],date).minutes,undefined)
  assert.equal(sessionWeek([],date).minutes,0)
})
test('Een activiteit in UTC krijgt de Belgische dag en klok, ook rond middernacht',()=>{
  const sample={duration:600,activityId:66}
  for(const [stamp,day,time] of [
    ['2026-12-23 23:40:00','2026-12-24','00:40'],
    ['2026-07-12T22:30:00Z','2026-07-13','00:30'],
    ['2026-03-29T01:10:00Z','2026-03-29','03:10'],
    ['2026-10-25T01:10:00Z','2026-10-25','02:10']
  ]){
    const row=activityRead({...sample,startTimeGMT:stamp})!
    assert.deepEqual([row.date,row.clock],[day,time])
  }
  assert.equal(activityRead({...sample,startTimeGMT:'2026-02-30 11:00:00'}),undefined)
})
test('Expliciete lokale Garmin-tijd gaat voor UTC, ook bij een ontbrekende duur',()=>{
  const a=activityRead({startTimeLocal:'2026-12-23 23:40:00',startTimeGMT:'2026-12-23 23:40:00',duration:0,elapsedDuration:615})!
  assert.deepEqual([a.date,a.clock,a.sec],['2026-12-23','23:40',615])
  const ms=Date.parse('2026-12-23T23:40:00Z')
  assert.equal(activityRead({beginTimestamp:ms/1000,duration:20})?.clock,'00:40')
  assert.equal(activityRead({startTimeLocal:ms,duration:20})?.clock,'23:40')
})
test('Dagcurves mengen Unix-seconden en milliseconden zonder meetpunten te verschuiven',()=>{
  const midnight=Date.parse('2026-12-23T23:00:00Z')
  const d=dayRead({date,startTimestampGMT:midnight/1000,heartRateValues:[
    [midnight,70],[String(midnight/1000+1200),80],[midnight+1200000,90]
  ]})!
  assert.deepEqual(d.pulse?.slice(0,3),[70,null,85])
})

for(const [page,section,text] of [
  ['Vandaag','Coach','Puls Coach'],['Activiteiten','Coach','16 weken'],['Herstel','Coach','Je score uitgelegd'],
  ['Herstel','Slaap','Afgelopen 7 nachten'],['Herstel','Monitor','Eigen bereik'],['Herstel','Energie','Je energie sinds middernacht'],
  ['Trends','Coach','Trainingsopbouw'],['Doelen','Coach','Sporttijd']
] as const) {
  test(page+' · '+section+' werkt met lege en gevulde meetreeksen',()=>{
    for(const data of [empty,demoData]){
      const html=view(createElement(page==='Vandaag'?Home:Secondary),data,page,section)
      assert.ok(html.includes(text),text)
      assert.doesNotMatch(html,/NaN|Infinity|undefined|Invalid Date/)
      if(data===empty)assert.doesNotMatch(html,/Rondje door het bos|Avondloop|Krachttraining · hele lichaam/)
    }
  })
}
test('De drie sportschermen en snelkoppelingen gebruiken dezelfde, juiste training',()=>{
  for(const [sport,expected] of [['Hardlopen','Tempo'],['Fietsen','Snelheid'],['Kracht','Sets × reps']] as const){
    const a=demoData.acts.find(a=>a.sport===sport)!
    const html=view(createElement(PanelView,{view:{panel:'activity',id:a.id}}))
    assert.ok(html.includes(expected))
    assert.ok(html.includes(a.name))
    assert.doesNotMatch(html,/NaN|Infinity|undefined/)
  }
})
test('Het snelmenu heeft koppelingen naar de kernschermen en de gegevensinstellingen',()=>{
  const html=view(createElement(PanelView,{view:{panel:'overview'}}))
  for(const label of ['Overzicht','Activiteiten','Slaap','Body Battery','Mijn profiel','Koppelen','Opslag','Fitness','Bronnen'])assert.ok(html.includes(label))
})
test('De samenvatting gebruikt de laatste vier weken voor VO₂max en toont geen oude meting als nieuw',()=>{
  const html=view(createElement(TrendsSummary,{details:noop}),{days:[{date:shift(date,-28),vo2:58.3}],acts:[]})
  assert.doesNotMatch(html,/58,3/)
  assert.match(html,/Geen meting/)
})

test('Puls laat alleen bestaande activiteiten zien en start geen opnames meer',()=>{
  const home=view(createElement(Home))
  const menu=view(createElement(PanelView,{view:{panel:'overview'}}))
  const activities=view(createElement(Secondary),demoData,'Activiteiten')
  const fitness=view(createElement(Secondary),demoData,'Herstel','Fitness')
  for(const html of [home,menu,activities,fitness])
    assert.doesNotMatch(html,/Start activiteit|Start .+? op telefoon|Opname|Fitnessactiviteit toevoegen|Koppel sensor|startStrip/)
  assert.match(home,/Rondje door het bos/)
  assert.match(home,/Garmin koppelen/)
})
