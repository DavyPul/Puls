import { ChevronLeft, ChevronRight, CircleHelp, Plus, RefreshCw, TriangleAlert, X } from 'lucide-react'
import { shift } from '../app/core'
import { seasonFor } from '../app/season'
import { current, forecast } from '../health/energy'
import { balance, dayLoad } from '../health/load'
import { reading } from '../health/normal'
import { recovery, verdict } from '../health/verdict'
import { Card } from './base'
import { Bars, Range, RangeHead, Track } from './charts'
import { Coach } from './coach'
import { slug, useApp } from './context'
import { Checkin } from './input'
import { Movement } from './steps'
import { at, dayDate, hour, longDate, num, span, t, weekday } from './text'
import { causeText, say, vitalColor, vitalName, vitalUnit, vitalValue } from './verdict'
import { useStatus } from './status'
import { suggestionText } from './training'

export function DateNav({ long }: { long?: boolean }) {
  const { date, today, go, route } = useApp()
  const move = (n: number) => { const next = shift(date, n); go(route.page, { date: next === today ? undefined : next, replace: true }) }
  return <div className="row" style={{ gap: 0 }}>
    <button type="button" className="icon" aria-label={t('Vorige dag')} onClick={() => move(-1)}><ChevronLeft size={20} /></button>
    {!long && <span className="strong" aria-live="polite" style={{ minWidth: 84, textAlign: 'center' }}>{dayDate(date)}</span>}
    <button type="button" className="icon" aria-label={t('Volgende dag')} disabled={date >= today} onClick={() => move(1)}><ChevronRight size={20} /></button>
  </div>
}
export function Avatar() {
  const { state, go } = useApp(), name = state.saved.pref.name
  return <button type="button" className="avatar" aria-label={t('Instellingen')} onClick={() => go('meer')}>{(name && name !== 'Athlete' ? name : 'P').trim()[0]?.toUpperCase() || 'P'}</button>
}
export function Today() {
  const app = useApp(), { book, date, today, minutes, state, puls, go, mode, metric, why } = app
  const v = verdict(book, date, { today, minutes }), words = say(v), day = book.day(date), energy = current(day) ?? (v.moment === 'night' ? current(book.day(shift(date, -1))) : undefined), low = energy != null && energy.value < 30 && (v.moment === 'before' || v.moment === 'trained')
  const scene = seasonFor(date, state.saved.pref.ui?.scene ?? 'Automatisch'), status = useStatus(), problem = !state.demo && state.problem && state.problem.kind !== 'asleep'
  const parts = recovery(book, date).parts.filter(p => p.key !== 'temp' || p.side === 'worse'), load = balance(book, date)
  const later = date === today ? forecast(book, date, minutes) : undefined
  return <div className="screen">
    {scene >= 0 && <div className="hero" aria-hidden="true" style={{ backgroundImage: `url(${mode === 'light' ? 'day' : 'evening'}-${scene}.webp)` }} />}
    <div className="top">
      <div className="grow">
        <h2 style={{ fontSize: 15 }}>{longDate(date)}</h2>
        <button type="button" className="small sub row" style={{ gap: 6, minHeight: 24, maxWidth: '100%' }} onClick={() => (state.demo ? void puls.show(false) : problem ? why('problem') : void puls.refresh('manual'))} aria-label={status.text + '. ' + (state.demo ? '' : problem ? t('Meer uitleg') : t('Vernieuwen'))}>
          <span role="status" className="cut">{status.text}</span>{state.demo ? <X size={15} /> : problem ? <TriangleAlert size={15} className="bad" /> : <RefreshCw size={14} className={status.busy ? 'spin' : ''} />}
        </button>
      </div>
      <DateNav long /><Avatar />
    </div>
    <div className="head" style={{ marginTop: 6 }}>
      {words.alert && <p className="alert"><TriangleAlert size={18} />{t('Let op')}</p>}
      <h1 style={{ whiteSpace: 'pre-line' }}>{words.title}</h1>
      <p className="lead">{words.lead} <button type="button" className="link" style={{ display: 'inline', minHeight: 0 }} onClick={() => why('verdict')}>{t('Waarom?')}</button></p>
    </div>
    <button type="button" className="track" onClick={() => go('energie', { date: date === today ? undefined : date })} aria-label={t('Body Battery') + ': ' + (energy ? num(energy.value) + ' ' + t('van 100') : t('geen meting')) + '. ' + t('Bekijk het verloop')}>
      <Track value={energy?.value} wake={energy?.wake} low={low || words.alert}>
        <span className="sub">{t('Body Battery')}</span><b>{energy ? num(energy.value) : '–'}</b>
        <small>{date < today && energy ? t('op het einde van de dag') : energy?.wake != null ? t('{n} bij het opstaan', { n: energy.wake }) : energy?.at ? t('gemeten om {time}', { time: hour(energy.at) }) : t('nog geen meting')}</small>
      </Track>
    </button>
    <div className="cards">
      <Card title={t('Herstel')} aside={v.score == null ? undefined : <><b style={{ fontSize: 21, color: v.score < 55 ? 'var(--bad)' : 'var(--text)' }}>{v.score}</b> {t('op 100')}</>}>
        <div><RangeHead />{parts.map(p => <Range key={p.key} label={vitalName(p.key)} reading={p} value={vitalValue(p.key, p.value)} unit={vitalUnit(p.key)} color={vitalColor(p.key)} onClick={() => metric(p.key)} />)}</div>
        {causeText(v) && <p className="small">{causeText(v)}</p>}
        {v.strain.level === 'high' && <p className="small">{t('Voel je je echt ziek, bel dan je huisarts. Puls stelt geen diagnose.')}</p>}
        <button type="button" className="link" onClick={() => go('herstel', { date: date === today ? undefined : date })}>{t('Bekijk je nacht')}</button>
      </Card>
      {date === today && <Checkin />}
      {dayLoad(book, date).sessions > 0 && <Card title={date === today ? t('Vandaag gedaan') : t('Die dag gedaan')}>
        <div className="list">{book.on(date).map(a => <button key={a.id} type="button" className="item" onClick={() => go('activiteit', { arg: slug(a.id) })}><span className="grow tight" style={{ gap: 0 }}><b>{a.name}</b><small>{a.clock} · {span(a.sec / 60)}{a.km ? ' · ' + num(a.km, 1) + ' km' : ''}</small></span><ChevronRight size={18} className="muted" /></button>)}</div>
      </Card>}
      <Card title={t('Trainingsbelasting')} aside={<><b style={{ color: 'var(--text)', fontSize: 15 }}>{num(load.week)}</b>{load.usual ? ', ' + t('normaal {n}', { n: num(load.usual) }) : ''}</>}>
        <Bars label={t('Trainingsbelasting')} items={load.days.map(d => ({ key: d.date, label: d.date === date ? (date === today ? t('nu') : weekday(d.date)) : weekday(d.date), value: d.value || undefined, on: d.date === date,
          text: d.date === date && date === today && v.plan.high > 0 && !d.value ? (v.plan.low ? v.plan.low + '–' : '≤ ') + v.plan.high : d.date === date && d.value ? num(d.value) : undefined,
          dashed: d.date === date && date === today && v.plan.high > d.value ? [v.plan.low, v.plan.high] : undefined, name: dayDate(d.date) + ': ' + num(d.value) }))}
          onPick={key => { const list = book.on(key); if (list.length === 1) go('activiteit', { arg: list[0].id }); else go('training') }} />
        {date === today && v.moment !== 'evening' && v.moment !== 'night' && <p className="sub">{suggestionText(v)}</p>}
        {load.estimated && <p className="small">{t('Garmin gaf niet voor elke training een belasting. Puls schatte die uit je hartslag.')}</p>}
        <button type="button" className="link" onClick={() => go('training')}>{t('Bekijk je training')}</button>
      </Card>
      {date === today && v.moment !== 'evening' && v.moment !== 'night' && (v.bed || later) && <Card title={t('Vanavond')} aside={v.bed && t('op om {time}', { time: at(v.bed.wake) })}>
        {v.bed && <div className="tight"><b style={{ fontSize: 24, lineHeight: '30px', whiteSpace: 'nowrap' }}>{at(v.bed.from)} – {at(v.bed.to)}</b><span className="sub">{t('naar bed voor {time} slaap', { time: span(v.bed.minutes) })}</span></div>}
        {later && <p className="sub">{t('Op een gewone dag heb je dan nog zo’n {n} Body Battery over.', { n: later.value })}</p>}
      </Card>}
      <Movement />
      <Card title={t('Ook gemeten')} aside={date === today ? undefined : dayDate(date)}>
        <div className="list">{(['stress', 'ox', 'temp', 'weightKg', 'floors', 'water', 'cal'] as const).filter(k => day[k] != null || k === 'weightKg').map(k => {
          const r = reading(book, date, k), last = k === 'weightKg' && day.weightKg == null ? book.data.days.findLast(d => d.weightKg && d.date <= date) : undefined
          return <button key={k} type="button" className="item" style={{ minHeight: 48 }} onClick={() => metric(k)}><span className="grow">{vitalName(k)}{last && <small> {dayDate(last.date)}</small>}</span>
            {r.side === 'worse' && <small className="bad">{t('buiten je normaal')}</small>}<b>{vitalValue(k, day[k] ?? last?.[k])}{(day[k] ?? last?.[k]) != null && <small> {vitalUnit(k)}</small>}</b><ChevronRight size={16} className="muted" /></button>
        })}</div>
        <button type="button" className="link" onClick={() => app.input('weight')}><Plus size={18} />{t('Weging toevoegen')}</button>
      </Card>
      <Coach />
      <button type="button" className="link quiet" onClick={() => why('sources')}><CircleHelp size={18} />{t('Hoe rekent Puls?')}</button>
    </div>
  </div>
}
