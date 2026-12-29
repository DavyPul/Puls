import { useMemo, useState } from 'react'
import { Bike, Dumbbell, Footprints, Plus, Search, Trophy, Waves, Zap } from 'lucide-react'
import { dt, monday, range, shift, type Activity, type Sport } from '../app/core'
import { locale } from '../app/locale'
import { sessionStats, strengthSession } from '../app/health'
import { balance, condition, dayLoad, intensity, loadOf, weeks, type Suggestion } from '../health/load'
import { bests, distances, outlook, paces, powers, threshold } from '../health/running'
import { verdict, type Verdict } from '../health/verdict'
import { clamp, total } from '../health/stats'
import { Card, Facts, Segment } from './base'
import { Bars, Line } from './charts'
import { useApp } from './context'
import { sportName } from './input'
import { dayDate, fullDate, month, num, shortDate, span, t, timed } from './text'

export function SportIcon({ sport, size = 20 }: { sport: Sport; size?: number }) {
  const Icon = { Fietsen: Bike, Hardlopen: Zap, Wandelen: Footprints, Kracht: Dumbbell, Zwemmen: Waves, Overig: Trophy }[sport]
  return sport === 'Hardlopen' ? <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 17h13.5c2.6 0 4.5-.6 4.5-2.4 0-1.6-1.5-2.3-3.6-2.8L13 10.6 9.5 6 7.6 7.4C6.3 8.300 4.700 8.200 3 7.500V17Z" /><path d="M3 20h18M12.500 10.600 11 12M15 11.300 13.800 12.600" /></svg> : <Icon size={size} aria-hidden="true" />
}
const verb = (s: Sport) => ({ Hardlopen: t('lopen'), Fietsen: t('fietsen'), Wandelen: t('wandelen'), Kracht: t('krachttraining'), Zwemmen: t('zwemmen'), Overig: t('sporten') })[s]
const sports = (list: Suggestion[]) => list.slice(0, 2).map(s => (s.low ? t('{a} tot {b} min {sport}', { a: s.low, b: s.high, sport: verb(s.sport) }) : t('tot {b} min {sport}', { b: s.high, sport: verb(s.sport) }))).join(' ' + t('of') + ' ')
export function suggestionText(v: Verdict) {
  const p = v.plan
  if (v.moment === 'trained') return p.high > p.done ? t('Goed bezig. Meer hoeft vandaag niet.') : t('Je zit aan wat vandaag bij je week past.')
  if (v.state === 'rest') return t('Vandaag past er geen training bij. Een rustige wandeling mag.')
  if (p.basis === 'none') return t('Na een paar trainingen berekent Puls hier wat vandaag past.')
  if (p.full) return t('Je laatste zes dagen vullen je week al. Een rustdag past het best.')
  const what = sports(p.sports)
  return what ? (v.state === 'easy' ? t('Vandaag past rustig {what}.', { what }) : t('Vandaag past {what}.', { what })) : t('Vandaag past een belasting tot {b}.', { b: p.high })
}
export const pace = (a: Activity) => (a.km && a.sec ? a.sec / a.km : undefined)
export function describe(a: Activity) {
  const bits = [dayDate(a.date)]
  if (a.sport === 'Kracht') { bits.push(span(a.sec / 60)); const { sets } = sessionStats(a); if (sets) bits.push(t('{n} set|{n} sets', { n: sets })) }
  else {
    if (a.km) bits.push(num(a.km, 1) + ' km')
    else bits.push(span(a.sec / 60))
    if (a.km && (a.sport === 'Hardlopen' || a.sport === 'Wandelen')) bits.push(timed(pace(a)) + '/km')
    else if (a.km) bits.push(num((a.km / a.sec) * 3600, 1) + ' km/' + t('u'))
  }
  return bits.join(', ')
}
export function ActivityRow({ activity: a, top }: { activity: Activity; top: number }) {
  const { book, go } = useApp(), load = loadOf(book, a)
  return <button type="button" className="item" onClick={() => go('activiteit', { arg: a.id })}>
    <span className="mark"><SportIcon sport={a.sport} /></span>
    <span className="grow tight" style={{ gap: 0 }}><b className="cut">{a.name}</b><small className="cut">{describe(a)}</small></span>
    <span style={{ display: 'grid', justifyItems: 'end', gap: 5 }}><b aria-label={t('belasting {n}', { n: num(load.value) })}>{num(load.value)}</b><span className="meter"><i style={{ width: Math.min(100, (load.value / Math.max(1, top)) * 100) + '%', opacity: load.source === 'garmin' ? 1 : .55 }} /></span></span>
  </button>
}
type View = 'lijst' | 'kalender' | 'records' | 'kracht'
export function Training() {
  const { book, today, data, route, go, input, state } = useApp(), view = (route.arg ?? 'lijst') as View
  const b = balance(book, today), list = weeks(book, today, clamp(Math.ceil((dt(today).getTime() - dt(data.acts.at(-1)?.date ?? today).getTime()) / 6048e5), 4, 12), true), v = verdict(book, today), mix = intensity(book, today), fit = condition(book, today, 84)
  const title = b.side === 'unknown' ? t('Je week telt voor {n}.', { n: num(b.week) }) : b.side === 'high' ? t('Je traint meer dan normaal.') : b.side === 'low' ? t('Je traint minder dan normaal.') : t('Je traint zoals gewoonlijk.')
  const diff = b.ratio == null ? 0 : Math.round((b.ratio - 1) * 100)
  const lead = b.usual == null ? t('Na drie volle weken vergelijkt Puls met je gewone week.') : t('De laatste 7 dagen tellen voor {n}.', { n: num(b.week) }) + ' ' + (Math.abs(diff) < 3 ? t('Dat is precies je gewone week.') : diff > 0 ? t('Dat is {n}% meer dan je gewone week.', { n: diff }) : t('Dat is {n}% minder dan je gewone week.', { n: -diff }))
  return <div className="screen">
    <div className="top"><h2 className="grow">{t('Training')}</h2><button type="button" className="icon" aria-label={t('Training toevoegen')} onClick={() => input('activity')}><Plus size={22} /></button></div>
    <div className="head"><h1>{title}</h1><p className="lead">{lead}</p></div>
    <div className="cards">
      <Card title={t('Belasting per week')} aside={b.usual ? <><i aria-hidden="true" style={{ display: 'inline-block', width: 18, verticalAlign: 'middle', borderTop: '1.5px dashed var(--sub)', marginRight: 6 }} />{t('normaal {n}', { n: num(b.usual) })}</> : undefined}>
        <Bars label={t('Belasting per week')} height={92} dim="var(--train-dim)" line={b.usual} items={list.map((w, i) => ({ key: w.from, label: w.now ? t('nu') : i % 3 === 0 ? shortDate(w.from) : '', value: w.load || undefined, on: w.now, text: w.now ? num(w.load) : undefined, name: shortDate(w.from) + ': ' + num(w.load) }))} />
        <Facts rows={[[t('Vandaag past'), v.plan.high ? (v.plan.low ? v.plan.low + '–' : '≤ ') + v.plan.high : t('rust')], b.streak >= 3 && [t('Dagen op rij getraind'), b.streak], b.monotony != null && [t('Afwisseling'), b.monotony >= 2 ? t('weinig') : b.monotony >= 1.5 ? t('matig') : t('goed')]]} />
        {b.monotony != null && b.monotony >= 2 && <p className="small">{t('Je dagen lijken sterk op elkaar. Wissel zware en rustige dagen af.')}</p>}
        <p className="small">{suggestionText(v)}</p>
      </Card>
      {state.saved.pref.goal && <Goal />}
      <Card className="wide">
        <Segment label={t('Weergave')} value={view} onChange={id => go('training', { arg: id === 'lijst' ? undefined : id, replace: true })} options={[{ id: 'lijst', label: t('Lijst') }, { id: 'kalender', label: t('Kalender') }, { id: 'records', label: t('Records') }, { id: 'kracht', label: t('Kracht') }]} />
        {view === 'kalender' ? <Calendar /> : view === 'records' ? <Records /> : view === 'kracht' ? <Strength /> : <Sessions acts={data.acts} />}
      </Card>
      {mix.low != null && <Card title={t('Rustig en hard')} aside={t('laatste 4 weken')}>
        <div aria-hidden="true" style={{ display: 'flex', gap: 2, height: 16, borderRadius: 8, overflow: 'hidden' }}>{([[mix.low, 'var(--z2)'], [mix.mid, 'var(--z3)'], [mix.high, 'var(--z5)']] as const).map(([f, c], i) => (f ? <i key={i} style={{ flex: f, background: c }} /> : null))}</div>
        <div className="stats" style={{ gridTemplateColumns: 'repeat(3,1fr)' }}>{([[mix.low, t('rustig, zone 1–2')], [mix.mid, t('matig, zone 3')], [mix.high, t('hard, zone 4–5')]] as const).map(([f, l]) => <div key={l}><b>{num((f ?? 0) * 100)}%</b><small>{l}</small></div>)}</div>
        <p className="small">{(mix.low ?? 0) >= 0.75 ? t('Ruim driekwart rustig: zo trainen de meeste duursporters.') : t('Veel duursporters houden 75 tot 80% rustig. Jij zit daar nu onder.')} {mix.known < mix.sessions ? t('Op basis van {a} van {b} trainingen.', { a: mix.known, b: mix.sessions }) : ''}</p>
      </Card>}
      {fit.points.length > 13 && <Card title={t('Conditie en vermoeidheid')} aside={fit.early ? t('in opbouw') : t('12 weken')}>
        <Line height={180} color="var(--train)" format={x => num(x)} label={t('Conditie en vermoeidheid')} points={fit.points.map(p => ({ label: dayDate(p.date), value: p.fitness }))} ticks={[0, Math.floor(fit.points.length / 2), fit.points.length - 1].map(i => ({ i, text: i === fit.points.length - 1 ? t('nu') : shortDate(fit.points[i].date) }))}
          second={{ values: fit.points.map(p => p.fatigue), color: 'var(--grey)', name: t('vermoeidheid'), own: t('conditie') }} />
        <p className="small">{t('Conditie volgt je belasting over zes weken, vermoeidheid over één week. Ligt vermoeidheid lang ver boven conditie, dan bouw je te snel op.')}</p>
      </Card>}
      {!state.saved.pref.goal && <Goal />}
    </div>
  </div>
}
function Sessions({ acts }: { acts: Activity[] }) {
  const { book } = useApp(), [sport, pick] = useState<Sport | 'alles'>('alles'), [count, more] = useState(8), [query, find] = useState(''), [search, open] = useState(false)
  const kinds = useMemo(() => { const n = new Map<Sport, number>(); for (const a of acts.slice(0, 400)) n.set(a.sport, (n.get(a.sport) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1]).map(x => x[0]) }, [acts])
  const words = query.trim().toLowerCase(), shown = acts.filter(a => (sport === 'alles' || a.sport === sport) && (!words || (a.name + ' ' + (a.place ?? '') + ' ' + (a.note ?? '') + ' ' + a.date).toLowerCase().includes(words)))
  const top = Math.max(1, ...shown.slice(0, 60).map(a => loadOf(book, a).value))
  if (!acts.length) return <p className="muted">{t('Nog geen trainingen.')}</p>
  return <>
    <div className="row"><div className="scroll grow" style={{ margin: 0, padding: 0 }} role="group" aria-label={t('Sport')}>{(['alles', ...kinds] as const).map(k => <button key={k} type="button" className="chip" aria-pressed={sport === k} onClick={() => { pick(k); more(8) }}>{k === 'alles' ? t('Alles') : sportName(k)}</button>)}</div>
      <button type="button" className="icon" aria-label={t('Zoeken')} aria-expanded={search} onClick={() => { open(!search); find('') }}><Search size={20} /></button></div>
    {search && <input autoFocus type="search" aria-label={t('Zoek op naam, plaats of datum')} placeholder={t('Zoek op naam, plaats of datum')} value={query} onChange={e => find(e.target.value)} style={{ minHeight: 48, borderRadius: 12, border: '1px solid var(--band)', background: 'var(--bg)', padding: '0 14px', width: '100%', fontSize: 16 }} />}
    <div className="list">{shown.slice(0, count).map(a => <ActivityRow key={a.id} activity={a} top={top} />)}</div>
    {!shown.length && <p className="muted">{t('Niets gevonden.')}</p>}
    {shown.length > count && <button type="button" className="btn" onClick={() => more(count + 30)}>{t('Toon meer, nog {n}', { n: shown.length - count })}</button>}
  </>
}
function Calendar() {
  const { book, today, go, mode } = useApp(), [anchor, move] = useState(today.slice(0, 7) + '-01'), [picked, pick] = useState<string>()
  const start = monday(anchor), last = shift(shift(anchor, 31).slice(0, 7) + '-01', -1), days = range(shift(monday(last), 6), Math.round((Date.parse(shift(monday(last), 6)) - Date.parse(start)) / 864e5) + 1)
  // Four steps, so the number stays readable on every one of them.
  const shade = (part: number) => { const step = Math.min(3, Math.floor(part * 4)); return { background: `color-mix(in srgb,var(--train) ${[22, 40, 62, 82][step]}%,var(--bg))`, color: mode === 'dark' && step > 1 ? '#0a111f' : 'var(--text)' } }
  const loads = days.map(d => dayLoad(book, d)), top = Math.max(1, ...loads.map(l => l.value)), inside = book.sessions(anchor, last), chosen = picked ? book.on(picked) : []
  return <>
    <div className="row" style={{ justifyContent: 'space-between' }}><button type="button" className="btn" onClick={() => move(shift(anchor, -1).slice(0, 7) + '-01')} aria-label={t('Vorige maand')}>‹</button><b>{month(anchor)}</b><button type="button" className="btn" disabled={last >= today} onClick={() => move(shift(last, 1))} aria-label={t('Volgende maand')}>›</button></div>
    <div className="days">{range(shift(start, 6), 7).map(d => <span key={d}>{new Date(d + 'T12:00').toLocaleDateString(locale, { weekday: 'narrow' })}</span>)}
      {days.map((d, i) => d < anchor || d > last ? <i key={d} /> : loads[i].sessions ? <button key={d} type="button" aria-label={dayDate(d) + ', ' + t('belasting {n}', { n: num(loads[i].value) })} aria-pressed={picked === d} onClick={() => { const list = book.on(d); if (list.length === 1) go('activiteit', { arg: list[0].id }); else pick(d) }}
        style={{ ...shade(loads[i].value / top), fontWeight: 600, outline: d === today ? '2px solid var(--text)' : undefined }}>{Number(d.slice(8))}</button> : <i key={d} style={{ outline: d === today ? '2px solid var(--text)' : undefined }}>{Number(d.slice(8))}</i>)}</div>
    {chosen.length > 0 && <div className="list">{chosen.map(a => <ActivityRow key={a.id} activity={a} top={top} />)}</div>}
    <div className="stats" style={{ gridTemplateColumns: '1fr 1fr' }}><div><b>{inside.length}</b><small>{t('trainingen')}</small></div><div><b>{span(total(inside.map(a => a.sec)) / 60)}</b><small>{t('in beweging')}</small></div><div><b>{num(total(inside.map(a => a.km)))}</b><span className="unit"> km</span><small>{t('afstand')}</small></div><div><b>{num(total(inside.map(a => a.climb)))}</b><span className="unit"> m</span><small>{t('omhoog')}</small></div></div>
  </>
}
const distanceName = (k: string) => ({ 1: '1 km', 5: '5 km', 10: '10 km', 21: t('halve marathon'), 42: t('marathon') })[k] ?? k
function Records() {
  const { book, today, go } = useApp(), year = shift(today, -364), all = bests(book, '1990-01-01', today), now = new Map(bests(book, year, today).map(b => [b.key, b]))
  const watts = powers(book, '1990-01-01', today), ftp = threshold(book, today), longest = (s: Sport) => book.data.acts.filter(a => a.sport === s && a.km).reduce<Activity | undefined>((a, b) => (!a || b.km! > a.km! ? b : a), undefined)
  const far = (['Hardlopen', 'Fietsen', 'Wandelen', 'Zwemmen'] as const).flatMap(s => { const a = longest(s); return a ? [a] : [] })
  if (!all.length && !watts.length && !far.length) return <p className="muted">{t('Je records verschijnen na je eerste trainingen met afstand.')}</p>
  return <>
    {all.length > 0 && <><h3>{t('Snelste lopen')}</h3><div className="list">{all.map(b => <button key={b.key} type="button" className="item" style={{ minHeight: 50 }} onClick={() => go('activiteit', { arg: b.activity.id })}><span className="grow tight" style={{ gap: 0 }}><b>{distanceName(b.key)}</b><small>{fullDate(b.activity.date)}</small></span><span className="right tight" style={{ gap: 0 }}><b>{timed(b.sec)}</b><small>{timed(b.sec / distances[b.key])}/km{now.get(b.key) && now.get(b.key)!.sec > b.sec ? ' · ' + t('dit jaar {time}', { time: timed(now.get(b.key)!.sec) }) : ''}</small></span></button>)}</div></>}
    {watts.length > 0 && <><h3>{t('Beste vermogen op de fiets')}</h3><div className="list">{watts.map(p => <button key={p.key} type="button" className="item" style={{ minHeight: 46 }} onClick={() => go('activiteit', { arg: p.activity.id })}><span className="grow">{Number(p.key) < 60 ? p.key + ' s' : span(Number(p.key) / 60)}<small> {dayDate(p.activity.date)}</small></span><b>{num(p.watts)} W</b></button>)}</div>{ftp && <p className="small">{ftp.source === 'own' ? t('Je drempelvermogen staat op {n} W.', { n: ftp.watts }) : t('Geschat drempelvermogen: {n} W, 95% van je beste 20 minuten in drie maanden.', { n: ftp.watts })}</p>}</>}
    <h3>{t('Verste')}</h3><div className="list">{far.map(a => <button key={a.id} type="button" className="item" style={{ minHeight: 46 }} onClick={() => go('activiteit', { arg: a.id })}><span className="grow">{sportName(a.sport)}<small> {dayDate(a.date)}</small></span><b>{num(a.km, 1)} km</b></button>)}</div>
  </>
}
// Epley's rule estimates one maximal repetition from a set you did complete.
const oneRep = (kg?: number, reps?: number) => (kg && reps && reps > 0 && reps <= 12 ? kg * (1 + (reps === 1 ? 0 : reps / 30)) : undefined)
function Strength() {
  const { book, data, today, go } = useApp(), list = data.acts.filter(strengthSession), recent = list.filter(a => a.date > shift(today, -28))
  if (!list.length) return <p className="muted">{t('Nog geen krachttraining. Twee keer per week helpt je spieren en botten.')}</p>
  const moves = new Map<string, { best: number; now: number; last: string; sets: number }>()
  for (const a of list) for (const l of sessionStats(a).rows) {
    if (!l.name || l.name === 'Onbekend') continue
    const m = moves.get(l.name) ?? { best: 0, now: 0, last: '', sets: 0 }, one = oneRep(l.kg, l.reps) ?? 0
    m.best = Math.max(m.best, one)
    if (a.date > shift(today, -42)) m.now = Math.max(m.now, one)
    if (a.date > m.last) m.last = a.date
    m.sets++
    moves.set(l.name, m)
  }
  const volume = (a: Activity) => total(sessionStats(a).rows.map(l => (l.kg ?? 0) * (l.reps ?? 0))), top = Math.max(1, ...list.slice(0, 20).map(a => loadOf(book, a).value))
  const sets = total(recent.map(a => sessionStats(a).sets)), lifted = total(recent.map(volume))
  return <>
    <div className="stats"><div><b>{new Set(recent.map(a => a.date)).size}</b><small>{t('dagen in 4 weken')}</small></div>{sets > 0 && <div><b>{num(sets)}</b><small>{t('sets')}</small></div>}{lifted > 0 && <div><b>{num(lifted / 1000, 1)}</b><span className="unit"> ton</span><small>{t('getild')}</small></div>}</div>
    {moves.size > 0 && <><h3>{t('Oefeningen')}</h3><table><thead><tr><th>{t('Oefening')}</th><th>{t('Nu')}</th><th>{t('Beste')}</th></tr></thead><tbody>{[...moves].sort((a, b) => b[1].last.localeCompare(a[1].last) || b[1].sets - a[1].sets).slice(0, 12).map(([name, m]) => <tr key={name}><td>{name}</td><td>{m.now ? num(m.now) + ' kg' : '–'}</td><td>{m.best ? num(m.best) + ' kg' : '–'}</td></tr>)}</tbody></table><p className="small">{t('Geschat gewicht voor één herhaling, uit sets tot 12 keer. Nu is de laatste zes weken.')}</p></>}
    <h3>{t('Laatste krachttrainingen')}</h3><div className="list">{list.slice(0, 6).map(a => <ActivityRow key={a.id} activity={a} top={top} />)}</div>
    {recent.length > 0 && <button type="button" className="link" onClick={() => go('activiteit', { arg: recent[0].id })}>{t('Sets aanvullen bij je laatste training')}</button>}
  </>
}
const goalName = (km: number) => (Math.abs(km - 21.0975) < 0.2 ? t('Halve marathon') : Math.abs(km - 42.195) < 0.3 ? t('Marathon') : num(km, km % 1 ? 1 : 0) + ' km')
export function Goal() {
  const { book, today, state, go } = useApp(), goal = state.saved.pref.goal
  const runs = book.sessions(shift(today, -90), today).some(a => a.sport === 'Hardlopen')
  if (!goal) return runs ? <Card title={t('Een doel om naartoe te werken')}><p className="sub">{t('Stel een afstand en een tijd in. Puls volgt dan hoe dicht je erbij zit.')}</p><button type="button" className="btn" onClick={() => go('meer', { arg: 'doelen' })}>{t('Doel instellen')}</button></Card> : null
  const o = outlook(book, today, goal), p = o.level ? paces(o.level) : undefined
  const title = t('{name} in {time}', { name: goalName(goal.km), time: timed(goal.sec) })
  // Position between a pace 40% slower than the goal and the goal itself.
  const place = o.gap == null ? 0 : Math.max(0.03, Math.min(1, 1 - o.gap / (o.pace * 0.4)))
  return <Card title={title} aside={<button type="button" className="good strong" style={{ minHeight: 24 }} onClick={() => go('meer', { arg: 'doelen' })}>{t('Aanpassen')}</button>}>
    {o.time == null ? <p className="sub">{t('Loop eens 5 km of meer in een stevig tempo. Dan schat Puls je tijd.')}</p> : <>
      <div style={{ position: 'relative', height: 62 }} role="img" aria-label={t('Nu {a} per km, doel {b} per km', { a: timed(o.time / goal.km), b: timed(o.pace) })}>
        <b style={{ position: 'absolute', left: Math.min(78, place * 88) + '%', transform: 'translateX(-30%)', top: 0 }}>{timed(o.time / goal.km)}</b>{place < 0.72 && <b style={{ position: 'absolute', left: '88%', transform: 'translateX(-50%)', top: 0 }}>{timed(o.pace)}</b>}
        <span style={{ position: 'absolute', top: 26, left: 0, right: 0, height: 12, borderRadius: 6, background: 'var(--raised)' }}><i style={{ position: 'absolute', inset: '0 auto 0 0', width: place * 88 + '%', background: 'var(--train)', borderRadius: 6 }} /><i style={{ position: 'absolute', left: place * 88 + '%', top: -4, width: 20, height: 20, marginLeft: -10, borderRadius: 10, background: 'var(--train)', border: '4px solid var(--card)' }} /><i style={{ position: 'absolute', left: '88%', top: -6, width: 3, height: 24, background: 'var(--text)' }} /></span>
        <small style={{ position: 'absolute', bottom: 0, left: 0 }}>{t('jij nu, per km')}</small><small style={{ position: 'absolute', bottom: 0, right: 0 }}>{t('doel per km')}</small>
      </div>
      <p className="sub">{o.gap! <= 0 ? t('Je bent er klaar voor: Puls schat je nu op {time}.', { time: timed(o.time) }) : t('Puls schat je nu tussen {a} en {b}. Nog {n} seconden per kilometer te winnen.', { a: timed(o.low), b: timed(o.high), n: num(o.gap) })} {o.basis === 'run' ? t('Uit je {km} in {time} op {date}.', { km: distanceName(o.best!.key), time: timed(o.best!.sec), date: shortDate(o.best!.activity.date) }) : t('Uit je VO₂max van {n}.', { n: num(o.oxygen, 1) })}</p>
      <Facts rows={[o.days != null && o.days >= 0 && [t('Nog'), t('{n} dag|{n} dagen', { n: o.days })], [t('Lopen per week'), num(o.weekly, 1) + ' km'], o.longest > 0 && [t('Langste loop in 30 dagen'), num(o.longest, 1) + ' km'], o.next != null && [t('Volgende lange loop, hooguit'), num(o.next, 1) + ' km'],
        p && [t('Rustig tempo'), timed(p.easy[1]) + '–' + timed(p.easy[0]) + '/km'], p && [t('Drempeltempo'), timed(p.threshold) + '/km'], p && [t('Intervaltempo'), timed(p.interval) + '/km']]} />
      <p className="small">{t('Eén loop die veel verder gaat dan je langste van de laatste maand verhoogt de kans op een blessure. Blijf bij 10% meer.')}</p>
    </>}
  </Card>
}
