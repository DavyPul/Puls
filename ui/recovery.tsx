import { shift } from '../app/core'
import { localMinute } from '../app/sleep-timeline'
import { charged, costs, current, curve, naps } from '../health/energy'
import { hrvTrend, measured, normal, reading, type Vital } from '../health/normal'
import { apart, mean, wrap } from '../health/stats'
import { bedtime, debt, need, regularity, slept, stages, weekendShift, week, windowOf } from '../health/sleep'
import { recovery, verdict } from '../health/verdict'
import { useEffect } from 'react'
import { Card, Facts, Segment } from './base'
import { Bars, DayLine, Hypnogram, Range, RangeHead, Rhythm, StageBar, stageColor, stageName, type Span } from './charts'
import { useApp } from './context'
import { DateNav } from './today'
import { at, dayDate, num, span, t, weekday } from './text'
import { vitalColor, vitalName, vitalUnit, vitalValue } from './verdict'

function Tabs({ value }: { value: 'herstel' | 'energie' }) {
  const { go, route } = useApp()
  return <Segment label={t('Onderdeel')} value={value} onChange={page => go(page, { date: route.date, replace: true })} options={[{ id: 'herstel', label: t('Nacht') }, { id: 'energie', label: t('Energie') }]} />
}
const useDetails = () => { const { puls, date } = useApp(); useEffect(() => { const timer = setTimeout(() => void puls.openDay(date), 600); return () => clearTimeout(timer) }, [puls, date]) }
const Top = ({ title }: { title: string }) => <div className="top"><h2 className="grow">{title}</h2><DateNav /></div>

