import React, { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, ChevronDown, Footprints, ChartNoAxesCombined } from 'lucide-react'
import { label, number, pad } from './core'
import { useApp } from './context'
import { l } from './locale'
import { checkHours, detailSlots, exampleSteps, intervalHours, stepSummary, workoutHours, type StepHour } from './steps'

const title = l('Stappen per uur', 'Steps per hour', 'Schritte pro Stunde', 'Pas par heure')
const unit = l('stappen', 'steps', 'Schritte', 'pas')
const missing = l('Geen meting', 'No reading', 'Keine Messung', 'Aucune mesure')
const perMinute = l('Per minuut', 'Per minute', 'Pro Minute', 'Par minute')
const modes = {
  recorded: l('Metingen', 'Readings', 'Messungen', 'Mesures'),
  activity: l('Activiteiten', 'Activities', 'Aktivitäten', 'Activités'),
  sync: l('Tussen syncs', 'Between syncs', 'Zwischen Syncs', 'Entre synchros'),
}
type Mode = keyof typeof modes
const clock = (minute: number) => pad(Math.floor(minute / 60)) + ':' + pad(minute % 60)
const range = (m: number, span: number) => clock(m) + (span === 1 ? '' : ' – ' + clock(m + span))
const valueText = (n?: number) => n == null ? missing : number(n) + ' ' + unit

function Bars({ values, selected, onSelect, start, span, name }: {
  values: (number | undefined)[], selected: number, onSelect: (index: number) => void,
  start: number, span: number, name: string
}) {
  const max = Math.max(0, ...values.map(n => n ?? 0))
  const scale = 10 ** Math.floor(Math.log10(Math.max(1, max)) - 1)
  const ceiling = Math.max(2, Math.ceil(max / Math.max(2, scale * 2)) * Math.max(2, scale * 2))
  const size = values.length
  const hourly = span === 60
  const ticks = hourly ? 6 : Math.min(size, size % 4 === 0 ? 4 : size % 3 === 0 ? 3 : 2)
  function key(event: React.KeyboardEvent<HTMLDivElement>) {
    const next = { ArrowRight: selected + 1, ArrowLeft: selected - 1, Home: 0, End: size - 1 }[event.key]
    if (next == null) return
    event.preventDefault()
    const pos = Math.max(0, Math.min(size - 1, next))
    onSelect(pos)
    event.currentTarget.querySelectorAll('button')[pos]?.focus({ preventScroll: true })
  }
  return <div className={'stepPlot' + (hourly ? '' : ' stepZoom')} role="group" aria-label={name}>
    <div className="stepAxis" aria-hidden="true">
      <span>{number(ceiling)}</span><span>{number(ceiling / 2)}</span><span>0</span>
    </div>
    <div className="stepColumns" onKeyDown={key} onPointerMove={event => {
      if (!(event.buttons & 1)) return
      const box = event.currentTarget.getBoundingClientRect()
      const index = Math.floor((event.clientX - box.left) * size / box.width)
      if (index >= 0 && index < size && index !== selected) onSelect(index)
    }}>
      {values.map((n, i) => {
        const text = range(start + i * span, span) + ' · ' + valueText(n)
        return <button type="button" key={i} aria-label={text} title={text} tabIndex={i === selected ? 0 : -1}
          aria-pressed={i === selected} data-reading={n == null ? 'missing' : n === 0 ? 'zero' : 'value'}
          onClick={event => {
            // Touch can keep the initial bar as the click target after a drag.
            const rect = event.currentTarget.parentElement!.getBoundingClientRect()
            const release = Math.floor((event.clientX - rect.left) * size / rect.width)
            onSelect(event.detail && release >= 0 && release < size ? release : i)
          }}>
          <span style={{ height: n ? (n * 100 / ceiling) + '%' : undefined }} />
        </button>
      })}
    </div>
    <div className="stepTicks" aria-hidden="true">
      {Array.from({ length: ticks + 1 }, (_, i) =>
        <span key={i}>{hourly ? pad(i * 24 / ticks) : pad(i * 60 / ticks)}</span>)}
    </div>
  </div>
}

