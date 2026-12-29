import type { Activity } from '../app/core'
import type { Reason, Verdict } from '../health/verdict'
import type { Vital } from '../health/normal'
import { apart, wrap } from '../health/stats'
import { at, num, span, t } from './text'

export const vitalName = (key: Vital): string => ({
  sleep: t('Slaap'), hrv: t('HRV'), rest: t('Rusthartslag'), breath: t('Ademhaling'), temp: t('Huidtemperatuur'), ox: t('Zuurstof'), stress: t('Stress'), sleepStress: t('Stress in slaap'),
  sleepHr: t('Hartslag in slaap'), wakeBattery: t('Body Battery bij opstaan'), battery: t('Body Battery'), steps: t('Stappen'), score: t('Slaapscore'), charged: t('Opgeladen'), drained: t('Verbruikt'),
  weightKg: t('Gewicht'), vo2General: t('VO₂max'), vo2: t('VO₂max fietsen'), active: t('Intensieve minuten'), deep: t('Diepe slaap'), rem: t('Remslaap'), light: t('Lichte slaap'), awake: t('Wakker in bed'),
  fatPercent: t('Vetpercentage'), muscleKg: t('Spiermassa'), bodyWater: t('Lichaamswater'), bmi: t('BMI'), floors: t('Verdiepingen'), cal: t('Actieve calorieën'), totalCal: t('Verbruik'), restCal: t('Rustverbruik'), water: t('Gedronken'), sweat: t('Zweetverlies'),
  oxygenLow: t('Laagste zuurstof'), dayOx: t('Zuurstof overdag'), lastOx: t('Laatste zuurstofmeting'), high: t('Hoogste hartslag'), low: t('Laagste hartslag'), moderate: t('Matige minuten'), vigorous: t('Zware minuten'), distanceDay: t('Afstand'),
  hrvAvg: t('HRV-weekgemiddelde'), hrvLow: t('HRV-ondergrens'), hrvHigh: t('HRV-bovengrens'),
} as Record<string, string>)[key] ?? key
const minutes = ['sleep', 'deep', 'rem', 'light', 'awake', 'active', 'moderate', 'vigorous']
export const vitalUnit = (key: Vital) => (({ hrv: 'ms', hrvAvg: 'ms', hrvLow: 'ms', hrvHigh: 'ms', rest: 'bpm', sleepHr: 'bpm', high: 'bpm', low: 'bpm', breath: '/min', temp: '°C', ox: '%', oxygenLow: '%', dayOx: '%', lastOx: '%', weightKg: 'kg', muscleKg: 'kg', fatPercent: '%', bodyWater: '%', cal: 'kcal', totalCal: 'kcal', restCal: 'kcal', water: 'ml', sweat: 'ml', distanceDay: 'km' }) as Record<string, string>)[key]
export function vitalValue(key: Vital, v: number | undefined) {
  if (v == null || !Number.isFinite(v)) return '–'
  if (minutes.includes(key)) return span(v)
  if (key === 'temp') return (v >= 0.05 ? '+' : '') + num(Math.abs(v) < 0.05 ? 0 : v, 1)
  return num(v, ['breath', 'weightKg', 'muscleKg', 'fatPercent', 'bodyWater', 'bmi', 'vo2', 'vo2General', 'distanceDay'].includes(key) ? 1 : 0)
}
export const vitalColor = (key: Vital) => (['sleep', 'score', 'deep', 'rem', 'light', 'awake', 'sleepStress'].includes(key) ? 'var(--sleep)' : ['battery', 'wakeBattery', 'charged', 'drained'].includes(key) ? 'var(--energy)'
  : ['steps', 'active', 'moderate', 'vigorous', 'floors', 'vo2General', 'vo2', 'cal', 'distanceDay', 'totalCal'].includes(key) ? 'var(--train)' : 'var(--heart)')

