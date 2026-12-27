/** @jsxImportSource ./i18n */
import {locale} from './locale'
import {useChoice} from './choice'
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { Info, X } from 'lucide-react'
import { calendarData, intensity, type CalendarDay, type CalendarMetric } from './activity-calendar'
import { dt, dur, label, type Activity } from './core'
import { ListRow } from './dashboard'
import { useApp } from './context'

const weekdays = Array.from({length:7},(_,i)=>new Date(2024,0,i+1).toLocaleDateString(locale,{weekday:'short'}).slice(0,2))
const dateFormat = new Intl.DateTimeFormat(locale, {
  weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
})
const scales = {
  time: ['Geen activiteit', 'Minder dan 30 min', '30–59 min', '60–119 min', '2 uur of meer'],
  count: ['Geen activiteit', '1 activiteit', '2 activiteiten', '3 activiteiten', '4+ activiteiten'],
}
function time(seconds: number) {
  return seconds > 0 && seconds < 60 ? '< 1 min' : dur(seconds)
}
function describe(day: CalendarDay) {
  const count = day.sessions.length
  if (!count) return 'Geen activiteit'
  const value = day.seconds ? time(day.seconds) + (day.missing ? ' bekend' : '') : 'Duur onbekend'
  return count + (count === 1 ? ' activiteit' : ' activiteiten') + ' · ' + value
}

type CalendarProps = {
  sessions: Activity[]
  years: string[]
  selection: string
  compact?: boolean
}

