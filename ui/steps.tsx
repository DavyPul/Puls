import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { shift } from '../app/core'
import { checkHours, intervalHours, stepSummary, workoutHours, type StepHour } from '../app/steps'
import { stepWeek } from '../app/step-week'
import { strengthSession } from '../app/health'
import { activeWeek } from '../health/load'
import { mean } from '../health/stats'
import { Card, Segment } from './base'
import { Bars } from './charts'
import { useApp } from './context'
import { dayDate, num, t, weekday } from './text'

export function Movement() {
  const { book, date, state, metric } = useApp(), day = book.day(date), goal = state.saved.pref.steps || 10000, week = activeWeek(book, date, strengthSession)
  return <Card title={t('Beweging')} aside={day.steps == null ? undefined : t('doel {n} stappen', { n: num(goal) })}>
    {day.steps != null && <button type="button" className="stack" style={{ gap: 8 }} onClick={() => metric('steps')} aria-label={t('Stappen') + ': ' + num(day.steps) + '. ' + t('Bekijk per dag en per uur')}>
      <span><b style={{ fontSize: 24, lineHeight: '30px' }}>{num(day.steps)}</b> <span className="sub">{t('stappen')}</span></span>
      <span className="meter" style={{ width: '100%', height: 8 }}><i style={{ width: Math.min(1, day.steps / goal) * 100 + '%' }} /></span>
    </button>}
    <h3 className="small muted" style={{ fontWeight: 500 }}>{t('Laatste 7 dagen')}</h3>
    <div className="stats" style={{ gridTemplateColumns: '1.25fr 1fr .9fr' }}>
      <button type="button" onClick={() => metric('active')}><b>{week.minutes == null ? '–' : num(week.minutes)}</b><span className="unit"> {t('van 150 min')}</span><small>{t('intensief')}</small></button>
      <div><b>{week.strength}</b><span className="unit"> {t('van 2')}</span><small>{t('dagen kracht')}</small></div>
      <div><b>{num(book.sessions(shift(date, -6), date).length)}</b><small>{t('trainingen')}</small></div>
    </div>
  </Card>
}
// Days of a week, then the hours of one day as far as the device recorded them.
export function StepsDetail({ from }: { from: string }) {
  const { book, today, state } = useApp(), [anchor, move] = useState(from), [date, pick] = useState(from), [mode, show] = useState<'week' | 'day'>('week'), [open, zoom] = useState<number>()
  const goal = state.saved.pref.steps || 10000, week = stepWeek(book.data.days, anchor, today), day = book.day(date)
  const known = day.stepIntervals?.length ? intervalHours(day.stepIntervals) : day.stepChecks?.length ? checkHours(day.stepChecks, date) : workoutHours(book.on(date), date)
  const hours: StepHour[] = known, sum = stepSummary(hours), some = hours.some(h => h.count != null)
  const minutes = open == null ? undefined : Array.from({ length: 12 }, (_, i) => hours[open].intervals.filter(r => Math.floor((r[0] % 60) / 5) === i).reduce((s, r) => s + r[2], 0))
  return <div className="stack">
    <Segment label={t('Weergave')} value={mode} onChange={show} options={[{ id: 'week', label: t('Per dag') }, { id: 'day', label: t('Per uur') }]} />
    <div className="row" style={{ justifyContent: 'space-between' }}>
      <button type="button" className="icon" aria-label={mode === 'week' ? t('Vorige week') : t('Vorige dag')} onClick={() => (mode === 'week' ? move(shift(anchor, -7)) : (pick(shift(date, -1)), zoom(undefined)))}><ChevronLeft /></button>
      <b>{mode === 'week' ? dayDate(week.rows[0].date) + ' – ' + dayDate(week.rows.at(-1)!.date) : dayDate(date)}</b>
      <button type="button" className="icon" aria-label={mode === 'week' ? t('Volgende week') : t('Volgende dag')} disabled={mode === 'week' ? shift(week.rows.at(-1)!.date, 1) > today : date >= today} onClick={() => (mode === 'week' ? move(shift(anchor, 7) > today ? today : shift(anchor, 7)) : (pick(shift(date, 1)), zoom(undefined)))}><ChevronRight /></button>
    </div>
    {mode === 'week' ? <>
      <Bars all label={t('Stappen')} height={120} line={goal} items={week.rows.map(r => ({ key: r.date, label: weekday(r.date), value: r.steps ?? undefined, on: r.date === date, text: r.steps == null ? '' : num(r.steps / 1000, 1), name: dayDate(r.date) + ': ' + (r.steps == null ? t('geen meting') : num(r.steps)) }))} onPick={d => { if (d <= today) { pick(d); show('day'); zoom(undefined) } }} />
      <p className="small">{t('In duizend stappen. De stippellijn is je doel van {n}. Tik op een dag voor de uren.', { n: num(goal) })} {t('Gemiddeld {n} per dag.', { n: num(mean(week.rows.map(r => (r.date < today ? r.steps : undefined)))) })}</p>
    </> : some ? <>
      <div className="stats"><div><b>{num(day.steps)}</b><small>{t('stappen')}</small></div>{day.steps ? <div><b>{num(Math.min(100, (sum.total / day.steps) * 100))}%</b><small>{t('met een uur erbij')}</small></div> : null}</div>
      <Bars label={t('Stappen')} height={110} items={hours.map((h, i) => ({ key: String(i), label: i % 6 === 0 ? String(i) : '', value: h.count || undefined, on: open === i, text: open === i ? num(h.count) : undefined, name: i + ' ' + t('u') + ': ' + (h.count == null ? t('geen meting') : num(h.count)) }))} onPick={k => zoom(open === Number(k) ? undefined : Number(k))} />
      {open != null && minutes && (hours[open].intervals.length ? <><h3>{t('Van {a} tot {b} uur, per 5 minuten', { a: open, b: open + 1 })}</h3><Bars height={70} items={minutes.map((v, i) => ({ key: String(i), label: i % 3 === 0 ? String(i * 5) : '', value: v || undefined, name: i * 5 + ' min: ' + num(v) }))} /></> : <p className="small">{t('Voor dit uur is alleen het totaal bekend.')}</p>)}
      <p className="small">{t('Garmin deelt alleen een dagtotaal. De uren komen uit je trainingen, ingelezen bestanden en de keren dat Puls bijwerkte.')}</p>
    </> : <p className="muted">{t('Voor deze dag is alleen het totaal bekend: {n} stappen.', { n: num(day.steps) })}</p>}
  </div>
}
