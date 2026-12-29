import { actsFor,avg,daysFor,dur,label,metricLabels,monday,number,shift,show,sum,values,type Data,type Day,type Key,type Pref,type Sport } from './core'
import { fitnessAge,followUp,habitComparison,habits,minutes,outcomeText,recovery,sleepPlan,trainingPlan,vitals,type HabitId,type Outcome } from './guidance'
import { level } from './insights'

// Local intent classifier. The model learns vocabulary and term weights from
// example questions. It selects a calculation, never generates measurements or diagnoses.
const examples={
 sleep:['hoeveel heb ik geslapen','goed of slecht geslapen vannacht afgelopen nacht','slaap slaapduur slaapschuld slaaptekort','hoe laat moet ik naar bed bedtijd gaan slapen','hoeveel sliep ik slaapbehoefte','vroeger in bed dutjes slaapcoach','mijn nachtrust'],
 training:['kan ik nog trainen','hoe zwaar kan ik vandaag trainen','wat kan ik vandaag doen rustige training','sporten trainen inspanning belasting','mag ik gaan lopen fietsen hardlopen wandelen fitness','is het tijd voor een rustdag','ben ik klaar om te trainen'],
 volume:['hoeveel heb ik gelopen hardgelopen','hoeveel heb ik gezwommen gewandeld','welke trainingen heb ik gedaan','hoeveel kilometer heb ik gefietst per week','trainingsduur trainingstijd minuten afstand kilometers afgelegd','hoeveel heb ik gesport sporttijd activiteiten','hoeveel keer ben ik gaan lopen'],
 battery:['hoe vol is mijn interne batterij','body battery energie batterij energieniveau','hoeveel energie heb ik bij opstaan','opgeladen verbruikt tijdens de dag','waarom is mijn batterij laag'],
 recovery:['ben ik hersteld voldoende uitgerust','hoe voel ik me vandaag fit ben ik moe vermoeid','herstel herstelscore herstellen recuperatie uitgerust','waarom is mijn herstel laag','hoe fris zijn mijn benen','kracht gevoel motivatie'],
 hrv:['hrv hartslagvariabiliteit variabiliteit hartslag','mijn hrv lager dan normaal nachtelijke hrv'],
 rest:['rusthartslag hartslag in rust','rustpols hartslag hoger'],
 age:['wat is mijn fitnessleeftijd','hoe oud ben ik leeftijd gezondheidsleeftijd'],
 stress:['stress stressniveau rustiger ontspannen','hoeveel stress heb ik stressscore'],
 temp:['temperatuur huidtemperatuur lichaamstemperatuur warmer','afwijking temperatuur pols'],
 ox:['zuurstof saturatie spo2 pulse ox zuurstofsaturatie'],
 breath:['ademhaling ademfrequentie ademhalingen'],
 steps:['hoeveel stappen gezet stappen wandelen stappendoel'],
 vo2:['conditie conditieverbetering vo2max vo2 aerobe fitheid'],
 metrics:['wat valt op afwijkingen gezondheid waarden veranderd','welke metingen zijn ongewoon gezondheidsmonitor'],
}
type Intent=keyof typeof examples
const clean=(s:string)=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/₂/g,'2')
function tokens(s:string){
  const words=clean(s).match(/[a-z0-9]+/g)??[]
  const stop=new Set('de het een mijn hoe wat heb ik jij kan mag ben moet voor wanneer zijn veel is er dat nog vandaag in en gaat mij met per van deze laatste om dagen week weken maand maanden waarom dan welke'.split(' '))
  const out=new Map<string,number>()
  for(const w of words){
    if(stop.has(w)||w.length<=1)continue
    out.set(w,2.4)
    for(let i=0;i<=w.length-3;i++)out.set('#'+w.slice(i,i+3),.58)
  }
  return out
}
const corpus=Object.entries(examples).flatMap(([k,arr])=>arr.map(x=>({k:k as Intent,vector:tokens(x)})))
const freq=new Map<string,number>()
for(const d of corpus) for(const key of d.vector.keys())freq.set(key,(freq.get(key)??0)+1)
function normalise(v:Map<string,number>){
  let square=0
  for(const [k,n] of v){
    const value=n*Math.log((corpus.length+1)/(1+(freq.get(k)??0)))
    square+=value*value; v.set(k,value)
  }
  for(const [k,n] of v)v.set(k,n/Math.sqrt(square))
  return v
}
for(const doc of corpus)normalise(doc.vector)
export function classify(q:string){
  const prompt=normalise(tokens(q))
  let best=.28,intent:Intent|undefined
  for(const doc of corpus){
    let similarity=0
    for(const [k,x] of doc.vector)similarity+=(prompt.get(k)??0)*x
    if(similarity>best){best=similarity;intent=doc.k}
  }
  return intent
}
export type Answer={text:string;series?: (number|undefined)[];ticks?:string[];format?:(v:number)=>string;name?:string}
function sportFor(q:string):Sport|undefined{
  return /fiets|rit|wielren/.test(q)?'Fietsen':/wandel/.test(q)?'Wandelen':/loop|lopen|rennen|joggen/.test(q)?'Hardlopen':/fitness|krachttraining/.test(q)?'Kracht':/zwem/.test(q)?'Zwemmen':undefined
}
// Keep measurements and questions in the browser in all four languages.
export function localQuestion(question:string){
  const words:[RegExp,string][]=[
    [/\b(yesterday|gestern|hier)\b/g,'gisteren'],[/\b(vfc|herzfrequenzvariabilitat)\b/g,'hrv'],
    [/\b(resting heart rate|resting pulse|ruhepuls|ruheherzfrequenz|pouls au repos|frequence cardiaque au repos)\b/g,'rusthartslag'],
    [/\b(fever|pain|schmerz\w*|fieber|krank|malade|fievre|douleur\w*)\b/g,'ziek'],
    [/\b(can i|should i|kann ich|soll ich|puis-je|est-ce que je peux)\b/g,'kan ik'],
    [/\b(sleep|slept|schlaf\w*|geschlafen|sommeil|dormi\w*|dors)\b/g,'slaap'],
    [/\b(ride|bike|cycling|biking|rad|radfahren|velo|cyclisme)\b/g,'fietsen'],
    [/\b(run|running|laufen|course|courir)\b/g,'lopen'],
    [/\b(walk|walking|gehen|marche|marcher)\b/g,'wandelen'],
    [/\b(swimming|swim|schwimmen|natation|nager)\b/g,'zwemmen'],
    [/\b(distance|distanz|entfernung)\b/g,'afstand'],[/\b(train|training|entrainer)\b/g,'trainen'],
    [/\b(steps|schritte|pas)\b/g,'stappen'],[/\b(breathing|atmung|respiration)\b/g,'ademhaling'],
    [/\b(oxygen|sauerstoff|oxygene)\b/g,'zuurstof'],[/\b(temperature|temperatur|hauttemperatur)\b/g,'temperatuur'],
    [/\b(recovery|recovered|erholung|erholt|recuperation)\b/g,'herstel'],
    [/\b(energy|battery|batterie)\b/g,'energie'],[/\b(age|alter)\b/g,'leeftijd']
  ]
  return words.reduce((q,[rule,s])=>q.replace(rule,s),clean(question))
}
export function ask(data:Data,date:string,pref:Pref,question:string,n:number):Answer {
  const q=localQuestion(question)
  if (/\bgisteren\b/.test(q))date=shift(date,-1)
  if (/\beergisteren\b/.test(q))date=shift(date,-2)
  const days=daysFor(data,date,n)
  const day=days.at(-1)!
  const previous=daysFor(data,shift(date,-n),n)
  const rec=recovery(data,day,pref)
  if(/diagnos|medic|kanker|hartaanval|pijn|ziek|benauwd|koorts|gevaarlijk/.test(q))
    return {text:'Puls kan je metingen tonen en vergelijken. Laat klachten en medische vragen beoordelen door een arts.'}
  if(/\b(weeg|woog|gewicht|weigh|weight|gewichtsmessung|poids|pese)\b/.test(q)){
    const d=data.days.findLast(d=>d.date<=date&&d.weightKg!=null&&d.weightKg>0)
    return {text:d?'Laatste weging · '+number(d.weightKg,1)+' kg op '+label(d.date,'full')+'.':'Geen weging gevonden tot en met '+label(date)+'.'}
  }
  if(/\bstappen\b/.test(q)&&!(/slaap|hrv|temperatuur/.test(q))){
    const steps=day.steps
    return {text:steps==null?'Geen stappenmeting voor '+label(date)+'.':number(steps)+' stappen op '+label(date)+'.'}
  }
  const link:HabitId|undefined=/alcohol|bier|wijn/.test(q)?'alcohol':/koffie|cafeine/.test(q)?'caffeine':
    /werkstress|werkdag/.test(q)?'work':/150\s*(km|kilometer)/.test(q)?'ride':/scherm/.test(q)?'screen':
    /laat (eten|gegeten)/.test(q)?'meal':/late? (fitness|krachttraining)|s avonds (fitness|kracht)/.test(q)?'lateFitness':
    /na (een )?lange|90 min/.test(q)?'long':undefined
  if((link==='long'||link==='ride'||link==='lateFitness') && /herstel|recupere|hoeveel dagen/.test(q)){
    const k=/benen/.test(q)?'legs':/hrv/.test(q)?'hrv':'wakeBattery'
    const track=followUp(data,date,link,n,k)
    return {text:habits[link]+' · '+track.count+' volledige reeksen uit '+track.total+' sportdagen. '+({legs:'Frisse benen',hrv:'HRV',wakeBattery:'Body Battery bij opstaan'})[k]+'. '+track.description+' Dit is geen meting van volledig herstel.',
      series:track.medians.length?track.medians:undefined,format:v=>outcomeText(k,v),ticks:['Start','Dag 1','Dag 2','Dag 3']}
  }
  if(link){
    const key:Outcome=/hrv/.test(q)?'hrv':/benen/.test(q)?'legs':/rusthart/.test(q)?'rest':/batter|energie/.test(q)?'wakeBattery':'sleep'
    const result=habitComparison(data,date,link,key,n)
    const nPair=result.first.n+' tegenover '+result.second.n
    const met={hrv:'HRV',legs:'score voor frisse benen',rest:'rusthartslag',wakeBattery:'Body Battery bij opstaan',sleep:'slaapduur',feeling:'energie'}[key]
    return {text:habits[link]+' · '+nPair+' dagen. '+(result.enough?
      'De gemiddelde '+met+' de volgende dag was '+outcomeText(key,result.first.mean)+' ('+result.yes.toLowerCase()+') tegenover '+outcomeText(key,result.second.mean)+' ('+result.no.toLowerCase()+'). Dit is een verband, geen bewijs van oorzaak.':
      'Voor je '+met+' heb ik per groep minstens vijf gekoppelde metingen nodig. Bekijk Gewoontes of kies een langere periode.')}
  }
  const sport=sportFor(q)
  const advice=/\b(kan|mag|zou|moet|zal) ik\b|advies|trainingsplan/.test(q)&&(sport!=null||/trainen|sporten/.test(q))
  const history=/gelopen|gefietst|gewandeld|getraind|gesport|gezwommen|kilometers|welke trainingen|hoeveel ritten/.test(q)&&!(/slaap|hrv|slaaptekort|herstel/.test(q))
  const intent:Intent|undefined=advice?'training':history?'volume':/\bhrv\b/.test(q)?'hrv':/rusthart/.test(q)?'rest':/vo2|conditie/.test(q)?'vo2':/hoeveel (?:km|kilometer)|sporttijd|afstand/.test(q)?'volume':classify(q)
  if(!intent)return {text:'Ik herken je vraag nog niet. Probeer bijvoorbeeld “Hoe is mijn HRV veranderd?” of “Hoe slaap ik na late fitness?”'}
  if(intent==='metrics'){
    const rows=vitals(data,day)
    const flagged=rows.filter(x=>x.flag)
    return {text:flagged.length?flagged.map(x=>metricLabels[x.key][0]+' ligt '+x.status.toLowerCase()+' dan gebruikelijk ('+show(x.key,x.v)+' '+metricLabels[x.key][1]+').').join(' ')+' Bekijk Monitor voor je persoonlijke bereik.':
      rows.some(x=>x.v!=null&&x.lo!=null)?'De meetwaarden die ik kon vergelijken liggen binnen je persoonlijke bereik.':'Ik heb per signaal 14 eerdere meetdagen en een waarde op de gekozen dag nodig.'}
  }
  if(intent==='training'){
    const plan=trainingPlan(data,date,rec.mode,sport)
    return {text:rec.title+'. '+rec.text+' '+(plan.aim!=null?
      (plan.left?'Als je je goed voelt, past nog ongeveer '+minutes(plan.left)+' bij je gebruikelijke '+(sport?sport.toLowerCase()+'-':'')+'planning.':'Je geregistreerde sporttijd bereikt je dagrichttijd al. Extra minuten zijn geen doel.'):
      rec.mode==='rest'?'Plan ruimte voor rust.':'Voor een richttijd heb je een herstelindicatie en vijf eerdere sportdagen nodig.')}
  }
  if(intent==='volume'){
    const start=/deze week/.test(q)?monday(date):/gisteren|vandaag/.test(q)?date:days[0].date
    const which=actsFor(data,start,date).filter(a=>!sport||a.sport===sport)
    const kms=values(which.map(a=>a.km))
    return {text:(sport??'Alle sporten')+' · '+which.length+(which.length===1?' activiteit':' activiteiten')+' van '+label(start)+' tot en met '+label(date)+'.'+(which.length?' Samen '+dur(sum(which.map(a=>a.sec)))+(kms.length?' en '+number(sum(kms),1)+' km uit '+kms.length+(kms.length===1?' afstand.':' afstanden.'):'.'):'')}
  }
  const graph=(name:string,extract:(d:Day)=>number|undefined,format:(v:number)=>string,extra=''):Answer=>{
    const series=days.map(extract)
    const current=values(series),prev=values(previous.map(extract))
    const mean=avg(current),before=avg(prev)
    const text=mean==null?'Geen metingen voor '+name.toLowerCase()+' in deze periode.':
      'Gemiddeld '+format(mean)+' op '+current.length+' meetdagen.'+(before!=null?' De '+n+' dagen ervoor was dat '+format(before)+' ('+prev.length+' meetdagen).':'')
    const currentValue=extract(day)
    const now=currentValue!=null?name+' op '+label(date)+' · '+format(currentValue)+'. ':mean!=null?'Op '+label(date)+' ontbreekt deze meting. ':''
    return {name,series:current.length?series:undefined,ticks:days.map(d=>label(d.date)),format,text:now+text+' '+extra}
  }
  if(intent==='sleep'){
    const plan=sleepPlan(data,date,pref)
    return graph('Slaapduur',d=>d.sleep,minutes,plan.bed?'Voor je geplande nacht is '+plan.bed+' een richttijd om te gaan slapen. Bij Slaap kun je de wektijd wijzigen.':'Pas je slaapdoel aan bij Doelen.')
  }
  if(intent==='age')return graph('Garmin-fitnessleeftijd',fitnessAge,v=>number(v,1)+' jaar','Deze schatting beschrijft je conditie. Bekijk bij Leeftijd ook je gezondheidstrends.')
  if(intent==='battery')return graph('Body Battery bij opstaan',d=>d.wakeBattery,v=>number(v)+' / 100',level(day)==null?'':'De laatste dagwaarde is '+number(level(day))+' van 100.')
  if(intent==='recovery')return {text:rec.title+'. '+rec.text+(day.feeling?' Je scoort je kracht '+day.feeling.strength+'/10 en je benen '+day.feeling.legs+'/10.':' Vul ook in hoe je je voelt.')}
  const key:Key=intent==='vo2'&&(sport==='Fietsen'||(sport==null&&!days.some(d=>d.vo2General!=null)))?'vo2':intent==='vo2'?'vo2General':intent
  const [name,unit]=metricLabels[key]
  return graph(name,d=>d[key],v=>show(key,v)+' '+unit,key==='temp'?'Dit is het verschil met je Garmin-referentie.':'')
}