export function ActivityMap({ sessions, years, selection, compact=false }: CalendarProps) {
  const { date, today } = useApp()
  const [period, setPeriod] = useChoice('activity-map.period1',compact?'16w':'')
  const [metric, setMetric] = useChoice<CalendarMetric>('activity-map.metric1','time')
  const [chosen, choose] = useState('')
  const [cursor, setCursor] = useState('')
  const [showScale, toggleScale] = useChoice('calendar.legend',false)
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  const available = years.filter((year) => year <= date.slice(0, 4))
  const year = ['16w','4w','month'].includes(period)||available.includes(period) ? period : ''
  const mini=year==='month'||year==='4w'
  const model = useMemo(() => calendarData(sessions, date, year), [sessions, date, year])
  const { days, weeks, offset, ticks, active, total, missing } = model
  const picked = days.find((d) => d.date === chosen)
  const target = cursor >= model.start && cursor <= model.end ? cursor : model.end
  const names = useMemo(() => days.map((d) => ({
    date: dateFormat.format(dt(d.date)).replaceAll('.', ''),
    text: describe(d),
  })), [days])

  function navigate(e: KeyboardEvent, index: number) {
    if (e.key === 'Escape') {
      choose('')
      return
    }
    const moves: Record<string, number> = {
      ArrowLeft: index - 7, ArrowRight: index + 7, ArrowDown: index + 1, ArrowUp: index - 1,
      Home: 0, End: days.length - 1, PageUp: index - 28, PageDown: index + 28,
    }
    if(mini)Object.assign(moves,{ArrowLeft:index-1,ArrowRight:index+1,ArrowUp:index-7,ArrowDown:index+7})
    if (!Object.hasOwn(moves, e.key)) return
    e.preventDefault()
    const next = Math.max(0, Math.min(days.length - 1, moves[e.key]))
    buttons.current[next]?.focus({ preventScroll: true })
    buttons.current[next]?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  function closeDay() {
    choose('')
    buttons.current[days.findIndex((d) => d.date === target)]?.focus({ preventScroll: true })
  }

  return (
    <section className={'activityMap box pad'+(mini?' monthMap':year==='16w'?' shortMap':'')} aria-labelledby="mapTitle">
      <div className="row mapHeading">
        <h2 id="mapTitle">Sportkalender</h2>
        <select className="period" aria-label="Periode van de sportkalender" value={year}
          onChange={(e) => {
            setPeriod(e.target.value)
            choose('')
            setCursor('')
          }}>
          <option value="month">Deze maand</option>
          <option value="4w">4 weken</option>
          <option value="16w">16 weken</option>
          <option value="">365 dagen</option>
          {available.map((y) => <option key={y}>{y}</option>)}
        </select>
      </div>
      <div className="mapSummary">
        <b>{active} {active === 1 ? 'actieve dag' : 'actieve dagen'}</b>
        {!!total && <span>{time(total)}{missing ? ' bekend' : ''}</span>}
        {selection && <span>{selection}</span>}
      </div>
      <WeekScroller key={model.start} weeks={weeks} names={names}>
        <div className="mapGrid" style={{ '--weeks': weeks } as CSSProperties}
          role="group" aria-label={'Dagen van ' + label(model.start, 'full') + ' tot en met ' + label(model.end, 'full')}>
          {!mini&&ticks.map(({column, month}, i) =>
            <div className="mapMonth" key={column} aria-hidden="true"
              style={{ gridRow: 1, gridColumn: (column + 2) + ' / ' + ((ticks[i + 1]?.column ?? weeks) + 2) }}>
              <span>{month}</span>
            </div>
          )}
          {weekdays.map((name, i) =>
            <span key={name} className="mapWeekday" aria-hidden="true" style={mini?{gridRow:1,gridColumn:i+1}:{ gridRow: i + 2, gridColumn: 1 }}>
              {(mini||i % 2 === 0) && name}
            </span>
          )}
          {days.map((day, i) => {
            const slot = offset + i
            return <button type="button" className="mapCell" key={day.date}
              data-level={intensity(day, metric)}
              ref={(el) => { buttons.current[i] = el }}
              style={mini?{gridRow:2+Math.floor(slot/7),gridColumn:slot%7+1}:{ gridRow: 2 + slot % 7, gridColumn: 2 + Math.floor(slot / 7) }}
              data-day={i}
              aria-label={names[i].date + ' · ' + names[i].text}
              aria-current={day.date === today ? 'date' : undefined}
              aria-pressed={day.date === chosen}
              tabIndex={day.date === target ? 0 : -1}
              onFocus={() => setCursor(day.date)}
              onKeyDown={(e) => navigate(e, i)}
              onClick={() => {
                setCursor(day.date)
                choose(day.date === chosen ? '' : day.date)
              }}
            >{mini&&<span>{Number(day.date.slice(-2))}</span>}</button>
          })}
        </div>
      </WeekScroller>
      <div className="row wrap mapFoot">
        <select className="period" value={metric} aria-label="Kleur per dag"
          onChange={(e) => setMetric(e.target.value as CalendarMetric)}>
          <option value="time">Sporttijd</option>
          <option value="count">Aantal</option>
        </select>
        <button type="button" className="mapScale" aria-expanded={showScale}
          aria-label="Uitleg bij de kleuren" onClick={() => toggleScale(!showScale)}>
          {metric === 'time' ? '0 min' : '0'}
          {scales[metric].map((name, i) => <i key={i} title={name} data-level={i} />)}
          {metric === 'time' ? '2u+' : '4+'}
          <Info size={15} />
        </button>
      </div>
      {showScale && <div className="mapKey">
        {scales[metric].map((name, i) => <span key={i}><i data-level={i} />{name}</span>)}
        {!!missing && metric === 'time' && <span><i data-level="unknown" />Duur onbekend</span>}
      </div>}
      {!!missing && metric === 'time' && <small className="mapMissing">
        {missing === 1 ? 'Bij één activiteit ontbreekt de duur.' : 'Bij ' + missing + ' activiteiten ontbreekt de duur.'}
        {' '}Alleen bekende tijden tellen mee.
      </small>}
      <div aria-live="polite">
        {picked ? <div className="mapDetails">
          <div className="row">
            <div>
              <b>{label(picked.date, 'long')} {picked.date.slice(0, 4)}</b>
              <small>{picked.sessions.length ? describe(picked) : 'Geen activiteit in deze selectie.'}</small>
            </div>
            <button type="button" className="iconbtn" aria-label="Dag sluiten" onClick={closeDay}><X size={18}/></button>
          </div>
          {picked.sessions.map((a) => <ListRow key={a.id} a={a} />)}
        </div> : <small className="mapHint">
          {active ? <>{year!=='16w'&&<span>Veeg door de weken. </span>}Tik op een dag voor details.</> :
            selection ? 'Geen activiteiten met deze filters.' : 'Geen activiteiten in deze periode. Controleer je historiek hieronder.'}
        </small>}
      </div>
    </section>
  )
}

// Tooltip state lives here so moving the mouse doesn't rebuild all 365 buttons.
function WeekScroller({ children, weeks, names }: {
  children: ReactNode
  weeks: number
  names: {date: string; text: string}[]
}) {
  const viewport = useRef<HTMLDivElement>(null)
  const [tip, setTip] = useState<{ index: number; left: number; top: number }>()
  useLayoutEffect(() => {
    const scroller = viewport.current!
    let previousEnd = 0
    function fitWeeks() {
      const css = getComputedStyle(scroller)
      const width = scroller.clientWidth - parseFloat(css.getPropertyValue('--axis'))
      const minimum = parseFloat(css.getPropertyValue('--pitch'))
      if (width <= 0) return
      const visible = weeks === 16 ? weeks : Math.max(1, Math.min(weeks, Math.floor(width / minimum)))
      const atEnd = scroller.scrollLeft >= previousEnd - 2
      scroller.style.setProperty('--step', Math.min(28, width / visible) + 'px')
      previousEnd = Math.max(0, scroller.scrollWidth - scroller.clientWidth)
      if (atEnd) scroller.scrollLeft = previousEnd
    }
    fitWeeks()
    // Updating the cell width also changes the row height. Only react to inline
    // size changes and let the current ResizeObserver delivery finish first.
    let width = scroller.clientWidth, frame = 0
    const resize = new ResizeObserver(() => {
      if (width === scroller.clientWidth) return
      width = scroller.clientWidth
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(fitWeeks)
    })
    resize.observe(scroller)
    return () => { resize.disconnect(); cancelAnimationFrame(frame) }
  }, [weeks])

  function preview(target: EventTarget) {
    if (!(target instanceof HTMLButtonElement)) return setTip(undefined)
    const box = viewport.current!.getBoundingClientRect()
    const cell = target.getBoundingClientRect()
    setTip({ index: Number(target.dataset.day), left: cell.left + cell.width / 2 - box.left, top: cell.top - box.top })
  }
  return <div className="mapBoard">
    <div className="mapViewport" ref={viewport}
      onScroll={() => setTip(undefined)} onBlur={() => setTip(undefined)}
      onClick={() => setTip(undefined)} onPointerLeave={() => setTip(undefined)}
      onPointerOver={(e) => { if (e.pointerType === 'mouse') preview(e.target) }}
      onKeyDown={(e) => { if (e.key === 'Escape') setTip(undefined) }}
      onFocus={(e) => { if (e.target.matches(':focus-visible')) preview(e.target) }}>
      {children}
    </div>
    {tip && names[tip.index] && <div className="mapTip" aria-hidden="true"
      style={{ left: 'clamp(110px, ' + tip.left + 'px, 100% - 110px)', top: tip.top }}>
      <b>{names[tip.index].date}</b>{names[tip.index].text}
    </div>}
  </div>
}
