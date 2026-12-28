/** @jsxImportSource ./i18n */
import type { Day } from './core'
import { batteryPoint, fromSummary, staleTimeline } from './body-battery'
import { clockTime } from './device'
import { l } from './locale'

export const overviewLabel = () => l('Dagoverzicht','Daily summary','Tagesübersicht','Résumé du jour')

export function BatterySource({day, compact=false, last}: {day:Day; compact?:boolean; last?:string}) {
  const summary = day.batterySummary
  const point = batteryPoint(day)
  const differs = summary && point && summary.value !== point.value
  if (compact && !fromSummary(day) && !differs) {
    if (!point || !last || !staleTimeline(point.at,Date.parse(last))) return null
    const time = clockTime(point.at)
    return <small className="batterySource">{l(
      'Garmin gaf geen nieuwere meting door dan die van '+time+'.',
      'Garmin returned no measurement after '+time+'.',
      'Garmin hat seit '+time+' keinen neueren Messwert geliefert.',
      'Garmin n’a fourni aucune mesure après '+time+'.'
    )}</small>
  }
  if (!summary) return null
  const fetched = clockTime(summary.receivedAt)
  const time = point && clockTime(point.at)
  return <small className="batterySource">
    <span>{overviewLabel()} <b>{summary.value}</b> · {l('opgehaald om','fetched at','abgerufen um','reçu à')} {fetched}</span>
    {point && <span>{l('Tijdlijn','Timeline','Zeitverlauf','Chronologie')} <b>{point.value}</b> · {l('gemeten om','measured at','gemessen um','mesuré à')} {time}</span>}
  </small>
}
