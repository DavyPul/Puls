import { useState } from 'react'
import { NotebookPen, Plus, Trash2 } from 'lucide-react'
import { habitKeys, shift, sites, sports, type Activity, type Feeling, type Habit, type Lift, type Sport } from '../app/core'
import { Card, Field, More, Segment } from './base'
import { useApp } from './context'
import { regularity, windowOf } from '../health/sleep'
import { wrap } from '../health/stats'
import { at, dayDate, num, span, t } from './text'

export const habitName = (k: Habit | 'caffeine') => ({ alcohol: t('Alcohol'), work: t('Drukke werkdag'), meal: t('Laat gegeten'), screen: t('Scherm in bed'), outside: t('Buiten geweest'), relax: t('Bewust ontspannen'), sick: t('Ziek'), travel: t('Op reis'), sauna: t('Sauna'), caffeine: t('Late cafeïne') })[k]
export const sportName = (s: Sport) => ({ Fietsen: t('Fietsen'), Hardlopen: t('Lopen'), Wandelen: t('Wandelen'), Kracht: t('Kracht'), Zwemmen: t('Zwemmen'), Overig: t('Andere sport') })[s]
const moods = () => [t('Leeg'), t('Moe'), t('Oké'), t('Goed'), t('Top')]

export function Checkin() {
  const { book, date, puls, input } = useApp(), day = book.day(date), names = moods()
  return <Card title={t('Hoe voel je je?')} aside={day.labCheck ? t('bewaard') : undefined}>
    <Segment className="choices" label={t('Hoe voel je je?')} value={day.labCheck ? String(day.labCheck) : undefined} options={names.map((label, i) => ({ id: String(i + 1), label }))}
      onChange={v => void puls.editDay(date, d => ({ ...d, labCheck: d.labCheck === Number(v) ? undefined : Number(v) }))} />
    <button type="button" className="link quiet" onClick={() => input('habits')}><NotebookPen size={18} />{t('Dagboek: alcohol, laat eten, ziek…')}</button>
  </Card>
}
// The diary feeds "What works for you": a clear yes or no for every habit.
export function Habits({ done }: { done: () => void }) {
  const { book, today, minutes, puls } = useApp(), [date, choose] = useState(minutes < 900 ? shift(today, -1) : today)
  return <div className="stack">
    <Segment label={t('Welke dag?')} value={date} onChange={choose} options={[{ id: shift(today, -1), label: t('Gisteren') }, { id: today, label: t('Vandaag') }]} />
    <HabitForm key={date} date={date} done={done} save={(marks, caffeine, feeling, rested, note) => {
      void puls.editDay(date, d => ({ ...d, habits: marks, ...(feeling ? { feeling } : {}) }))
      void puls.editDay(shift(date, 1), d => ({ ...d, journal: { ...d.journal, caffeine } }))
      if (rested || note) void puls.editDay(date, d => ({ ...d, journal: { ...d.journal, ...(rested ? { rested } : {}), ...(note ? { note } : {}) } }))
    }} />
    <p className="small">{book.day(date).habits ? t('Je vulde deze dag al in. Bewaren past ze aan.') : t('Wat je niet aanduidt, telt als nee. Zo kan Puls nachten met en zonder vergelijken.')}</p>
  </div>
}
function HabitForm({ date, save, done }: { date: string; done: () => void; save: (m: Partial<Record<Habit, boolean>>, caffeine: boolean, f?: Feeling, rested?: number, note?: string) => void }) {
  const { book } = useApp(), day = book.day(date), [marks, set] = useState<Partial<Record<Habit, boolean>>>(day.habits ?? {}), [caffeine, late] = useState(book.day(shift(date, 1)).journal?.caffeine === true)
  const [feeling, feel] = useState<Feeling | undefined>(day.feeling), [rested, rest] = useState(day.journal?.rested), [note, write] = useState(day.journal?.note ?? '')
  const part = (k: 'energy' | 'legs' | 'strength' | 'drive', name: string) => <Field label={name + (feeling ? ': ' + feeling[k] : '')}><input type="range" min="1" max="10" value={feeling?.[k] ?? 5} onChange={e => feel({ energy: 5, legs: 5, strength: 5, drive: 5, note: '', ...feeling, [k]: Number(e.target.value) })} /></Field>
  return <>
    <div className="chips">
      {habitKeys.map(k => <button key={k} type="button" className="chip" aria-pressed={marks[k] === true} onClick={() => set({ ...marks, [k]: !marks[k] })}>{habitName(k)}</button>)}
      <button type="button" className="chip" aria-pressed={caffeine} onClick={() => late(!caffeine)}>{habitName('caffeine')}</button>
    </div>
    <More title={t('Meer over deze dag')}>
      <Field group label={t('Uitgerust wakker geworden')}><Segment className="choices" label={t('Uitgerust wakker geworden')} value={rested ? String(rested) : undefined} onChange={v => rest(Number(v))} options={[1, 2, 3, 4, 5].map(n => ({ id: String(n), label: String(n) }))} /></Field>
      {part('energy', t('Energie'))}{part('legs', t('Benen'))}{part('strength', t('Kracht'))}{part('drive', t('Zin om te sporten'))}
      <Field label={t('Notitie')}><textarea value={note} maxLength={800} onChange={e => write(e.target.value)} /></Field>
    </More>
    <button type="button" className="btn main wide" onClick={() => { save(Object.fromEntries(habitKeys.map(k => [k, marks[k] === true])), caffeine, feeling, rested, note); done() }}>{t('Bewaren')}</button>
  </>
}
const decimal = (s: string) => { const n = Number(s.trim().replace(',', '.')); return s.trim() && Number.isFinite(n) ? n : undefined }
export function Weight({ done }: { done: () => void }) {
  const { book, date, puls } = useApp(), day = book.day(date), last = book.data.days.findLast(d => d.scale)?.scale
  const [f, set] = useState({ kg: day.weightKg ? num(day.weightKg, 1) : '', fat: '', muscle: '', water: '', height: last?.heightCm ? String(last.heightCm) : '' }), [wrong, warn] = useState('')
  const input = (k: keyof typeof f, label: string, unit: string) => <Field label={label}><span className="with"><input inputMode="decimal" value={f[k]} onChange={e => set({ ...f, [k]: e.target.value })} /><span className="sub">{unit}</span></span></Field>
  return <form className="stack" onSubmit={e => {
    e.preventDefault()
    const kg = decimal(f.kg), fat = decimal(f.fat), muscle = decimal(f.muscle), water = decimal(f.water), height = decimal(f.height)
    if (!kg || kg < 25 || kg > 350) return warn(t('Vul een gewicht in tussen 25 en 350 kg.'))
    if ([fat, water].some(v => v != null && (v <= 0 || v >= 80)) || (muscle != null && (muscle <= 0 || muscle >= kg)) || (height != null && (height < 80 || height > 250))) return warn(t('Kijk de andere waarden nog eens na.'))
    const scale = { weightKg: kg, fatPercent: fat, muscleKg: muscle, bodyWater: water, heightCm: height, bmi: height ? Math.round((kg / (height / 100) ** 2) * 10) / 10 : undefined }
    void puls.editDay(date, d => ({ ...d, scale: Object.fromEntries(Object.entries(scale).filter(([, v]) => v != null)) as typeof scale, weightKg: kg, fatPercent: fat ?? d.fatPercent, muscleKg: muscle ?? d.muscleKg, bodyWater: water ?? d.bodyWater, bmi: scale.bmi ?? d.bmi }))
    done()
  }}>
    <p className="sub">{dayDate(date)}</p>
    {input('kg', t('Gewicht'), 'kg')}
    <More title={t('Vet, spieren en water')}>{input('fat', t('Vetpercentage'), '%')}{input('muscle', t('Spiermassa'), 'kg')}{input('water', t('Lichaamswater'), '%')}{input('height', t('Lengte'), 'cm')}</More>
    {wrong && <p role="alert" className="bad">{wrong}</p>}
    <button className="btn main wide">{t('Bewaren')}</button>
  </form>
}
// A night without the watch still counts for sleep debt and rhythm. If Garmin
// delivers that night later, its measurement takes over.
export function NightTimes({ done }: { done: () => void }) {
  const { book, date, puls } = useApp(), day = book.day(date), own = windowOf(day), usual = regularity(book, date), time = (m: number | undefined, other: number) => at(m ?? other).padStart(5, '0')
  const [f, set] = useState({ from: time(own ? day.sleepStart : usual.starts?.center, 1380), to: time(own ? day.sleepEnd : usual.ends?.center, 420), awake: day.awake ? String(day.awake) : '' }), [wrong, warn] = useState('')
  const minute = (v: string) => { const [h, m] = v.split(':').map(Number); return h * 60 + m }, from = minute(f.from), to = minute(f.to), awake = Math.round(decimal(f.awake) ?? 0), sleep = wrap(to - from) - awake
  return <form className="stack" onSubmit={e => {
    e.preventDefault()
    if (!Number.isFinite(sleep) || awake < 0 || sleep < 60 || sleep > 960) return warn(t('Kijk de tijden nog eens na.'))
    void puls.editDay(date, d => ({ ...d, sleepStart: from, sleepEnd: to, sleep, awake: f.awake.trim() ? awake : undefined }))
    done()
  }}>
    <p className="sub">{t('De nacht die eindigde op {date}.', { date: dayDate(date) })}</p>
    <div className="row"><Field label={t('In slaap')}><input type="time" required value={f.from} onChange={e => set({ ...f, from: e.target.value })} /></Field><Field label={t('Wakker')}><input type="time" required value={f.to} onChange={e => set({ ...f, to: e.target.value })} /></Field></div>
    <Field label={t('Wakker gelegen, in minuten')}><input inputMode="numeric" value={f.awake} onChange={e => set({ ...f, awake: e.target.value })} /></Field>
    <p className="small">{Number.isFinite(sleep) && sleep >= 60 && sleep <= 960 ? t('Dat is {time} slaap.', { time: span(sleep) }) : ''}</p>
    {wrong && <p role="alert" className="bad">{wrong}</p>}
    <button className="btn main wide">{t('Bewaren')}</button>
  </form>
}
export function Temperature({ done }: { done: () => void }) {
  const { book, date, puls } = useApp(), old = book.day(date).thermometer
  const [c, set] = useState(old ? num(old.celsius, 1) : ''), [site, where] = useState<(typeof sites)[number]>(old?.site ?? 'Oor'), [wrong, warn] = useState('')
  const names = { Oor: t('Oor'), Mond: t('Mond'), Oksel: t('Oksel'), Voorhoofd: t('Voorhoofd'), Rectaal: t('Rectaal'), Anders: t('Anders') }
  return <form className="stack" onSubmit={e => {
    e.preventDefault()
    const v = decimal(c)
    if (!v || v < 33 || v > 43) return warn(t('Vul een temperatuur in tussen 33 en 43 graden.'))
    void puls.editDay(date, d => ({ ...d, thermometer: { celsius: v, site, time: new Date().toTimeString().slice(0, 5) } }))
    done()
  }}>
    <p className="sub">{t('Een echte thermometer meet je lichaam. De huidtemperatuur van je horloge is iets anders.')}</p>
    <Field label={t('Temperatuur')}><span className="with"><input inputMode="decimal" value={c} onChange={e => set(e.target.value)} /><span className="sub">°C</span></span></Field>
    <Field label={t('Waar gemeten')}><select value={site} onChange={e => where(e.target.value as typeof site)}>{sites.map(s => <option key={s} value={s}>{names[s]}</option>)}</select></Field>
    {wrong && <p role="alert" className="bad">{wrong}</p>}
    <button className="btn main wide">{t('Bewaren')}</button>
  </form>
}
export function ManualActivity({ done }: { done: () => void }) {
  const { puls, today, go } = useApp()
  const [f, set] = useState({ sport: 'Hardlopen' as Sport, name: '', date: today, clock: '18:00', h: '', m: '', km: '', hr: '', rpe: '5' }), [wrong, warn] = useState('')
  const text = (k: 'h' | 'm' | 'km' | 'hr') => ({ inputMode: 'decimal' as const, value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ ...f, [k]: e.target.value }) })
  return <form className="stack" onSubmit={e => {
    e.preventDefault()
    const sec = ((decimal(f.h) ?? 0) * 60 + (decimal(f.m) ?? 0)) * 60, km = decimal(f.km), hr = decimal(f.hr)
    if (!(sec >= 60 && sec <= 200000)) return warn(t('Vul een duur in.'))
    if ((km != null && (km <= 0 || km > 1000)) || (hr != null && (hr < 40 || hr > 230)) || !/^\d{4}-\d{2}-\d{2}$/.test(f.date) || f.date > today) return warn(t('Kijk de andere waarden nog eens na.'))
    const a: Activity = { id: 'm' + crypto.randomUUID().slice(0, 18), date: f.date, clock: f.clock || '12:00', sport: f.sport, name: f.name.trim() || sportName(f.sport), sec, rpe: Number(f.rpe), ...(km ? { km } : {}), ...(hr ? { hr } : {}) }
    void puls.addActivity(a)
    done()
    go('activiteit', { arg: a.id })
  }}>
    <Field label={t('Sport')}><select value={f.sport} onChange={e => set({ ...f, sport: e.target.value as Sport })}>{sports.map(s => <option key={s} value={s}>{sportName(s)}</option>)}</select></Field>
    <Field label={t('Naam')}><input value={f.name} maxLength={120} placeholder={sportName(f.sport)} onChange={e => set({ ...f, name: e.target.value })} /></Field>
    <div className="row"><Field label={t('Datum')}><input type="date" value={f.date} max={today} onChange={e => set({ ...f, date: e.target.value })} /></Field><Field label={t('Start')}><input type="time" value={f.clock} onChange={e => set({ ...f, clock: e.target.value })} /></Field></div>
    <div className="row"><Field label={t('Uren')}><input {...text('h')} /></Field><Field label={t('Minuten')}><input {...text('m')} /></Field><Field label={t('Afstand (km)')}><input {...text('km')} /></Field></div>
    <Field label={t('Gemiddelde hartslag')}><input {...text('hr')} /></Field>
    <Field label={t('Hoe zwaar was dit?') + ' ' + f.rpe + '/10'}><input type="range" min="1" max="10" value={f.rpe} onChange={e => set({ ...f, rpe: e.target.value })} /></Field>
    {wrong && <p role="alert" className="bad">{wrong}</p>}
    <button className="btn main wide">{t('Bewaren')}</button>
  </form>
}
// Your own list of sets replaces what the watch recognised.
export function Lifts({ activity, done }: { activity: Activity; done: () => void }) {
  const { puls, data } = useApp(), start = activity.lifts?.length ? activity.lifts : activity.fitSets ?? []
  const [rows, set] = useState(start.length ? start.map(l => ({ name: l.name === 'Onbekend' ? '' : l.name, reps: l.reps ? String(l.reps) : '', kg: l.kg ? num(l.kg, l.kg % 1 ? 1 : 0) : '' })) : [{ name: '', reps: '', kg: '' }])
  const known = [...new Set(data.acts.flatMap(a => (a.lifts ?? a.fitSets ?? []).map(l => l.name)).filter(n => n && n !== 'Onbekend'))].slice(0, 80)
  const edit = (i: number, k: 'name' | 'reps' | 'kg', v: string) => set(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)))
  return <form className="stack" onSubmit={e => {
    e.preventDefault()
    const lifts = rows.flatMap((r): Lift[] => { const reps = decimal(r.reps), kg = decimal(r.kg); return r.name.trim() ? [{ name: r.name.trim().slice(0, 80), ...(reps && reps > 0 && reps < 1000 ? { reps: Math.round(reps) } : {}), ...(kg && kg > 0 && kg < 1000 ? { kg } : {}) }] : [] })
    void puls.editActivity(activity.id, a => ({ ...a, lifts: lifts.length ? lifts : undefined }))
    done()
  }}>
    <datalist id="lift-names">{known.map(n => <option key={n} value={n} />)}</datalist>
    {rows.map((r, i) => <div key={i} className="row" style={{ gap: 8, alignItems: 'end' }}>
      <span className="grow"><Field label={i ? '' : t('Oefening')}><input list="lift-names" aria-label={t('Oefening')} value={r.name} onChange={e => edit(i, 'name', e.target.value)} /></Field></span>
      <span style={{ width: 66 }}><Field label={i ? '' : t('Keer')}><input inputMode="numeric" aria-label={t('Keer')} value={r.reps} onChange={e => edit(i, 'reps', e.target.value)} /></Field></span>
      <span style={{ width: 76 }}><Field label={i ? '' : 'kg'}><input inputMode="decimal" aria-label="kg" value={r.kg} onChange={e => edit(i, 'kg', e.target.value)} /></Field></span>
      <button type="button" className="icon" aria-label={t('Set wissen')} onClick={() => set(rows.length > 1 ? rows.filter((_, j) => j !== i) : [{ name: '', reps: '', kg: '' }])}><Trash2 size={18} /></button>
    </div>)}
    <button type="button" className="link" onClick={() => set([...rows, { ...(rows.at(-1) ?? { name: '', reps: '', kg: '' }) }])}><Plus size={18} />{t('Nog een set')}</button>
    <button className="btn main wide">{t('Bewaren')}</button>
  </form>
}