export function Night() {
  const { book, date, today, metric, input } = useApp(), day = book.day(date), sleep = slept(day), usual = normal(book, date, 'sleep')
  useDetails()
  const r = recovery(book, date), v = verdict(book, date), trend = hrvTrend(book, date), reg = regularity(book, date), owed = debt(book, date), bed = date === today ? bedtime(book, date) : undefined, w = week(book, date), late = weekendShift(book, date)
  const side = reading(book, date, 'sleep').side, missed = sleep == null ? 0 : need(book, day) - sleep
  const kind = sleep == null ? '' : missed >= 90 ? t('een korte nacht.') : side === 'worse' ? t('korter dan normaal.') : side === 'better' ? t('langer dan normaal.') : missed >= 45 ? t('iets te kort.') : t('een gewone nacht.')
  const keys: Vital[] = ['hrv', 'rest', 'breath', 'temp', 'ox', 'sleepStress']
  const staged = !!day.sleepTimeline || day.deep != null || day.rem != null || day.light != null || day.score != null
  const parts = stages(book, date), names = stageName(), offset = day.sleepTimeline?.offsetMinutes
  return <div className="screen">
    <Top title={t('Slaap en herstel')} />
    <Tabs value="herstel" />
    <div className="head" style={{ marginTop: 18 }}>
      {sleep == null ? <><h1>{t('Geen slaap gemeten.')}</h1><p className="lead">{date === today ? t('Heb je geslapen met je horloge of band? Synchroniseer hem met Garmin Connect en werk Puls dan bij.') : t('Voor deze nacht heeft Garmin geen gegevens.')}</p><button type="button" className="link" onClick={() => input('night')}>{t('Vul je nacht zelf in')}</button></>
        : <><h1>{t('{time} geslapen,', { time: span(sleep) })}<br />{kind}</h1><p className="lead">{usual ? t('Meestal slaap je {a} tot {b}.', { a: span(usual.low), b: span(usual.high) }) + ' ' : ''}{day.awakeCount != null && day.awake != null ? t('Je was {n} keer wakker, samen {time}.', { n: day.awakeCount, time: span(day.awake) }) : day.awake ? t('Je lag {time} wakker.', { time: span(day.awake) }) : ''}</p></>}
    </div>
    <div className="cards">
      {sleep != null && !staged && <Card title={t('Zelf ingevuld')} aside={windowOf(day) ? t('{a} tot {b}', { a: at(day.sleepStart), b: at(day.sleepEnd) }) : undefined}>
        <p className="sub">{t('Zonder meting zijn er geen slaapfasen. De nacht telt wel mee voor je slaaptekort en je ritme.')}</p><button type="button" className="link" onClick={() => input('night')}>{t('Aanpassen')}</button>
      </Card>}
      {sleep != null && staged && <Card title={t('Slaapfasen')} aside={windowOf(day) ? t('{a} tot {b}', { a: at(day.sleepStart), b: at(day.sleepEnd) }) : undefined}>
        {day.sleepTimeline ? <Hypnogram timeline={day.sleepTimeline} clock={ms => localMinute(ms, offset)} /> : <StageBar parts={parts} />}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px 16px' }}>{parts.map(p => <button key={p.key} type="button" className="tight" style={{ gap: 0, alignContent: 'start' }} onClick={() => metric(p.key)}><span className="row sub" style={{ gap: 7 }}><i aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, background: stageColor[p.key] }} />{names[p.key]}</span><b style={{ fontSize: 17, lineHeight: '24px' }}>{p.minutes == null ? '–' : span(p.minutes)}</b>{p.usual != null && <small>{t('normaal {n}', { n: span(p.usual) })}</small>}</button>)}</div>
        {!day.sleepTimeline && <p className="small">{t('Garmin deelt voor deze nacht de totalen, niet het verloop per uur.')}</p>}
      </Card>}
      <Card title={t('Herstel')} aside={r.score == null ? undefined : <><b style={{ fontSize: 21, color: r.score < 55 ? 'var(--bad)' : 'var(--text)' }}>{r.score}</b> {t('op 100')}</>}>
        <div><RangeHead />{keys.map(k => reading(book, date, k)).filter(x => x.value != null || ['hrv', 'rest'].includes(x.key)).map(x => <Range key={x.key} label={vitalName(x.key)} reading={x} value={vitalValue(x.key, x.value)} unit={vitalUnit(x.key)} color={vitalColor(x.key)}
          note={x.band ? t('{a} tot {b}', { a: vitalValue(x.key, x.band.low), b: vitalValue(x.key, x.band.high) }) : t('{n} van 7 nachten', { n: x.n })} onClick={() => metric(x.key)} />)}</div>
        <p className="small">{r.score != null ? t('75 is een gewone dag voor jou. De band is jouw normaal over de 28 dagen ervoor.') : t('Vanaf zeven nachten kent Puls je normaal. Je hebt er {n}.', { n: r.nights })} {r.score != null && r.confidence === 'low' ? t('Je normaal is nog in opbouw.') : ''}</p>
      </Card>
      {trend.side && <Card title={t('HRV over een week')} aside={<><b style={{ color: 'var(--text)', fontSize: 15 }}>{num(trend.value)}</b> ms</>}>
        <p className="sub">{trend.side === 'below' ? t('Je weekgemiddelde ligt onder je gewone zone van {a} tot {b} ms. Rustig trainen helpt meestal.', { a: num(trend.low), b: num(trend.high) }) : trend.side === 'above' ? t('Je weekgemiddelde ligt boven je gewone zone van {a} tot {b} ms.', { a: num(trend.low), b: num(trend.high) }) : t('Je weekgemiddelde ligt in je gewone zone van {a} tot {b} ms. Je verwerkt je training goed.', { a: num(trend.low), b: num(trend.high) })}</p>
        <button type="button" className="link" onClick={() => metric('hrv')}>{t('Bekijk de lijn')}</button>
      </Card>}
      <Card title={t('Ritme')} aside={reg.index != null ? t('regelmaat {n} op 100', { n: reg.index }) : undefined}>
        <Rhythm onPick={d => { if (d !== date) metric('sleep') }} rows={[...book.span(date, 7).map(d => { const x = windowOf(d); return { key: d.date, label: weekday(d.date) + ' ' + Number(d.date.slice(8)), from: x?.[0], to: x?.[1], text: slept(d) ? span(slept(d)) : '–', on: d.date === date } }),
          ...(bed ? [{ key: 'plan', label: t('plan'), from: apart(bed.to, 0), to: apart(bed.to, 0) + wrap(bed.wake - bed.to), text: span(bed.minutes), plan: true }] : [])]} />
        <Facts rows={[w.nights > 0 && [t('Gemiddeld per nacht'), span(w.average)], owed.minutes != null && [t('Slaaptekort over 7 nachten'), owed.minutes ? span(owed.minutes) : t('geen')], reg.starts && reg.starts.n >= 3 && [t('In slaap rond'), at(reg.starts.center) + ' ± ' + num(reg.starts.spread) + ' min'],
          late != null && Math.abs(late) >= 30 && [t('Weekend tegenover week'), late > 0 ? t('{time} later', { time: span(late) }) : t('{time} vroeger', { time: span(-late) })]]} />
        {reg.index != null && <p className="small">{reg.index >= 85 ? t('Je slaapt erg regelmatig. Dat hangt samen met een betere gezondheid.') : reg.index >= 70 ? t('Vaste uren maken je slaap beter. Je zit al goed op weg.') : t('Je uren wisselen sterk. Een vast uur om op te staan helpt het meest.')}</p>}
      </Card>
      {bed && <Card title={t('Vanavond')} aside={t('op om {time}', { time: at(bed.wake) })}>
        <b style={{ fontSize: 24, lineHeight: '30px' }}>{at(bed.from)} – {at(bed.to)}</b>
        <p className="sub">{bed.source === 'garmin' ? t('Garmin berekende {time} slaap voor vannacht.', { time: span(bed.minutes) }) : t('Teruggerekend van je uur om op te staan, met {time} slaap.', { time: span(bed.minutes) })} {bed.extra ? t('Daar zit {time} in om bij te slapen.', { time: span(bed.extra) }) : ''}</p>
        <WakeTime />
      </Card>}
      <div className="row wrap"><button type="button" className="btn" onClick={() => input('habits')}>{t('Dagboek')}</button><button type="button" className="btn" onClick={() => input('temperature')}>{t('Thermometer')}</button></div>
      {day.thermometer && <Card title={t('Thermometer')} aside={day.thermometer.time}><b style={{ fontSize: 21 }}>{num(day.thermometer.celsius, 1)} °C</b></Card>}
      {v.strain.level !== 'none' && v.strain.level !== 'unknown' && <Card title={t('Let op')}><p className="sub">{t('Meerdere signalen wijken samen af. Dat zie je soms vlak voor een verkoudheid of na te veel training. Hou het rustig en kijk morgen opnieuw.')}</p></Card>}
    </div>
  </div>
}
function WakeTime() {
  const { book, today, puls } = useApp(), set = book.span(today, 28).findLast(d => d.goalWake != null)?.goalWake
  return <label className="between" style={{ alignItems: 'center' }}><span className="sub">{t('Ik wil op om')}</span><input type="time" value={set == null ? '' : at(set).padStart(5, '0')} style={{ minHeight: 44, borderRadius: 12, border: '1px solid var(--band)', background: 'var(--bg)', padding: '0 12px' }}
    onChange={e => { const [h, m] = e.target.value.split(':').map(Number); void puls.editDay(today, d => ({ ...d, goalWake: Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : undefined })) }} /></label>
}
export function Energy() {
  const { book, date, today, go, metric, minutes } = useApp(), day = book.day(date), now = current(day), gained = charged(book, date), points = curve(day)
  useDetails()
  const w = windowOf(day), sessions = book.on(date), list = costs(book, date), rest = naps(day)
  const spans: Span[] = [...(w ? [{ from: Math.max(0, w[0]), to: w[1], kind: 'sleep' as const, name: t('Slaap') }] : []), ...sessions.map(a => { const [h, m] = a.clock.split(':').map(Number); return { from: h * 60 + m, to: h * 60 + m + a.sec / 60, kind: 'sport' as const, name: a.name } })]
  const wake = day.wakeBattery != null && w ? { t: w[1], v: day.wakeBattery, text: day.wakeBattery + ' ' + t('om {time}', { time: at(w[1]) }) } : undefined, last = points.at(-1)
  const used = day.drained, nap = rest.reduce((s, e) => s + e.impact, 0), typical = mean(book.before(date, 28).map(d => charged(book, d.date)))
  return <div className="screen">
    <Top title={t('Slaap en herstel')} />
    <Tabs value="energie" />
    <div className="head" style={{ marginTop: 18 }}>
      {gained != null ? <><h1>{date === today ? t('Vannacht laadde je {n} punten op.', { n: num(gained) }) : t('Die nacht laadde je {n} punten op.', { n: num(gained) })}</h1>
        <p className="lead">{typical != null ? t('Gemiddeld zijn dat er {n}.', { n: num(typical) }) + ' ' : ''}{used != null ? t('Overdag gingen er {n} af.', { n: num(used) }) + ' ' : ''}{nap ? t('Een dutje gaf er {n} terug.', { n: num(nap) }) : ''}</p></>
        : <><h1>{t('Nog geen Body Battery.')}</h1><p className="lead">{t('Garmin deelde voor deze dag geen waarden.')}</p></>}
    </div>
    <div className="cards">
      <Card title={date === today ? t('Body Battery vandaag') : t('Body Battery')} aside={now ? <><b style={{ color: 'var(--text)', fontSize: 15 }}>{num(now.value)}</b> {date === today ? t('nu') : t('op het einde')}</> : undefined}>
        <DayLine values={day.energy ?? []} spans={spans} color="var(--energy)" low={0} high={100} label={t('Body Battery per uur')} mark={[wake, last && date === today && last.t - (wake?.t ?? 0) > 60 ? { ...last, text: num(last.v) + ' ' + (minutes - last.t < 25 ? t('nu') : t('om {time}', { time: at(last.t) })) } : undefined].filter(m => m != null)} />
        <div className="legend"><span><i style={{ background: 'var(--night)' }} />{t('slaap')}</span>{sessions.length > 0 && <span><i style={{ background: 'color-mix(in srgb,var(--train) 40%,transparent)' }} />{t('training')}</span>}</div>
      </Card>
      <Card title={t('Overdag')}>
        <div><RangeHead />{(date === today ? ['stress'] as const : ['stress', 'steps'] as const).map(k => { const x = reading(book, date, k); return <Range key={k} label={vitalName(k)} reading={x} value={vitalValue(k, x.value)} unit={vitalUnit(k)} color={vitalColor(k)} note={x.band ? t('{a} tot {b}', { a: vitalValue(k, x.band.low), b: vitalValue(k, x.band.high) }) : undefined} onClick={() => metric(k)} /> })}</div>
        <Facts rows={[day.stressRest != null && [t('In rust'), span(day.stressRest)], day.stressLow != null && [t('Lage stress'), span(day.stressLow)], day.stressMid != null && [t('Matige stress'), span(day.stressMid)], day.stressHigh != null && [t('Hoge stress'), span(day.stressHigh)]]} />
      </Card>
      {!!day.pulse?.some(v => v != null) && <Card title={t('Hartslag')} aside={day.low && day.high ? num(day.low) + ' – ' + num(day.high) + ' bpm' : undefined}><DayLine values={day.pulse} spans={spans} color="var(--heart)" label={t('Hartslag per uur')} /></Card>}
      {!!day.stressCurve?.some(v => v != null) && <Card title={t('Stress')}><DayLine values={day.stressCurve} spans={spans} color="var(--heart)" low={0} high={100} label={t('Stress per uur')} /></Card>}
      <Card title={t('Opgeladen per nacht')} aside={t('punten')}>
        <Bars all label={t('Opgeladen per nacht')} color="var(--energy)" dim="var(--energy-dim)" height={70} items={book.span(date, 7).map(d => { const c = charged(book, d.date); return { key: d.date, label: weekday(d.date), value: c, text: c == null ? '' : num(c), on: d.date === date, name: dayDate(d.date) + ': ' + num(c) } })} onPick={d => go('energie', { date: d === today ? undefined : d, replace: true })} />
      </Card>
      {list.length > 0 && <Card title={t('Wat training kostte')} aside={t('laatste 4 weken')}>
        <div className="list">{list.map(({ activity: a, cost }) => <button key={a.id} type="button" className="item" style={{ minHeight: 44 }} onClick={() => go('activiteit', { arg: a.id })}><span className="grow cut"><span className="muted">{weekday(a.date)}</span> {a.name}</span><span className="meter" style={{ width: 72, height: 8 }}><i style={{ width: Math.min(100, (cost / Math.max(...list.map(x => x.cost))) * 100) + '%', background: 'var(--energy)' }} /></span><b style={{ minWidth: 34, textAlign: 'right' }}>−{num(cost)}</b></button>)}</div>
      </Card>}
      {measured(day, 'wakeBattery') == null && gained == null && <p className="small">{t('Draag je horloge of band ook in bed. Dan ziet Garmin hoe je oplaadt.')}</p>}
      {shift(date, 0) === today && <p className="small">{t('Tik in een grafiek om de waarde op dat moment te lezen.')}</p>}
    </div>
  </div>
}