const doing = (a: Activity) => ({ Hardlopen: t('liep je'), Fietsen: t('fietste je'), Wandelen: t('wandelde je'), Kracht: t('deed je kracht'), Zwemmen: t('zwom je'), Overig: t('sportte je') })[a.sport]
// Every reason in one sentence of its own.
export function reasonText(r: Reason): string {
  switch (r.code) {
    case 'sick': return t('Je gaf aan dat je ziek bent.')
    case 'strain': {
      const n = r.strain.flags.length
      return t('{n} van je {m} nachtsignalen ligt duidelijk slechter dan normaal.|{n} van je {m} nachtsignalen liggen duidelijk slechter dan normaal.', { n, m: r.strain.known }) + (r.strain.nights >= 2 ? ' ' + t('Dat is al {n} nacht zo.|Dat is al {n} nachten zo.', { n: r.strain.nights }) : '')
    }
    case 'feeling': return [t('Je voelt je leeg.'), t('Je voelt je moe.'), '', t('Je voelt je goed.'), t('Je voelt je top.')][r.value - 1]
    case 'short': return t('Je sliep {time} minder dan je nodig had.', { time: span(r.missed) })
    case 'debt': return t('Over de laatste week kom je {time} slaap tekort.', { time: span(r.minutes) })
    case 'hrvTrend': return t('Je HRV ligt al een week lager dan gewoonlijk.')
    case 'heavy': return t('Gisteren {did} {time}, een zware dag voor jou.', { did: doing(r.activity), time: span(r.activity.sec / 60) })
    case 'loadHigh': return t('Je trainde de laatste week {n}% meer dan normaal.', { n: r.percent })
    case 'loadLow': return t('Je trainde de laatste week {n}% minder dan normaal, dus er is ruimte.', { n: r.percent })
    case 'streak': return t('Je trainde al {n} dagen op rij.', { n: r.days })
    case 'battery': return t('Je stond op met maar {n} Body Battery.', { n: r.value })
    case 'fresh': return t('Je herstel is beter dan op een gewone dag.')
    case 'low': return t('Je herstel is minder dan op een gewone dag.')
  }
}
export const causeText = (v: Verdict): string | undefined => (v.strain.cause && ({
  sick: t('Dat past bij je ziekte.'), alcohol: t('Je dronk gisteren alcohol. Dat geeft vaak dit beeld.'), travel: t('Je was gisteren op reis. Dat geeft soms dit beeld.'), heavy: t('Je trainde gisteren zwaar. Dat geeft soms dit beeld.'), sauna: t('Je ging gisteren naar de sauna. Dat geeft soms dit beeld.'), meal: t('Je at gisteren laat. Dat geeft soms dit beeld.'),
})[v.strain.cause])
export type Words = { alert?: boolean; title: string; lead: string }
// Later than planned: say what is still possible instead of a time that passed.
function stillPossible(v: Verdict) {
  if (!v.bed || v.clock == null || apart(v.clock, v.bed.to) <= 0) return
  const left = wrap(v.bed.wake - v.clock) - 15
  return left > 60 ? t('Ga je nu slapen, dan slaap je nog {time} tot {wake}.', { time: span(Math.floor(left / 5) * 5), wake: at(v.bed.wake) }) : undefined
}
export function say(v: Verdict): Words {
  if (v.moment === 'night') return { title: t('Eerst nog slapen.'), lead: stillPossible(v) ?? t('Je nieuwe dag begint na je nacht.') }
  const has = (code: Reason['code']) => v.reasons.some(r => r.code === code), past = v.moment === 'past'
  const body = has('sick') ? (past ? t('Je was ziek.') : t('Je bent ziek.')) : past
    ? { fresh: t('Je was fris.'), usual: t('Je was gewoon hersteld.'), tired: t('Je was niet hersteld.'), strained: t('Je lichaam werkte hard.'), unknown: t('Je basis groeide nog.') }[v.body]
    : { fresh: t('Je bent fris.'), usual: t('Je bent hersteld.'), tired: t('Je bent niet hersteld.'), strained: t('Je lichaam werkt hard.'), unknown: v.missing ? t('Je basis groeit nog.') : t('Je nacht ontbreekt nog.') }[v.body]
  let next = ''
  if (v.moment === 'evening') next = t('Tijd om af te bouwen.')
  else if (v.moment === 'trained') next = v.state === 'rest' || v.state === 'easy' ? t('Je deed vandaag genoeg.') : t('Je training zit erop.')
  else if (!past) next = v.state === 'rest' ? t('Neem vandaag rust.') : v.state === 'easy' ? t('Hou het vandaag rustig.') : v.plan.full ? t('Je week is al vol.')
    : v.state === 'go' ? t('Je kan vandaag stevig trainen.') : v.state === 'unknown' ? t('Volg vandaag je gevoel.') : has('heavy') ? t('Hou het vandaag kort.') : t('Train zoals je van plan was.')
  // The reasons that pull in the direction of the verdict, two at most.
  const down = v.reasons.filter(r => r.effect < 0), up = v.reasons.filter(r => r.effect > 0)
  const chosen = v.state === 'go' ? [...up, ...down] : v.state === 'steady' || v.state === 'unknown' ? [...down.slice(0, 1), ...up] : down
  let lead = chosen.slice(0, 2).map(reasonText).filter(Boolean).join(' ')
  const alert = !past && (v.strain.level === 'high' || has('sick'))
  if (v.moment === 'evening' && v.bed) lead = (alert ? reasonText(v.reasons[0]) + ' ' : '') + (stillPossible(v) ?? t('Slapen tussen {from} en {to} geeft je {time} slaap.', { from: at(v.bed.from), to: at(v.bed.to), time: span(v.bed.minutes) }))
  if (!lead) lead = v.confidence === 'none' ? (v.missing ? t('Puls kent je normaal na zeven nachten. Je hebt er {n}.', { n: v.nights }) : t('Synchroniseer je horloge of band om je nacht te zien.')) : t('Je metingen liggen rond je gewone waarden.')
  if (v.confidence === 'low' && v.missing && !past) lead += ' ' + t('Voorlopig oordeel, na {n} van de 14 nachten.', { n: v.nights })
  return { alert, title: next && !past ? body + '\n' + next : body, lead }
}
export const confidenceText = (v: Verdict) => ({ none: t('Nog geen oordeel mogelijk'), low: t('Voorlopig, je normaal is nog in opbouw'), medium: t('Redelijk zeker, een deel van de metingen ontbreekt'), high: t('Zeker, alle belangrijke metingen zijn er') })[v.confidence]