function Readout({ time, n, index, select, max, caption }: {
  time: string, n?: number, index: number, select: (i: number) => void, max: number, caption?: string
}) {
  return <div className="stepReadout">
    <button type="button" aria-label={l('Vorige', 'Previous', 'Zurück', 'Précédent')}
      disabled={!index} onClick={() => select(index - 1)}><ChevronLeft size={17}/></button>
    <div aria-live="polite" aria-atomic="true">
      <span>{time}</span><strong>{valueText(n)}</strong>
      {caption && <small>{caption}</small>}
    </div>
    <button type="button" aria-label={l('Volgende', 'Next', 'Weiter', 'Suivant')}
      disabled={index === max} onClick={() => select(index + 1)}><ChevronRight size={17}/></button>
  </div>
}

function HourDetail({ row, hour, initial }: { row: StepHour, hour: number, initial: boolean }) {
  const [expanded, expand] = useState(initial)
  const [index, select] = useState<number>()
  const slots = detailSlots(row)
  if (row.repeated && !slots) return null
  const irregular = !slots && row.intervals.some(([,s]) => s < 60)
  if (!slots && !irregular) return null
  const name = !slots ? l('Tijdvakken', 'Intervals', 'Zeitabschnitte', 'Intervalles') :
    slots.size === 1 ? perMinute : l('Per', 'Every', 'Alle', 'Par') + ' ' + slots.size + ' min'
  const first = slots ? slots.values.indexOf(Math.max(...slots.values.map(x => x ?? -1))) : 0
  const cursor = index != null && slots && index < slots.values.length ? index : first
  return <div className="stepDetail">
    <button type="button" className="stepToggle" aria-expanded={expanded} onClick={() => expand(!expanded)}>
      {name}<ChevronDown size={16}/>
    </button>
    {expanded && (slots ? <>
      <Bars values={slots.values} selected={cursor} onSelect={select} name={name} start={hour * 60} span={slots.size}/>
      <Readout time={range(hour * 60 + cursor * slots.size, slots.size)} n={slots.values[cursor]}
        index={cursor} select={select} max={slots.values.length - 1}/>
    </> : <div className="stepList">{row.intervals.map(([m, span, count]) =>
      <div key={m}><span>{range(m, span)}</span><b>{valueText(count)}</b></div>)}</div>)}
  </div>
}

