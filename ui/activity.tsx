import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, Ellipsis, Star } from 'lucide-react'
import { sports, type Activity, type Lift, type Sample, type Sport } from '../app/core'
import { compareClimb, detectClimbs, priorRides, type Climb } from '../app/cycling-analysis'
import { localRecord, remembered } from '../app/climb-names.js'
import { lookup, nearby } from '../app/matching.js'
import { decodeTile, makeTiles, tileKeys } from '../app/openmap.js'
import { rank, weatherFor } from '../app/ride'
import { shift } from '../app/core'
import { strengthSession, sessionStats } from '../app/health'
import { costOf } from '../health/energy'
import { loadOf } from '../health/load'
import { normal } from '../health/normal'
import { threshold } from '../health/running'
import { along, bestPowers, drift, metres, splits, zoneTimes, type Along } from '../health/track'
import { mean } from '../health/stats'
import { Card, Facts, Field, More, Segment, Sheet, Stat } from './base'
import { Profile, smooth, Traces, Zones, type Lane } from './charts'
import { slug, useApp } from './context'
import { Lifts, sportName } from './input'
import { hasPath, RouteMap } from './map'
import { ShareActivity } from './share'
import { pace } from './training'
import { dayDate, fullDate, num, span, t, timed, signed } from './text'

