import { useMemo, useState } from 'react'
import { FileText } from 'lucide-react'
import { dt, monday, shift } from '../app/core'
import { locale } from '../app/locale'
import { strengthSession } from '../app/health'
import { findings, least, progress, type Finding, type Outcome, type Question } from '../health/habits'
import { condition, dayLoad, weeks } from '../health/load'
import { direction, measured, type Vital } from '../health/normal'
import { efficiency } from '../health/running'
import { mean, real, total } from '../health/stats'
import { slept } from '../health/sleep'
import { trend, weight } from '../health/trends'
import { recovery } from '../health/verdict'
import { Card, Facts, More, Segment } from './base'
import { Line, Spark, type LinePoint } from './charts'
import { CopyButton } from './coach'
import { useApp } from './context'
import { habitName } from './input'
import { StepsDetail } from './steps'
import { dayDate, fullDate, num, shortDate, signed, span, t } from './text'
import { vitalColor, vitalName, vitalUnit, vitalValue } from './verdict'

const spans = { '28': 28, '84': 84, '182': 182, '364': 364 } as const
type Span = keyof typeof spans
const ticksFor = (dates: string[]) => {
  const n = dates.length
  if (n < 2) return []
  if (n <= 40) return [0, 7, 14, 21].filter(i => i < n - 4).map(i => ({ i, text: shortDate(dates[i]) })).concat({ i: n - 1, text: t('nu') })
  const firsts = dates.flatMap((d, i) => (d.endsWith('-01') ? [i] : [])), every = Math.ceil(firsts.length / 5)
  return firsts.filter((_, i) => i % every === 0).map(i => ({ i, text: dt(dates[i]).toLocaleDateString(locale, { month: 'short' }).replace('.', '') }))
}
// Today's steps and minutes are still counting, so their line ends yesterday.
const counting: Vital[] = ['steps', 'active', 'moderate', 'vigorous', 'cal', 'totalCal', 'floors', 'distanceDay']
const until = (k: Vital, date: string, today: string) => (date === today && counting.includes(k) ? shift(date, -1) : date)
export function MetricChart({ metric, end, days, height }: { metric: Vital; end: string; days: number; height?: number }) {
  const { book, today } = useApp(), x = trend(book, metric, until(metric, end, today), days)
  const points: LinePoint[] = x.points.map(p => ({ label: dayDate(p.date), value: p.value, raw: p.raw }))
  return <Line height={height} points={points} band={x.band && metric !== 'steps' ? { low: x.band.low, high: x.band.high } : undefined} color={vitalColor(metric)} format={v => vitalValue(metric, v)} label={vitalName(metric) + ', ' + t('gemiddelde van 7 dagen')} ticks={ticksFor(x.points.map(p => p.date))} />
}
export function changeText(metric: Vital, x: ReturnType<typeof trend>): { text: string; tone: string } {
  if (x.change == null) return { text: t('nog geen vergelijking'), tone: 'muted' }
  if (!x.clear) return { text: t('stabiel'), tone: 'muted' }
  const size = ['sleep', 'deep', 'rem', 'light', 'awake'].includes(metric) ? (x.change > 0 ? '+' : '−') + span(x.change) : signed(x.change, ['breath', 'temp', 'weightKg', 'fatPercent', 'vo2General', 'vo2', 'muscleKg'].includes(metric) ? 1 : 0)
  return { text: size, tone: x.good == null ? 'sub' : x.good ? 'good' : 'bad' }
}
const groups = (): [string, Vital[]][] => [[t('Hart en ademhaling'), ['hrv', 'rest', 'breath', 'ox', 'temp']], [t('Slaap'), ['sleep', 'score', 'deep', 'rem', 'sleepStress']], [t('Overdag'), ['wakeBattery', 'stress', 'steps', 'active']], [t('Lichaam en conditie'), ['vo2General', 'weightKg', 'fatPercent']]]
const shown = (): Vital[] => groups().flatMap(g => g[1])
export function Trends() {
  const { book, today, route, go, metric } = useApp(), [period, choose] = useState<Span>('84'), days = spans[period], key = (shown().find(k => k === route.arg) ?? 'hrv') as Vital
  const main = trend(book, key, until(key, today, today), days), unit = vitalUnit(key)
  const others = useMemo(() => new Map(shown().map(k => [k, trend(book, k, until(k, today, today), days)] as const).filter(o => o[1].n >= 2)), [book, today, days])
  const shownMean = vitalValue(key, main.mean) + (unit ? ' ' + unit : '')
  const title = main.change == null ? t('Gemiddeld {v}.', { v: shownMean }) : !main.clear ? t('{name} blijft stabiel.', { name: vitalName(key) }) : main.change > 0 ? t('{name} stijgt.', { name: vitalName(key) }) : t('{name} daalt.', { name: vitalName(key) })
  const good = main.clear && main.good != null ? (main.good ? t('Dat is de goede kant op.') : t('Hou dit in het oog.')) : ''
  return <div className="screen">
    <div className="top"><h2 className="grow">{t('Trends')}</h2></div>
    <Segment label={t('Periode')} value={period} onChange={choose} options={[{ id: '28', label: t('4 weken') }, { id: '84', label: t('12 weken') }, { id: '182', label: t('6 mnd') }, { id: '364', label: t('1 jaar') }]} />
    <div className="head" style={{ marginTop: 18 }}><h1>{main.n < 2 ? t('Nog te weinig metingen.') : title}</h1><p className="lead">{main.mean == null ? t('Kies hieronder een andere meting.') : main.change == null ? t('Er is nog geen periode ervoor om mee te vergelijken.') : t('Gemiddeld {v} in deze periode.', { v: shownMean }) + (main.previous != null ? ' ' + t('Daarvoor was dat {v}.', { v: vitalValue(key, main.previous) + (unit ? ' ' + unit : '') }) : '') + (good ? ' ' + good : '')}</p></div>
    <div className="cards">
      <Card title={vitalName(key)} aside={t('gemiddelde van 7 dagen')}>
        <MetricChart metric={key} end={today} days={days} />
        {main.band && key !== 'steps' && <p className="small">{t('De band is jouw normaal. Stipjes zijn losse dagen.')}</p>}
        <button type="button" className="link" onClick={() => metric(key)}>{t('Meer over {name}', { name: vitalName(key) })}</button>
      </Card>
      <Card title={t('Andere metingen')} aside={t('tik om te bekijken')}>
        {groups().map(([name, keys]) => { const list = keys.filter(k => k !== key && others.has(k)); return list.length ? <div key={name}><h3 className="small muted" style={{ fontWeight: 500 }}>{name}</h3>
          <div className="list">{list.map(k => { const x = others.get(k)!, c = changeText(k, x); return <button key={k} type="button" className="item" style={{ minHeight: 54 }} onClick={() => { go('trends', { arg: k, replace: true }); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>
            <span className="grow tight" style={{ gap: 0 }}><span>{vitalName(k)}</span><small className={c.tone}>{c.text}</small></span><Spark values={x.points.map(p => p.value)} color={vitalColor(k)} band={x.band && k !== 'steps' ? x.band : undefined} /><b style={{ minWidth: 66, textAlign: 'right' }}>{vitalValue(k, x.mean)}<small> {vitalUnit(k)}</small></b></button> })}</div></div> : null })}
      </Card>
      <Works />
      <Fitness days={days} />
      <Body days={days} />
      <WeekReport />
    </div>
  </div>
}
const questionName = (q: Question) => ({ late: t('Laat sporten'), heavy: t('Een zware dag'), long: t('Langer dan 90 minuten sporten'), early: t('Vroeger naar bed'), active: t('Veel stappen'), tense: t('Een dag met veel stress'), gymLate: t('Kracht na 18 uur') } as Record<string, string>)[q] ?? habitName(q as Parameters<typeof habitName>[0])
export function findingText(f: Finding) {
  const amount = f.outcome === 'sleep' ? span(f.effect) : num(Math.abs(f.effect), f.outcome === 'rest' ? 1 : 0), up = f.effect > 0
  const text: Record<Outcome, string> = {
    hrv: up ? t('je HRV ligt {n} ms hoger', { n: amount }) : t('je HRV ligt {n} ms lager', { n: amount }), rest: up ? t('je rusthartslag ligt {n} hoger', { n: amount }) : t('je rusthartslag ligt {n} lager', { n: amount }),
    sleep: up ? t('je slaapt {n} langer', { n: amount }) : t('je slaapt {n} korter', { n: amount }), wakeBattery: up ? t('je staat op met {n} punten meer', { n: amount }) : t('je staat op met {n} punten minder', { n: amount }),
  }
  return text[f.outcome]
}
function Works() {
  const { book, today, input } = useApp(), all = findings(book, today), clear = all.filter(f => f.strength !== 'none').slice(0, 8), left = progress(book, today).filter(p => p.yes > 0 && p.left > 0).slice(0, 3)
  return <Card title={t('Wat werkt voor jou')} aside={t('de nacht erna')}>
    {clear.length ? <div className="list">{clear.map(f => <div key={f.question + f.outcome} className="item" style={{ minHeight: 54 }}><span className="grow tight" style={{ gap: 0 }}><b>{questionName(f.question)}</b><span className="sub">{findingText(f)}</span><small>{f.strength === 'clear' ? t('duidelijk') : t('mogelijk')}, {t('{a} nachten met, {b} zonder', { a: f.yes, b: f.no })}</small></span><i aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 5, background: (f.effect > 0 ? 1 : -1) * direction(f.outcome) > 0 ? 'var(--energy)' : 'var(--bad)' }} /></div>)}</div>
      : <p className="sub">{all.length ? t('Tot nu toe zit er geen duidelijk verband in je nachten. Dat is ook een antwoord.') : t('Vul een paar weken je dagboek in. Puls vergelijkt dan je nachten met en zonder alcohol, laat eten, sauna en meer.')}</p>}
    {left.length > 0 && <p className="small">{t('Nog nodig:')} {left.map(p => habitName(p.key) + ' (' + Math.max(0, least - p.yes) + '+' + Math.max(0, least - p.no) + ')').join(', ')}</p>}
    <p className="small">{t('Een verband is geen bewijs. Puls houdt rekening met toeval bij veel vergelijkingen tegelijk.')}</p>
    <button type="button" className="link" onClick={() => input('habits')}>{t('Dagboek invullen')}</button>
  </Card>
}
function Fitness({ days }: { days: number }) {
  const { book, today, metric } = useApp(), last = book.data.days.findLast(d => d.vo2General), bike = book.data.days.findLast(d => d.vo2), age = book.data.days.findLast(d => d.fitnessAge ?? d.recordedAge), fit = condition(book, today, days), eff = efficiency(book, today, days)
  const half = Math.floor(eff.length / 2), gain = eff.length >= 8 ? (mean(eff.slice(half).map(e => e.value))! / mean(eff.slice(0, half).map(e => e.value))! - 1) * 100 : undefined, now = fit.points.at(-1), then = fit.points[0]
  if (!last && !bike && !age && !now) return null
  return <Card title={t('Conditie')}>
    <div className="stats">{last && <button type="button" onClick={() => metric('vo2General')}><b>{num(last.vo2General, 1)}</b><small>{t('VO₂max')}, {shortDate(last.date)}</small></button>}{bike && <button type="button" onClick={() => metric('vo2')}><b>{num(bike.vo2, 1)}</b><small>{t('VO₂max fietsen')}</small></button>}{age && <div><b>{num(age.fitnessAge ?? age.recordedAge, 1)}</b><small>{t('fitnessleeftijd')}</small></div>}</div>
    <Facts rows={[now && !fit.early && [t('Opgebouwde conditie'), num(now.fitness) + (then ? ' (' + signed(now.fitness - then.fitness) + ')' : '')], gain != null && [t('Meters per hartslag bij lopen'), signed(gain, 1) + '%'], age?.ageGoal != null && [t('Haalbare fitnessleeftijd'), num(age.ageGoal, 1)]]} />
    {gain != null && <p className="small">{t('Meer meters per hartslag betekent dat je efficiënter loopt.')}</p>}
  </Card>
}
function Body({ days }: { days: number }) {
  const { book, today, input } = useApp(), w = weight(book, today, days), last = w.latest, day = book.data.days.findLast(d => d.fatPercent)
  return <Card title={t('Gewicht')} aside={last ? <><b style={{ color: 'var(--text)', fontSize: 15 }}>{num(last.kg, 1)}</b> kg</> : undefined}>
    {w.points.length >= 2 && <Line height={150} color="var(--heart)" format={v => num(v, 1)} label={t('Gewicht')} points={w.points.map(p => ({ label: dayDate(p.date), value: p.trend, raw: p.kg }))} ticks={[0, w.points.length - 1].map(i => ({ i, text: shortDate(w.points[i].date) }))} />}
    <Facts rows={[w.perWeek != null && [t('Per week'), Math.abs(w.perWeek) < 0.05 ? t('stabiel') : signed(w.perWeek, 2) + ' kg'], day?.fatPercent != null && [t('Vetpercentage'), num(day.fatPercent, 1) + '%']]} />
    {!last && <p className="sub">{t('Weeg je af en toe op hetzelfde moment. Puls kijkt naar de lijn, niet naar één dag.')}</p>}
    <button type="button" className="link" onClick={() => input('weight')}>{t('Weging toevoegen')}</button>
  </Card>
}
// The last complete week next to the one before.
export function weekReport(book: ReturnType<typeof useApp>['book'], today: string) {
  const end = shift(monday(today), -1), from = shift(end, -6), now = book.span(end, 7), before = book.span(shift(end, -7), 7), list = book.sessions(from, end), [older, last] = weeks(book, end, 2)
  const avg = (days: typeof now, k: Vital) => mean(days.map(d => measured(d, k))), score = (days: typeof now) => mean(days.map(d => recovery(book, d.date).score))
  return { from, end, list, last, older, strength: new Set(list.filter(strengthSession).map(a => a.date)).size, nights: now.filter(d => slept(d)).length,
    rows: (['sleep', 'hrv', 'rest', 'stress', 'steps'] as Vital[]).map(k => ({ k, now: avg(now, k), before: avg(before, k) })), score: score(now), scoreBefore: score(before), hardest: now.map(d => ({ date: d.date, ...dayLoad(book, d.date) })).sort((a, b) => b.value - a.value)[0] }
}
function WeekReport() {
  const { book, today, puls } = useApp(), r = weekReport(book, today)
  if (!r.nights && !r.list.length) return null
  const lines = () => [t('Weekverslag') + ' ' + fullDate(r.from) + ' – ' + fullDate(r.end), t('Herstel') + ': ' + num(r.score) + ' ' + t('op 100'), ...r.rows.map(x => vitalName(x.k) + ': ' + vitalValue(x.k, x.now) + ' ' + (vitalUnit(x.k) ?? '') + ' (' + vitalValue(x.k, x.before) + ')'),
    t('Belasting') + ': ' + num(r.last.load) + ' (' + num(r.older.load) + ')', ...r.list.map(a => '· ' + dayDate(a.date) + ' ' + a.name + ', ' + span(a.sec / 60) + (a.km ? ', ' + num(a.km, 1) + ' km' : ''))].join('\n')
  return <Card title={t('Weekverslag')} aside={shortDate(r.from) + ' – ' + shortDate(r.end)}>
    <table><thead><tr><th><span className="sr">{t('Meting')}</span></th><th>{t('Vorige week')}</th><th>{t('Week ervoor')}</th></tr></thead><tbody>
      <tr><td>{t('Herstel')}</td><td><b>{num(r.score)}</b></td><td className="muted">{num(r.scoreBefore)}</td></tr>
      {r.rows.map(x => <tr key={x.k}><td>{vitalName(x.k)}</td><td><b>{vitalValue(x.k, x.now)}</b></td><td className="muted">{vitalValue(x.k, x.before)}</td></tr>)}
      <tr><td>{t('Belasting')}</td><td><b>{num(r.last.load)}</b></td><td className="muted">{num(r.older.load)}</td></tr>
      <tr><td>{t('Tijd in beweging')}</td><td><b>{span(r.last.sec / 60)}</b></td><td className="muted">{span(r.older.sec / 60)}</td></tr>
    </tbody></table>
    <Facts rows={[[t('Dagen kracht'), r.strength], r.hardest?.value > 0 && [t('Zwaarste dag'), dayDate(r.hardest.date)]]} />
    <More title={<><FileText size={18} />{t('Delen of bewaren')}</>}>
      <CopyButton text={lines} label={t('Verslag kopiëren')} />
      <button type="button" className="btn" onClick={async () => { const { pdf } = await import('./report'); await puls.host.save('puls-verslag-' + today + '.pdf', pdf(book, today, 30, !!puls.state.demo)).catch(e => { if ((e as { code?: string }).code !== 'declined') puls.notice('save-failed', undefined, true) }) }}>{t('Overzicht van 30 dagen als pdf')}</button>
    </More>
  </Card>
}
// Everything about one number: last weeks, your normal and what it means.
export function MetricSheet({ metric, date }: { metric: Vital; date: string }) {
  const { book, state, today } = useApp(), [period, choose] = useState<Span>('28'), x = trend(book, metric, until(metric, date, today), spans[period]), day = book.day(date), v = measured(day, metric), c = changeText(metric, x), unit = vitalUnit(metric)
  const values = real(x.points.map(p => p.raw))
  if (metric === 'steps') return <StepsDetail from={date} />
  return <div className="stack">
    <div className="between"><b style={{ fontSize: 34, lineHeight: '40px' }}>{vitalValue(metric, v)}{unit && v != null && <small style={{ fontSize: 17 }}> {unit}</small>}</b><span className="sub">{dayDate(date)}</span></div>
    <p className="sub">{explain(metric)}</p>
    <Segment label={t('Periode')} value={period} onChange={choose} options={[{ id: '28', label: t('4 weken') }, { id: '84', label: t('12 weken') }, { id: '182', label: t('6 mnd') }, { id: '364', label: t('1 jaar') }]} />
    <MetricChart metric={metric} end={date} days={spans[period]} />
    <Facts rows={[x.band && [t('Jouw normaal'), t('{a} tot {b}', { a: vitalValue(metric, x.band.low), b: vitalValue(metric, x.band.high) })], x.mean != null && [t('Gemiddeld in deze periode'), vitalValue(metric, x.mean)], x.previous != null && [t('De periode ervoor'), vitalValue(metric, x.previous)], x.change != null && [t('Verschil'), <span key="c" className={c.tone}>{c.text}</span>],
      values.length > 1 && [t('Laagste en hoogste'), vitalValue(metric, Math.min(...values)) + ' – ' + vitalValue(metric, Math.max(...values))], metric === 'active' && [t('Laatste 7 dagen'), num(total(book.span(date, 7).map(d => d.active))) + ' / 150 min']]} />
    <More title={t('Toon als tabel')}><table><tbody>{x.points.filter(p => p.raw != null).slice(-31).reverse().map(p => <tr key={p.date}><td>{dayDate(p.date)}</td><td>{vitalValue(metric, p.raw)}{unit ? ' ' + unit : ''}</td></tr>)}</tbody></table></More>
    {state.demo && <p className="small">{t('Dit zijn verzonnen voorbeeldgegevens.')}</p>}
  </div>
}
export function explain(k: Vital): string {
  return ({
    hrv: t('De variatie tussen je hartslagen in je slaap. Zakt ze onder je normaal, dan vraagt je lichaam meestal rust.'), rest: t('Je laagste gewone hartslag. Een paar slagen hoger dan normaal zie je na zware training, alcohol, te weinig slaap of bij ziekte.'),
    sleep: t('De tijd dat je echt sliep, zonder de momenten dat je wakker lag.'), breath: t('Je ademhaling in je slaap is heel stabiel. Eén of twee per minuut meer kan wijzen op een infectie.'), temp: t('Het verschil met je eigen huidtemperatuur in de nacht. Dit is geen koorts en geen kerntemperatuur.'),
    ox: t('De zuurstof in je bloed tijdens je slaap. Een schatting van je horloge of band, geen medische meting.'), stress: t('Garmin leidt stress af uit je hartslagvariatie. Ook sport, koffie en ziekte tellen mee.'), sleepStress: t('Hoe onrustig je zenuwstelsel was in je slaap. Laag is goed.'), wakeBattery: t('Je energie bij het opstaan, volgens Garmin. Na een goede nacht zit je dicht bij 100.'), battery: t('Je energie volgens Garmin, van 5 tot 100.'),
    score: t('Garmin beoordeelt duur, fasen en rust van je nacht samen.'), vo2General: t('Hoeveel zuurstof je kan gebruiken bij een maximale inspanning. Een van de sterkste maten voor je conditie.'), vo2: t('Je maximale zuurstofopname op de fiets, geschat met een vermogensmeter.'), active: t('Minuten matige inspanning. Zware minuten tellen dubbel. De richtlijn is 150 tot 300 per week.'), weightKg: t('Kijk naar de lijn over weken. Water en eten geven elke dag schommelingen.'),
    deep: t('Lichamelijk herstel gebeurt vooral in je diepe slaap, het meest in het begin van de nacht.'), rem: t('In je remslaap verwerk je indrukken. Ze komt vooral in de vroege ochtend.'), light: t('Het grootste deel van je nacht. Dat hoort zo.'), awake: t('Iedereen wordt enkele keren wakker. Tot ongeveer 30 minuten is gewoon.'),
  } as Partial<Record<Vital, string>>)[k] ?? t('Gemeten door Garmin.')
}