export function StepChart({ detailed = false }: { detailed?: boolean }) {
  const { date, day, demo, data, open, connected, today } = useApp()
  const [view, change] = useState<Mode>()
  const reports = useMemo(() => {
    const recorded = intervalHours(demo && day.steps != null ? exampleSteps(day.steps, date) : day.stepIntervals ?? [])
    const activity = workoutHours(data?.acts ?? [], date)
    const sync = checkHours(day.stepChecks ?? [], date)
    return { recorded, activity, sync }
  }, [day, demo, date, data?.acts])
  const choices = (Object.keys(modes) as Mode[]).filter(key => reports[key].some(row => row.count != null))
  const mode = view && choices.includes(view) ? view : choices[0] ?? 'recorded'
  const rows = reports[mode]
  const {peak, total, available} = stepSummary(rows)
  const [focus, choose] = useState<number>()
  const hour = focus ?? (peak >= 0 ? peak : Math.max(0, rows.findIndex(r => r.count != null)))
  const row = rows[hour]
  const partial = row.count != null && mode === 'recorded' && row.minutes < (row.repeated ? 120 : 60)
  const caption = row.repeated ? l('Dubbel uur samengevoegd', 'Repeated hour combined', 'Doppelte Stunde zusammengefasst', 'Heure répétée cumulée') :
    partial ? row.minutes + '/60 min ' + l('gemeten', 'recorded', 'gemessen', 'mesurées') :
    mode === 'sync' && row.from != null && row.until != null ? clock(hour * 60 + row.from) + ' – ' + clock(hour * 60 + row.until) + ' · ' + modes.sync :
    mode === 'recorded' && row.intervals[0]?.[1] === 60 ? l('Alleen uurwaarde', 'Hourly total only', 'Nur Stundenwert', 'Total horaire uniquement') : undefined
  const [detail, showDetail] = useState(detailed)
  function selectHour(h: number) {
    choose(h)
    showDetail(true)
  }
  const totalLabel = day.steps != null ? l('Dagtotaal', 'Daily total', 'Tagessumme', 'Total du jour') :
    l('In grafiek', 'In chart', 'Im Diagramm', 'Sur le graphique')
  const noData = day.steps == null ? (demo ? l('Geen voorbeeldgegevens voor deze dag.', 'No demo readings for this day.', 'Keine Beispieldaten für diesen Tag.', 'Aucune donnée de démonstration ce jour-là.') :
    !connected ? l('Koppel Garmin om je stappen te zien.', 'Connect Garmin to see your steps.', 'Verbinde Garmin, um deine Schritte zu sehen.', 'Connectez Garmin pour voir vos pas.') :
    l('Nog geen stappen ontvangen voor deze dag.', 'No step data yet for this day.', 'Noch keine Schrittdaten für diesen Tag.', 'Aucune donnée de pas reçue pour ce jour.')) :
    date === today && connected ? l('Alleen een dagtotaal. Na twee syncs binnen hetzelfde uur zie je de toename.',
      'Daily total only. Two syncs in the same hour show the change.',
      'Nur Tagessumme. Zwei Syncs in derselben Stunde zeigen die Differenz.',
      'Total journalier uniquement. Deux synchros dans la même heure affichent la différence.') :
    l('Alleen een dagtotaal. Voor de verdeling is een bestand met tijdmetingen nodig.',
      'Daily total only. The breakdown requires time-stamped readings.',
      'Nur Tagessumme. Die Aufteilung erfordert Messungen mit Zeitstempel.',
      'Total journalier uniquement. La répartition nécessite des mesures horodatées.')
  return <section className={'stepCard box pad' + (detailed ? ' stepModal' : '')} aria-label={title}>
    <div className="stepHead">
      <div className="stepName"><span><Footprints size={21}/></span>
        <div><h3>{title}</h3><small>{label(date,'full')} · 24 h</small></div>
      </div>
      {!detailed && <button className="stepTrend" type="button" onClick={() => open('metric','steps')}>
        <ChartNoAxesCombined size={16}/>{l('Trends','Trends','Trends','Tendances')}
      </button>}
    </div>
    {choices.length > 1 && <div className="stepModes">
      {choices.map(k => <button key={k} type="button" aria-pressed={mode === k}
        onClick={() => {change(k);choose(undefined);showDetail(detailed)}}>{modes[k]}</button>)}
    </div>}
    <div className="stepHeadline">
      <div><small>{totalLabel}</small><b>{number(day.steps ?? (available ? total : undefined))}</b></div>
      {!!available && day.steps != null && (total !== day.steps || mode !== 'recorded') &&
        <div><small>{mode === 'recorded' ? l('In grafiek', 'In chart', 'Im Diagramm', 'Sur le graphique') : modes[mode]}</small>
          <b>{number(total)}</b></div>}
      {peak >= 0 && <button type="button" onClick={() => selectHour(peak)}>
        <small>{mode === 'sync' ? l('Grootste verschil', 'Largest change', 'Größte Differenz', 'Plus grand écart') :
          l('Piekuur', 'Peak hour', 'Spitzenstunde', 'Heure de pointe')}</small>
        <b>{pad(peak)}–{pad(peak + 1)} h</b></button>}
    </div>
    {available ? <>
      {mode === 'sync' && <p className="stepHint">{l('Toename tussen syncs binnen elk uur. Stappen kunnen eerder gezet zijn.',
        'Change between syncs within each hour. Steps may have occurred earlier.',
        'Zuwachs zwischen Syncs pro Stunde. Schritte können früher erfolgt sein.',
        'Écart entre synchros dans chaque heure. Les pas peuvent être antérieurs.')}</p>}
      {mode === 'activity' && <p className="stepHint">{l('Alleen wandelingen en looptrainingen die binnen één uurblok vielen.',
        'Only walks and runs entirely within one clock hour.',
        'Nur Spaziergänge und Läufe innerhalb einer vollen Uhrstunde.',
        'Uniquement les marches et courses effectuées dans une même tranche horaire.')}</p>}
      <Bars values={rows.map(r => r.count)} selected={hour} onSelect={selectHour} name={title} start={0} span={60}/>
      <Readout time={range(hour * 60, 60)} n={row.count} caption={caption} index={hour} select={selectHour} max={23}/>
      {mode === 'recorded' && <HourDetail key={hour + '/' + String(detail)} hour={hour} row={row} initial={detail}/>}
      {available < 24 && <small className="stepKey">{missing} · {available}/24 {l('uren met gegevens', 'hours with data', 'Stunden mit Daten', 'heures avec données')}</small>}
    </> : <div className="stepEmpty">
      <div aria-hidden="true">{Array.from({length:24}, (_,i) => <span key={i}/>)}</div>
      <p className="stepHint">{noData}</p>
      {!demo && <button type="button" className="link" onClick={() => open('connect')}>{l('Garmin en bestanden','Garmin and files','Garmin und Dateien','Garmin et fichiers')}<ChevronRight size={14}/></button>}
    </div>}
  </section>
}
