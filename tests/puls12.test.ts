import test from 'node:test'
import assert from 'node:assert/strict'
import { initial, demo, combine, empty, range, shift, type Data,type Day,type Activity } from '../app/core'
import { dayRead } from '../app/garmin'
import { backupSchema } from '../app/records'
import { healthPdf } from '../app/report'
import { ask,classify } from '../app/ask-puls'
import { energyPoints } from '../app/energy-orb'
import { classicRecovery,recovery,vitals,followUp,trainingPlan,habitComparison,fitnessAge,adaptiveWeek,longevity,sessionEffort,sleepPlan,strengthEstimate } from '../app/guidance'
const date='2026-12-23'
const ride=(when:string,minutes=60):Activity=>({date:when,id:when,name:'HiddenRoute',sport:'Fietsen',km:60,sec:minutes*60,clock:'08:00'})
const base=():Data=>({acts:[],days:range(shift(date,-1),28).map(date=>({date,rest:55,hrv:43,sleep:420,wakeBattery:80,sleepEnd:400}))})

test('Herstel gebruikt geen dagwaarden uit de toekomst, telt geen lege signalen mee en maakt de berekening controleerbaar',()=>{
  const data=base()
  const day={date,hrv:21.5,rest:55,sleep:480,wakeBattery:84}
  assert.equal(recovery(data,{date},initial).score,undefined)
  assert.equal(recovery(empty,{...day},initial).score,undefined)
  data.days.push(...range(shift(date,10),10).map(date=>({date,hrv:500})))
  const out=recovery(data,day,initial)
  const classic=classicRecovery(data,day,initial)
  assert.equal(classic.parts.length,4)
  assert.equal(classic.score,84)
  assert.equal(out.parts.length,3)
  assert.equal(out.score,55)
  assert.equal(out.mode,'easy')
  const felt={energy:10,legs:2,strength:9,drive:10,note:''}
  assert.equal(recovery(data,{...day,hrv:70,feeling:felt},initial).mode,'rest')
  assert.equal(recovery(data,{...day,sleep:320,rest:75},initial).mode,'rest')
  assert.equal(recovery(data,{...day,readiness:44},initial).score,out.score)
})
test('Persoonlijk bereik start na 14 eerdere waarden, niet na veertien kalenderdagen',()=>{
  const d=base()
  d.days=d.days.slice(-13)
  assert.equal(vitals(d,{date,rest:66})[1].status,'In opbouw')
  d.days.unshift({date:shift(date,-26),rest:53})
  assert.equal(vitals(d,{date,rest:66})[1].status,'Hoger')
  assert.equal(vitals(d,{date})[1].status,'Geen meting')
})
test('Dagdoel gebruikt totale sessieduur per gekozen sportdag en alle reeds gedane sporten',()=>{
  const data=base()
  data.acts=range(shift(date,-1),6).flatMap(d=>[ride(d,30),ride(d,60)])
  const walk:Activity={...ride(date,20),sport:'Wandelen'}
  data.acts.push(walk)
  assert.equal(trainingPlan(data,date,'usual','Fietsen').left,70)
  assert.equal(trainingPlan(data,date,'rest').aim,undefined)
  assert.equal(trainingPlan(data,date,'usual','Wandelen').aim,undefined)
  assert.equal(trainingPlan(data,date,'unknown').aim,undefined)
  data.acts.push(ride(date,125))
  assert.equal(trainingPlan(data,date,'usual').left,0)
})
test('Slaapplanning telt werkelijk gemiste minuten en respecteert wektijd, Garmin en eigen dutjes apart',()=>{
  const d=base()
  const night:Day={date,sleep:510,goalWake:420,napMinutes:20}
  d.days.push(night)
  const p=sleepPlan(d,date,initial)
  assert.equal(p.short,360)
  assert.equal(p.bed,'22:30')
  assert.equal(p.nap,20)
  Object.assign(night,{loggedNap:0,sleepNeed:465})
  const next=sleepPlan(d,date,initial,405)
  assert.equal(next.buffer,0)
  assert.equal(next.planned,465)
  assert.equal(next.bed,'23:00')
  assert.equal(next.nap,0)
  assert.equal(sleepPlan(empty,date,initial).short,undefined)
})
test('Energieschijf gebruikt het juiste meetmoment, geen interpolatie tussen ontbrekende punten',()=>{
  const day:Day={date,wakeBattery:91,sleepEnd:444,energy:Array(144).fill(null),battery:42}
  day.energy![54]=72
  day.energy![80]=44
  const p=energyPoints(day,[ride(date)])
  assert.deepEqual(p.moments.map(m=>m.value),[91,72,42])
  assert.equal(p.moments[1].name,'Na rit')
  assert.equal(p.moments.at(-1)?.when,undefined)
  assert.equal(energyPoints(day,[ride(date,10)]).moments.some(x=>x.name==='Na rit'),false)
  assert.equal(energyPoints({date},[]).moments.length,0)
})
test('Gewoontes worden vergeleken met de daaropvolgende dag en hebben voldoende waarnemingen nodig',()=>{
  const d:Data={acts:[],days:range(date,11).map((date,i)=>({date,habits:{work:i%2===0},sleep:i%2?410:440}))}
  const out=habitComparison(d,date,'work','sleep')
  assert.equal(out.first.n,5)
  assert.equal(out.difference,-30)
  assert.equal(habitComparison(d,date,'work','sleep',90,2).enough,false)
  d.days[0].habits={}
  assert.equal(habitComparison(d,date,'work','sleep').difference,undefined)
  assert.equal(habitComparison(d,date,'work','sleep').second.n,5)
})
test('Woon-werkritten worden per dag samengenomen, ontbrekende afstanden tellen niet mee',()=>{
  const d=base()
  const when=shift(date,-3)
  d.acts=[{...ride(when),km:75},{...ride(when),km:75},{...ride(shift(date,-4)),km:undefined}]
  const c=habitComparison(d,date,'ride','sleep')
  assert.equal(c.first.n,1);assert.equal(c.second.n,0)
})
test('Fitnessleeftijd, stresscurve, weekplanning en de twee VO2-reeksen blijven gescheiden',()=>{
  const d=base()
  const raw={calendarDate:date,fitnessAge:42.5,achievableFitnessAge:40,napTimeSeconds:1200,
    stressValuesArray:[[0,0],[300000,40],[600000,-1],[1200000,79]],startTimestampGMT:0,trainingReadinessScore:76}
  const day=dayRead(raw)!
  assert.equal(day.fitnessAge,42.5);assert.equal(day.napMinutes,20)
  assert.deepEqual(day.stressCurve?.slice(0,3),[20,null,79]);assert.equal(day.readiness,76)
  assert.equal(fitnessAge({date,recordedAge:45,...{fitnessAge:43}}),43)
  assert.equal(dayRead({calendarDate:date,fitnessAge:-1,trainingReadinessScore:200}),undefined)
  d.days.push({...day,vo2:50,vo2General:47,fatPercent:21})
  const rows=longevity(d,date,30)
  assert.deepEqual(rows.slice(6).map(r=>r.value),[47,50,55,79])
  assert.equal(adaptiveWeek(d,date,initial).target,initial.mins)
  d.acts=[7,14,21,28].map(n=>ride(shift(date,-n),60))
  assert.equal(adaptiveWeek(d,date,initial).target,60)
  assert.equal(adaptiveWeek(d,date,initial).sessionTarget,1)
})
test('Zware sets hebben een schatting voor maximaal tien herhalingen. Geen ontbrekende inspanning invullen',()=>{
  assert.equal(strengthEstimate([{name:'Squat',kg:90,reps:7}]),108)
  assert.equal(strengthEstimate([{name:'Squat',kg:90,reps:11}]),undefined)
  assert.equal(sessionEffort({...ride(date),rpe:6}),360)
  assert.equal(sessionEffort(ride(date)),undefined)
  assert.equal(sessionEffort({...ride(date),rpe:0}),0)
})
test('Lokale vraagherkenning selecteert meetreeksen, herkent ontbrekende informatie en houdt medische vragen apart',()=>{
  const d=demo(date)
  assert.equal(classify('Hoeveel heb ik geslapen?'),'sleep')
  assert.equal(classify('Hoe voel ik mij vandaag?'),'recovery')
  assert.equal(classify('Hoe zwaar kan ik vandaag trainen?'),'training')
  assert.equal(ask(d,date,initial,'Hoe evolueert mijn HRV?',28).series?.length,28)
  assert.match(ask(d,date,initial,'Hoe slaap ik na late fitness?',90).text,/gemiddelde/)
  assert.match(ask(d,date,initial,'Hoeveel heb ik deze week gelopen?',28).text,/Hardlopen/)
  assert.match(ask(d,date,initial,'Kan ik vandaag lopen?',28).text,/Gisteren had je een lange of relatief zware training/)
  assert.match(ask(d,date,initial,'Hoeveel dagen herstel na een rit van 150 km?',180).text,/volledige reeksen/)
  assert.match(ask(d,date,initial,'Wat is de temperatuur, heb ik koorts?',30).text,/arts/)
  assert.match(ask(empty,date,initial,'Hoe is mijn HRV?',30).text,/Geen metingen/)
  assert.match(ask(d,date,initial,'wat is het weer?',28).text,/herken/)
})
test('PDF rapporten worden offline gemaakt uit geaggregeerde cijfers zonder namen, notities of routes',()=>{
  const d=base()
  d.acts.push({...ride(date),note:'private-text',garminId:'111111111111',points:[{sec:0,x:12.123456789}]})
  for(const n of [30,180] as const){
    const raw=healthPdf(d,date,n)
    assert.match(raw,/^%PDF-1.4/)
    assert.equal(raw.match(/\/Type \/Page /g)?.length,2)
    assert.doesNotMatch(raw,/NaN|undefined|private-text|111111111111|12.123456789|HiddenRoute|FICTIEF/)
    assert.equal(raw.indexOf('xref'),Number(raw.split('startxref\n')[1].split('\n')[0]))
    assert.ok(healthPdf(empty,date,n,true).includes('FICTIEF VOORBEELD'))
  }
})
test('Een back-up bewaart nieuwe en oude velden, Garmin-updates overschrijven geen gewoontes',()=>{
  const d={days:[{date,habits:{work:true,meal:false},loggedNap:0,goalWake:400,recordedAge:45,fatPercent:21.5}],acts:[{...ride(date),rpe:5,muscleRpe:7}]}
  const added=combine(d,{days:[{date,fitnessAge:44}],acts:[ride(date)]})
  assert.deepEqual(backupSchema.parse(added),added)
  assert.equal(added.days[0].habits?.work,true)
  assert.equal(added.acts[0].muscleRpe,7)
  assert.equal(backupSchema.safeParse({days:[{date,goalWake:1440}],acts:[]}).success,false)
})

test('Vergelijk de drie volgende dagen op basis van dezelfde volledige reeksen zonder prognoses',()=>{
  const data=base()
  data.days.forEach((d,i)=>{
    d.wakeBattery=[80,51,81,75][i%4]
    if(i%4===0)data.acts.push(ride(d.date,120))
  })
  const a=followUp(data,date,'long',90,'wakeBattery')
  assert.equal(a.count,7)
  assert.deepEqual(a.medians,[80,51,81,75])
  assert.match(a.description,/dag 2/)
  for(const d of [1,5,10])delete data.days[d].wakeBattery
  assert.deepEqual(followUp(data,date,'long',90,'wakeBattery').medians,[])
})