type Track = { state: 'loading' | 'ready' | 'none'; points?: Sample[] }
export function useTrack(a: Activity | undefined): Track {
  const { puls } = useApp(), [track, set] = useState<Track & { id?: string }>({ state: 'loading' })
  const id = a?.id
  useEffect(() => {
    if (!id) return
    let on = true
    void puls.track(id).then(points => { if (on) set({ id, state: points?.length ? 'ready' : 'none', points }) }, () => { if (on) set({ id, state: 'none' }) })
    return () => { on = false }
  }, [puls, id, a?.detailState])
  return track.id === id ? track : { state: 'loading' }
}
const third = (a: Along, which: 0 | 2) => {
  const end = a.moving.at(-1)!, from = which ? (end * 2) / 3 : 0, to = which ? end : end / 3
  return mean(a.points.flatMap((p, i) => (a.moving[i] >= from && a.moving[i] <= to && p.power != null ? [p.power] : [])))
}
function headline(a: Activity, line: Along | undefined, climbs: Climb[]): { title: string; lead: string } {
  const km = a.km ? num(a.km, 1) + ' km' : '', time = span(a.sec / 60)
  if (strengthSession(a)) { const { sets, rows } = sessionStats(a), kinds = new Set(rows.map(r => r.name).filter(n => n && n !== 'Onbekend')).size; return { title: sets ? t('{n} set in {time}.|{n} sets in {time}.', { n: sets, time }) : t('{time} kracht.', { time }), lead: kinds ? t('Je deed {n} oefening.|Je deed {n} verschillende oefeningen.', { n: kinds }) : t('Vul je sets aan, dan volgt Puls je vooruitgang.') } }
  if (a.sport === 'Hardlopen' && line) {
    const list = splits(line).filter(s => s.km > 0.9), fast = Math.min(...list.map(s => s.pace)), slow = Math.max(...list.map(s => s.pace)), gap = Math.round(slow - fast), first = mean(list.slice(0, Math.floor(list.length / 2)).map(s => s.pace)), last = mean(list.slice(Math.ceil(list.length / 2)).map(s => s.pace))
    if (list.length >= 3) return { title: gap < 0.09 * fast ? t('{km} in een vast tempo.', { km }) : first! - last! > 4 ? t('{km}, sneller naar het einde.', { km }) : last! - first! > 8 ? t('{km}, snel gestart.', { km }) : t('{km} met wissels in tempo.', { km }),
      lead: t('Tussen je snelste en je traagste kilometer zat {n} seconde.|Tussen je snelste en je traagste kilometer zaten {n} seconden.', { n: gap }) }
  }
  if (a.sport === 'Fietsen' && km) {
    const one = line && third(line, 0), two = line && third(line, 2)
    return { title: climbs.length ? t('{km} met {n} klim.|{km} met {n} klimmen.', { km, n: climbs.length }) : t('{km} fietsen.', { km }),
      lead: one && two ? (Math.abs(two / one - 1) < 0.06 ? t('Je hield je vermogen vast: {a} W in het eerste derde, {b} W in het laatste.', { a: num(one), b: num(two) }) : two > one ? t('Je eindigde sterker: {a} W in het eerste derde, {b} W in het laatste.', { a: num(one), b: num(two) }) : t('Je vermogen zakte: {a} W in het eerste derde, {b} W in het laatste.', { a: num(one), b: num(two) })) : t('In {time}.', { time }) }
  }
  return { title: km ? km + ' ' + ({ Wandelen: t('wandelen'), Zwemmen: t('zwemmen'), Hardlopen: t('lopen') } as Record<string, string>)[a.sport] + '.' : time + ' ' + sportName(a.sport).toLowerCase() + '.', lead: km ? t('In {time}.', { time }) : '' }
}
export function ActivityPage() {
  const { data, route, back, puls, state, book } = useApp(), a = data.acts.find(x => slug(x.id) === route.arg), track = useTrack(a), [picked, pick] = useState<number>(), [menu, open] = useState(false), [lifts, edit] = useState(false)
  const line = useMemo(() => along(track.points, a?.km), [track.points, a?.km]), climbs = useMemo(() => (a?.sport === 'Fietsen' && track.points ? detectClimbs(track.points).climbs : []), [a?.sport, track.points])
  if (!a) return <div className="screen"><div className="top"><button type="button" className="icon" aria-label={t('Terug')} onClick={back}><ChevronLeft /></button><h1>{t('Training niet gevonden')}</h1></div></div>
  const words = headline(a, line, climbs), run = a.sport === 'Hardlopen' || a.sport === 'Wandelen', gym = strengthSession(a), load = loadOf(book, a), points = track.points
  const speed = a.km ? (a.km / a.sec) * 3600 : undefined, cadence = a.spm ?? (run && a.rpm ? (a.rpm < 130 ? a.rpm * 2 : a.rpm) : undefined)
  const zones = a.zones?.some(z => z > 0) ? a.zones : points && book.zones ? zoneTimes(points, (book.zones.find(z => z.sport === (a.sport === 'Fietsen' ? 'CYCLING' : 'RUNNING')) ?? book.zones[0]).floors) : undefined
  const floors = book.zones?.find(z => z.sport === (a.sport === 'Fietsen' ? 'CYCLING' : 'RUNNING'))?.floors ?? book.zones?.[0]?.floors
  return <div className="screen">
    <div className="top"><button type="button" className="icon" aria-label={t('Terug')} onClick={back} style={{ marginLeft: -12 }}><ChevronLeft /></button><div className="grow tight" style={{ gap: 0 }}><h2 className="cut" style={{ fontSize: 15 }}>{a.name}</h2><small className="cut">{dayDate(a.date)}, {a.clock.replace(/^0/, '')}{a.place ? ', ' + a.place : ''}</small></div>
      <button type="button" className="icon" aria-pressed={!!a.favorite} aria-label={a.favorite ? t('Uit je favorieten') : t('Bij je favorieten')} onClick={() => void puls.editActivity(a.id, x => ({ ...x, favorite: x.favorite ? undefined : true }))}><Star size={20} fill={a.favorite ? 'currentColor' : 'none'} className={a.favorite ? 'good' : ''} /></button>
      <button type="button" className="icon" aria-label={t('Aanpassen')} onClick={() => open(true)}><Ellipsis /></button></div>
    <div className="head"><h1>{words.title}</h1>{words.lead && <p className="lead">{words.lead}</p>}</div>
    <div className="stats" style={{ marginTop: 18 }}>
      {run && a.km ? <Stat value={timed(pace(a))} unit="/km" label={t('Tempo')} /> : a.sport === 'Fietsen' && speed ? <Stat value={num(speed, 1)} unit={'km/' + t('u')} label={t('Snelheid')} /> : null}
      <Stat value={a.sec >= 3600 ? span(a.sec / 60) : timed(a.sec)} label={t('Tijd')} />
      {a.power ? <Stat value={num(a.power)} unit="W" label={t('Vermogen')} /> : null}{a.hr ? <Stat value={num(a.hr)} unit="bpm" label={t('Hartslag')} /> : null}{run && cadence ? <Stat value={num(cadence)} unit="/min" label={t('Stappen')} /> : null}
      {gym && sessionStats(a).volume.kg ? <Stat value={num(sessionStats(a).volume.kg! / 1000, 1)} unit="ton" label={t('Getild')} /> : null}
    </div>
    <div className="cards">
      {track.state === 'loading' && a.garminId && !gym && <div className="skeleton" style={{ height: 180 }} aria-label={t('Opname laden')} />}
      {points && hasPath(points) && <Card title={t('Route')} aside={a.climb ? t('{n} m omhoog', { n: num(a.climb) }) : undefined}><RouteMap points={points} picked={picked} onPick={pick} run={run} km={line?.km} /></Card>}
      {climbs.length > 0 && points && line && <Climbs a={a} climbs={climbs} line={line} />}
      {run && line && <Kilometres line={line} />}
      {line && <Course a={a} line={line} run={run} picked={picked} onPick={pick} />}
      {gym && <Card title={t('Sets')} aside={<button type="button" className="good strong" onClick={() => edit(true)}>{t('Aanpassen')}</button>}>{sessionStats(a).rows.length ? <SetList rows={sessionStats(a).rows} /> : <p className="sub">{t('Nog geen sets.')}</p>}</Card>}
      {zones && <Card title={t('Hartslagzones')}><Zones seconds={zones} floors={floors} /></Card>}
      <Power a={a} points={points} />
      <Laps a={a} run={run} />
      <Card title={t('Hoe zwaar was dit?')} aside={a.rpe ? a.rpe + ' ' + t('op 10') : undefined}>
        <Segment className="choices" label={t('Hoe zwaar was dit?')} value={a.rpe ? (a.rpe <= 3 ? '3' : a.rpe <= 6 ? '5' : a.rpe <= 8 ? '8' : '10') : undefined} onChange={v => void puls.editActivity(a.id, x => ({ ...x, rpe: Number(v) }))} options={[{ id: '3', label: t('Licht') }, { id: '5', label: t('Matig') }, { id: '8', label: t('Zwaar') }, { id: '10', label: t('Maximaal') }]} />
      </Card>
      <Card title={t('Wat het je kostte')}>
        <Facts rows={[[t('Belasting'), num(load.value) + (load.source === 'garmin' ? '' : ' (' + t('schatting') + ')')], a.aerobic != null && a.aerobic > 0 && [t('Effect op je uithouding'), num(a.aerobic, 1) + ' / 5'], a.anaerobic != null && a.anaerobic > 0 && [t('Effect op je snelheid'), num(a.anaerobic, 1) + ' / 5'], a.recoveryHours != null && [t('Hersteltijd volgens Garmin'), num(a.recoveryHours) + ' ' + t('u')], (costOf(book, a) ?? 0) < 0 && [t('Body Battery'), num(costOf(book, a))],
          a.maxHr != null && [t('Hoogste hartslag'), num(a.maxHr) + ' bpm'], a.vo2 != null && [t('VO₂max na deze training'), num(a.vo2, 1)], a.cal != null && [t('Calorieën'), num(a.cal)], a.stride != null && [t('Paslengte'), num(a.stride, 2) + ' m'], a.contact != null && [t('Grondcontact'), num(a.contact) + ' ms'], a.bounce != null && [t('Op en neer'), num(a.bounce, 1) + ' cm'], a.gradeSpeed != null && a.sport === 'Hardlopen' && [t('Tempo alsof het vlak was'), timed(3600 / a.gradeSpeed) + '/km'], a.breath != null && [t('Ademhaling'), num(a.breath) + ' /min']]} />
        <After a={a} />
      </Card>
      <Weather a={a} points={points} />
      <Similar a={a} />
      {a.note && <Card title={t('Notitie')}><p className="answer">{a.note}</p></Card>}
      {track.state === 'none' && !gym && <p className="small">{a.detailState === 'unavailable' ? t('Garmin heeft voor deze training geen opname.') : state.demo ? t('Dit voorbeeld heeft geen opname.') : a.garminId ? t('De opname is nog niet binnen. Puls probeert het later opnieuw.') : t('Deze training heeft geen opname.')}</p>}
    </div>
    {menu && <EditSheet a={a} onClose={() => open(false)} />}
    {lifts && <Sheet title={t('Sets')} onClose={() => edit(false)}><Lifts activity={a} done={() => edit(false)} /></Sheet>}
  </div>
}
// Sets of the same exercise after each other share one line.
function SetList({ rows }: { rows: Lift[] }) {
  const groups: { name: string; sets: Lift[] }[] = []
  for (const l of rows) { const last = groups.at(-1); if (last && last.name === l.name) last.sets.push(l); else groups.push({ name: l.name, sets: [l] }) }
  const weight = (kg?: number) => (kg == null ? '' : num(kg, kg % 1 ? 1 : 0) + ' kg')
  return <dl className="facts">{groups.map((g, i) => { const same = g.sets.every(l => l.kg === g.sets[0].kg); return <div key={i}><dt style={{ color: 'var(--text)' }}>{g.name === 'Onbekend' ? t('Oefening') + ' ' + (i + 1) : g.name}</dt>
    <dd>{same ? g.sets.map(l => l.reps ?? '–').join(', ') + (g.sets[0].kg == null ? ' ' + t('keer') : ' × ' + weight(g.sets[0].kg)) : g.sets.map(l => (l.reps ?? '–') + (l.kg == null ? '' : ' × ' + weight(l.kg))).join(', ')}</dd></div> })}</dl>
}
function Kilometres({ line }: { line: Along }) {
  const list = splits(line), avg = list.reduce((s, x) => s + x.sec, 0) / line.total, wide = Math.max(8, ...list.filter(s => s.km > 0.3).map(s => Math.abs(s.pace - avg))), [all, more] = useState(false), shown = all ? list : list.slice(0, 12)
  if (list.length < 2) return null
  return <Card title={t('Per kilometer')} aside={t('tegenover je gemiddelde')}>
    <table><thead><tr><th>km</th><th style={{ width: '42%' }}><span style={{ display: 'flex', justifyContent: 'space-between' }}><span>{t('trager')}</span><span>{t('sneller')}</span></span></th><th>{t('Tempo')}</th><th>{t('Hartslag')}</th></tr></thead><tbody>
      {shown.map((s, i) => { const off = avg - s.pace, size = Math.min(50, (Math.abs(off) / wide) * 48); return <tr key={i}><td><b>{s.km > 0.95 ? i + 1 : num(s.km, 1)}</b></td><td style={{ padding: '7px 10px' }}><span aria-hidden="true" style={{ position: 'relative', display: 'block', height: 12 }}><i style={{ position: 'absolute', left: '50%', width: 1.5, top: -2, bottom: -2, background: 'var(--sub)' }} /><i style={{ position: 'absolute', top: 1, height: 10, borderRadius: 3, width: size + '%', left: off >= 0 ? '50%' : 50 - size + '%', background: off >= 0 ? 'var(--train)' : 'var(--train-dim)' }} /></span></td><td><b>{timed(s.pace)}</b></td><td>{s.hr ? num(s.hr) : '–'}</td></tr> })}
    </tbody></table>
    {list.length > 12 && <button type="button" className="link" onClick={() => more(!all)}>{all ? t('Toon minder') : t('Toon alle {n}', { n: list.length })}</button>}
  </Card>
}
function Course({ a, line, run, picked, onPick }: { a: Activity; line: Along; run: boolean; picked?: number; onPick: (i: number | undefined) => void }) {
  const lanes = useMemo((): Lane[] => {
    const p = line.points, width = Math.max(1, Math.round(p.length / 90)), out: Lane[] = []
    const speed = p.map((x, i) => { if (x.speed != null) return x.speed > 1 ? x.speed : undefined; const j = Math.max(0, i - 5), dt = line.moving[i] - line.moving[j]; return dt > 0 ? ((line.km[i] - line.km[j]) / dt) * 3600 : undefined })
    if (run) out.push({ key: 'pace', name: t('tempo'), color: 'var(--train)', invert: true, least: 60, format: timed, values: smooth(speed.map(v => (v && v > 2.5 ? 3600 / v : undefined)), width) })
    else if (p.some(x => x.power)) out.push({ key: 'power', name: t('vermogen'), color: 'var(--train)', least: 40, format: v => num(v), values: smooth(p.map(x => x.power), width) })
    if (!run) out.push({ key: 'speed', name: t('snelheid'), color: 'var(--sub)', least: 8, format: v => num(v), values: smooth(speed, width) })
    if (p.some(x => x.hr)) out.push({ key: 'hr', name: t('hartslag'), color: 'var(--heart)', least: 20, format: v => num(v), values: smooth(p.map(x => x.hr), Math.ceil(width / 2)) })
    if (!run && p.some(x => x.rpm)) out.push({ key: 'rpm', name: t('trapfrequentie'), least: 20, color: 'color-mix(in srgb,var(--train) 62%,var(--card))', format: v => num(v), values: smooth(p.map(x => x.rpm || undefined), width), height: 54 })
    if (p.some(x => x.alt != null)) out.push({ key: 'alt', name: t('hoogte'), color: 'var(--grey)', least: 10, format: v => num(v), values: p.map(x => x.alt), area: true, height: 46 })
    return out
  }, [line, run])
  const d = drift(line, !run && !!a.power)
  if (!lanes.length) return null
  return <Card title={t('Verloop')}>
    <Traces lanes={lanes} axis={line.km} axisText={v => num(v, v % 1 ? 1 : 0) + ' km'} picked={picked} onPick={onPick} />
    {d && d.steady && <p className="sub"><b style={{ color: 'var(--text)' }}>{t('Hartslagdrift {n}%.', { n: num(d.percent, 1) })}</b> {d.percent > 5 ? t('In de tweede helft klopte je hart duidelijk sneller voor hetzelfde werk. Warmte, weinig drinken of een te hoog tempo spelen vaak mee.') : d.percent > 2 ? t('In de tweede helft klopte je hart iets sneller voor hetzelfde werk. Dat is gewoon.') : d.percent < -3 ? t('In de tweede helft klopte je hart zelfs trager voor hetzelfde werk.') : t('Je hart bleef even rustig in de tweede helft. Dat wijst op een goede basis.')}</p>}
  </Card>
}
const maps = new WeakMap<object, ReturnType<typeof makeTiles>>()
type Named = { name: string; source: string; own?: boolean }
function Climbs({ a, climbs, line }: { a: Activity; climbs: Climb[]; line: Along }) {
  const { data, puls } = useApp(), [open, pick] = useState(0), [areas, set] = useState<unknown[]>(), [busy, wait] = useState(false), [naming, name] = useState<string>(), [past, compare] = useState<Activity[]>(), c = climbs[Math.min(open, climbs.length - 1)]
  const named = climbs.map((x, i): Named => { const r = remembered(x, data.acts, a.id, i) as Named | undefined ?? lookup(x, areas?.[i]) as Named | undefined; return r ? { name: r.source === 'near' ? t('Bij {name}', { name: r.name }) : r.source === 'place' ? t('Helling bij {name}', { name: r.name }) : r.name, source: r.source, own: r.source === 'own' } : { name: t('Klim {n}', { n: i + 1 }), source: '' } })
  const at = (sec: number) => { const i = line.points.findIndex(p => p.sec >= sec); return line.km[i < 0 ? line.km.length - 1 : i] }
  const match = past && c ? compareClimb(c, past) : undefined
  const search = async () => {
    wait(true)
    try {
      let tiles = maps.get(puls)
      if (!tiles) { tiles = makeTiles(async (key: string, signal: AbortSignal) => { const bytes = (await puls.host.tiles(['14/' + key], signal)).get('14/' + key); if (!bytes) throw Error('tile'); return bytes.length ? decodeTile(bytes, key) : { roads: [], peaks: [], places: [] } }); maps.set(puls, tiles) }
      const { ok } = await tiles.get([...new Set(climbs.flatMap(x => tileKeys(x.profile)))], AbortSignal.timeout(60000))
      set(climbs.map(x => nearby(x, ok)))
    } catch { set(undefined) } finally { wait(false) }
  }
  // Earlier rides are read one by one, newest first, only when you ask.
  const before = async () => {
    wait(true)
    const start = c.profile[0], rides = priorRides(a, data.acts).filter(b => !a.km || !b.km || b.km > c.distance / 1000), out: Activity[] = []
    for (const b of rides.slice(0, 20)) { const points = await puls.track(b.id).catch(() => undefined); if (points?.some(p => p.x != null && metres(p as { x: number; y: number }, start) < 120)) out.push({ ...b, points }) }
    compare(out)
    wait(false)
  }
  return <Card title={t('Klimmen')} aside={a.climb ? t('{n} m omhoog', { n: num(a.climb) }) : undefined}>
    <Profile points={line.points} km={line.km} picked={open} onPick={pick} hills={climbs.map((x, i) => ({ from: at(x.start), to: at(x.end), name: named[i].name }))} />
    {c && <div className="tight" style={{ background: 'var(--raised)', borderRadius: 14, padding: 14 }}><b>{named[open].name}: {num(c.distance / 1000, 2)} km {t('aan')} {num(c.grade, 1)}%</b><span className="sub">{t('{n} m omhoog in {time}', { n: num(c.gain), time: timed(c.seconds) })}{c.power ? ', ' + num(c.power) + ' W' : ''}{c.hr ? ', ' + num(c.hr) + ' bpm' : ''}{c.maxGrade ? ', ' + t('steilste stuk {n}%', { n: num(c.maxGrade) }) : ''}</span>
      {match && <span className="sub">{match.count ? t('Je reed hem al {n} keer.', { n: match.count }) + ' ' + t('Beste tijd {time} op {date}.', { time: timed(match.best!.climb.seconds), date: fullDate(match.best!.activity.date) }) + ' ' + (c.seconds < match.best!.climb.seconds ? t('Vandaag was je sneller.') : t('Nu {n} seconden trager.', { n: num(c.seconds - match.best!.climb.seconds) })) : t('Geen eerdere rit over deze klim gevonden.')}</span>}
      <span className="row wrap" style={{ gap: 4 }}><button type="button" className="link" onClick={() => name(named[open].source ? named[open].name : '')}>{t('Naam geven')}</button><span className="muted">·</span><button type="button" className="link" disabled={busy} onClick={() => void before()}>{busy ? t('Even zoeken…') : t('Vergelijk met vroeger')}</button></span></div>}
    <table><thead><tr><th>{t('Klim')}</th><th>{t('Lengte')}</th><th>{t('Helling')}</th><th>{t('Tijd')}</th>{climbs.some(x => x.power) && <th>W</th>}</tr></thead><tbody>{climbs.map((x, i) => <tr key={i} onClick={() => pick(i)} style={{ cursor: 'pointer', background: i === open ? 'color-mix(in srgb,var(--raised) 60%,transparent)' : undefined }}><td className="cut" style={{ maxWidth: 120 }}><button type="button" className={i === open ? 'strong' : ''}>{named[i].source ? i + 1 + '. ' : ''}{named[i].name}</button></td><td>{num(x.distance / 1000, 2)} km</td><td>{num(x.grade, 1)}%</td><td>{timed(x.seconds)}</td>{climbs.some(y => y.power) && <td>{x.power ? num(x.power) : '–'}</td>}</tr>)}</tbody></table>
    {!areas && <button type="button" className="link" disabled={busy} onClick={() => void search()}>{busy ? t('Even zoeken…') : t('Zoek de namen op de kaart')}</button>}
    {naming != null && <Sheet title={t('Naam van deze klim')} onClose={() => name(undefined)}><form className="stack" onSubmit={e => { e.preventDefault(); const value = naming.trim(); void puls.editActivity(a.id, x => { const all = { ...x.labClimbs }; if (value) all[open] = localRecord(c, value); else delete all[open]; return { ...x, labClimbs: Object.keys(all).length ? all : undefined } }); name(undefined) }}>
      <Field label={t('Naam')} hint={t('Puls herkent de klim de volgende keer aan zijn vorm en richting.')}><input autoFocus value={naming} maxLength={85} onChange={e => name(e.target.value)} /></Field><button className="btn main wide">{t('Bewaren')}</button></form></Sheet>}
  </Card>
}
function Power({ a, points }: { a: Activity; points?: Sample[] }) {
  const { book } = useApp(), best = a.powerBest ?? (a.sport === 'Fietsen' && points ? bestPowers(points) : undefined), ftp = threshold(book, a.date), kg = book.data.days.findLast(d => d.weightKg && d.date <= a.date)?.weightKg ?? book.pref.weight
  if (!best || a.sport !== 'Fietsen') return null
  const rows = (['5', '60', '300', '1200', '3600'] as const).filter(k => best[k])
  return <Card title={t('Vermogen')} aside={kg ? 'W/kg' : undefined}>
    <div className="list">{rows.map(k => <div key={k} className="item" style={{ minHeight: 40, padding: '4px 0' }}><span className="grow">{t('beste {time}', { time: Number(k) < 60 ? k + ' s' : span(Number(k) / 60) })}</span><b>{num(best[k])} W</b>{kg && <span className="muted" style={{ minWidth: 40, textAlign: 'right' }}>{num(best[k]! / kg, 1)}</span>}</div>)}</div>
    <Facts rows={[a.np != null && [t('Genormaliseerd vermogen'), num(a.np) + ' W'], a.np != null && ftp && [t('Intensiteit tegenover je drempel'), num((a.np / ftp.watts) * 100) + '%'], a.rpm != null && [t('Trapfrequentie'), num(a.rpm) + ' /min']]} />
  </Card>
}
function Laps({ a, run }: { a: Activity; run: boolean }) {
  // Automatic laps of exactly one kilometre repeat the table above.
  if (!a.laps || a.laps.length < 2 || (run && a.laps.slice(0, -1).every(l => l.km && Math.abs(l.km - 1) < 0.02))) return null
  return <LapTable laps={a.laps} run={run} />
}
function LapTable({ laps, run }: { laps: NonNullable<Activity['laps']>; run: boolean }) {
  const [all, more] = useState(false), few = 6
  return <Card title={t('Rondes')} aside={laps.length}><table><thead><tr><th>#</th><th>{t('Afstand')}</th><th>{t('Tijd')}</th><th>{run ? t('Tempo') : t('Snelheid')}</th><th>{t('Hartslag')}</th></tr></thead><tbody>{laps.slice(0, all ? 200 : few).map((l, i) => <tr key={i}><td>{i + 1}</td><td>{l.km ? num(l.km, 2) : '–'}</td><td>{timed(l.sec)}</td><td>{l.km ? (run ? timed(l.sec / l.km) : num((l.km / l.sec) * 3600, 1)) : '–'}</td><td>{l.hr ? num(l.hr) : '–'}</td></tr>)}</tbody></table>
    {laps.length > few && <button type="button" className="link" onClick={() => more(!all)}>{all ? t('Toon minder') : t('Toon alle {n}', { n: laps.length })}</button>}</Card>
}
// The first nights after this training against the normal before it.
function After({ a }: { a: Activity }) {
  const { book, today } = useApp()
  const rows = [1, 2, 3].flatMap(n => { const date = shift(a.date, n), d = book.day(date), h = normal(book, a.date, 'hrv'), r = normal(book, a.date, 'rest'); return date <= today && h && r && d.hrv && d.rest ? [{ n, ok: d.hrv >= h.low && d.rest <= r.high, hrv: d.hrv, rest: d.rest }] : [] }), first = rows.find(r => r.ok)
  if (!rows.length) return null
  return <p className="small">{first ? (first.n === 1 ? t('De nacht erna zaten je HRV en rusthartslag al in je normaal.') : t('Na {n} nachten zaten je HRV en rusthartslag weer in je normaal.', { n: first.n })) : t('Je HRV of rusthartslag zat {n} nacht later nog buiten je normaal.|Je HRV of rusthartslag zat {n} nachten later nog buiten je normaal.', { n: rows.length })}</p>
}
type Sky = Awaited<ReturnType<typeof weatherFor>>
function Weather({ a, points }: { a: Activity; points?: Sample[] }) {
  const { puls } = useApp(), [sky, set] = useState<Sky>(), [state, wait] = useState<'idle' | 'busy' | 'failed'>('idle'), own = a.weather, path = points?.filter(p => p.x != null && p.y != null)
  if (!own?.temp && !path?.length) return null
  const load = async () => {
    wait('busy')
    try {
      const mid = path![Math.floor(path!.length / 2)], start = Math.floor((a.startMs ?? Date.parse(a.date + 'T' + a.clock)) / 1000), day = new Date(start * 1000).toISOString().slice(0, 10)
      set(weatherFor({ ...a, points }, start, await puls.host.weather(mid.y!, mid.x!, day, shift(day, Math.min(7, Math.ceil(a.sec / 86400))))))
      wait('idle')
    } catch { wait('failed') }
  }
  const temp = sky?.temp ?? own?.temp, wind = sky?.wind ?? own?.wind, flow = sky?.flow
  return <Card title={t('Weer')}>
    {temp != null && <div className="stats"><Stat value={num(temp)} unit="°C" label={t('temperatuur')} />{wind != null && <Stat value={num(wind)} unit={'km/' + t('u')} label={t('wind')} />}{sky?.rain != null && sky.rain > 0.1 && <Stat value={num(sky.rain, 1)} unit="mm" label={t('regen')} />}</div>}
    {flow && <p className="sub">{t('Wind tegen: {a}% van je route, wind mee: {b}%.', { a: num(flow.head), b: num(flow.tail) })}</p>}
    {!sky && path?.length ? <button type="button" className="link" disabled={state === 'busy'} onClick={() => void load()}>{state === 'busy' ? t('Even zoeken…') : state === 'failed' ? t('Lukte niet, probeer opnieuw') : t('Haal het weer op')}</button> : null}
    {sky && <small>{t('Weer van Open-Meteo, voor een gebied van ongeveer 10 km.')}</small>}
  </Card>
}
function Similar({ a }: { a: Activity }) {
  const { data, go } = useApp(), list = useMemo(() => { const same = data.acts.filter(b => b.id !== a.id && b.sport === a.sport && b.km && a.km && Math.abs(b.km / a.km - 1) < 0.15 && b.date <= a.date); return rank(a, same).slice(0, 4) }, [a, data.acts])
  if (!a.km || !list.length) return null
  const run = a.sport !== 'Fietsen'
  return <Card title={t('Vergelijkbare trainingen')} aside={t('tegenover deze')}>
    <table><thead><tr><th>{t('Datum')}</th><th>{run ? t('Tempo') : t('Snelheid')}</th><th>{t('Hartslag')}</th></tr></thead><tbody>{list.map(b => { const p = run ? pace(b)! - pace(a)! : (b.km! / b.sec - a.km! / a.sec) * 3600; return <tr key={b.id}><td><button type="button" className="link" style={{ minHeight: 32 }} onClick={() => go('activiteit', { arg: b.id })}>{fullDate(b.date)}</button></td><td>{run ? timed(pace(b)) : num((b.km! / b.sec) * 3600, 1)} <small>{run ? signed(p) + ' s' : signed(p, 1)}</small></td><td>{b.hr ? num(b.hr) : '–'}{b.hr && a.hr ? <small> {signed(b.hr - a.hr)}</small> : null}</td></tr> })}</tbody></table>
  </Card>
}
function EditSheet({ a, onClose }: { a: Activity; onClose: () => void }) {
  const { puls, back } = useApp(), [f, set] = useState({ name: a.name, sport: a.sport as Sport, note: a.note ?? '' }), [sure, ask] = useState(false)
  return <Sheet title={t('Training aanpassen')} onClose={onClose}><form className="stack" onSubmit={e => { e.preventDefault(); void puls.editActivity(a.id, x => ({ ...x, name: f.name.trim() || x.name, sport: f.sport, note: f.note.trim() || undefined })); onClose() }}>
    <Field label={t('Naam')}><input value={f.name} maxLength={180} onChange={e => set({ ...f, name: e.target.value })} /></Field>
    <Field label={t('Sport')}><select value={f.sport} onChange={e => set({ ...f, sport: e.target.value as Sport })}>{sports.map(s => <option key={s} value={s}>{sportName(s)}</option>)}</select></Field>
    <Field label={t('Notitie')}><textarea value={f.note} maxLength={2000} onChange={e => set({ ...f, note: e.target.value })} /></Field>
    <button className="btn main wide">{t('Bewaren')}</button>
    {puls.host.online && <More title={t('Delen met een link')}><ShareActivity activity={a} /></More>}
    <More title={t('Verwijderen')}><p className="sub">{t('Dit verwijdert de training uit Puls, niet uit Garmin Connect. Staat ze nog bij Garmin, dan kan ze bij een volgende keer terugkomen.')}</p><button type="button" className="btn danger" onClick={() => { if (!sure) return ask(true); onClose(); back(); void puls.removeActivity(a.id) }}>{sure ? t('Ja, verwijder') : t('Verwijder uit Puls')}</button></More>
  </form></Sheet>
}
