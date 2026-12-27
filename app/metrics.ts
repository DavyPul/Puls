import {type Key} from './core'
export const categories:[string,Key[]][]=[
  ['Energie en herstel',['battery','charged','drained','stress','hrv','hrvAvg','hrvLow','hrvHigh']],
  ['Hart en ademhaling',['rest','low','high','sleepHr','breath','ox','oxygenLow','dayOx','lastOx']],
  ['Slaap en temperatuur',['sleep','score','deep','light','rem','awake','temp']],
  ['Beweging en conditie',['steps','distanceDay','floors','active','moderate','vigorous','vo2','vo2General']],
  ['Lichaamssamenstelling',['weightKg','bmi','fatPercent','muscleKg','bodyWater']],
  ['Energieverbruik en vocht',['totalCal','cal','restCal','water','sweat']]
]
export function missing(key:Key,connected:boolean,demo:boolean){
  if(['weightKg','bmi','fatPercent','muscleKg','bodyWater'].includes(key))return 'Gebruik Weging op Vandaag of synchroniseer een weging met Garmin.'
  if(demo)return 'Geen voorbeeldmeting voor deze dag.'
  if(!connected)return 'Koppel Garmin om je metingen op te halen.'
  if(key==='temp')return 'Garmin moet eerst een persoonlijke referentie opbouwen. De afwijking verschijnt na een nacht waarvoor Connect die deelt.'
  if(key==='vo2'||key==='vo2General')return 'Na een geschikte '+(key==='vo2'?'fietsrit met vermogen':'loop- of wandelsessie')+' verschijnt hier de volgende Garmin-schatting.'
  if(['hrvLow','hrvHigh','hrvAvg'].includes(key))return 'Beschikbaar zodra Garmin na meerdere nachten je persoonlijke HRV-reeks deelt.'
  if(['dayOx','lastOx'].includes(key))return 'Na de volgende gedeelde Pulse Ox-meting van deze dag.'
  if(['ox','oxygenLow'].includes(key))return 'Na een nacht met Pulse Ox, als Garmin de meting doorgeeft.'
  if(['sleep','score','deep','light','rem','awake','breath','sleepHr','hrv'].includes(key))return 'Nog geen nachtmeting ontvangen. Verschijnt na verwerking van je slaap en synchronisatie met Connect, indien gedeeld.'
  if(key==='sweat'||key==='water')return 'Verschijnt na de volgende sync als Garmin voor deze dag vochtgegevens heeft.'
  if(key==='floors')return 'Verschijnt na synchronisatie als je toestel verdiepingen registreert.'
  return 'Geen meting ontvangen. Verschijnt zodra Garmin voor deze dag een waarde deelt en Puls die ophaalt.'
}
