/** @jsxImportSource ./i18n */
import {StepWeek} from './step-chart'
import {rollingHRV} from './reference'
import {useChoice} from './choice'
import {batteryPlot} from './battery-plot'
import {clockTime} from './device'
import {categories,missing} from './metrics'
import { useState } from 'react'
import {
  SlidersHorizontal,
  Target,
  ChevronRight,
  MoonStar,
  Check,
  Plus,
} from 'lucide-react'
import { useApp } from './context'
import {
  type Key,
  type Activity,
  metricLabels as ml,
  number,
  show,
  label,
  dur,
  sum,
  avg,
  delta,
  monday,
  range,
  shift,
  actsFor,
  daysFor,
  values,
  speed,
  dt,
  keys,
} from './core'
import { matches, options } from './sports'
import { Basis } from './evidence'
import { WeekGoals } from './day-detail'
import { WeekPlan } from './coach'
import { Curve, metricIcon } from './visuals'
import { TileGrid, Nothing, GoalsList, ListRow } from './dashboard'
export function Seg({ opts, value, change }: { opts: string[]; value: number; change: (v: number) => void }) {
  return (
    <div className="seg">
      {opts.map((t, i) => (
        <button
          type="button"
          className={value === i ? 'on' : ''}
          aria-pressed={i === value}
          key={t}
          onClick={() => change(i)}
        >
          {t}
        </button>
      ))}
    </div>
  )
}
export function DataLine({ name, val, color }: { name: string; val: string; color?: string }) {
  return (
    <div className="row listline">
      <span>{name}</span>
      <b style={{ color }}>{val}</b>
    </div>
  )
}
const nDays = [7, 28, 84]
export function MetricReport({ k, stepAnchor }: { k: Key, stepAnchor?: string }) {
  const { data, date: currentDate, day,connected,demo,go } = useApp()
  const [picked, setPicked] = useState(stepAnchor)
  const date = k === 'steps' && picked ? picked : currentDate
  const [i, change] = useChoice('analysis.i1',1),
    n = nDays[i]
  const days = daysFor(data, date, n),
    list = days.map((d) => d[k]),
    numbers = values(list),
    mean = avg(list)
  const [name, unit, c, hint] = ml[k],
    previous = avg(daysFor(data, shift(date, -n), n).map((d) => d[k]))
  const fmt = (v: number) => show(k, v) + ' ' + unit
  const usable = days.filter((d) => d[k] != null)
  const [history, expand] = useState(false)
  return (
    <>
      <h2 id="modalHeading" className="inline">
        {metricIcon(k, 24)}
        {name}
      </h2>
      <div className="stack">
        {k === 'steps' ? <StepWeek detailed anchor={date} onPick={setPicked}/> : <div>
          <small>{label(date, 'full')}</small>
          <div className="stat">
            {show(k, day[k])} <small>{unit}</small>
          </div>
        </div>}
        {['sleep','deep','light','rem','awake','score'].includes(k)&&
          <button className="btn quiet" onClick={()=>go('Herstel','Slaap')}><MoonStar size={17}/>Slaapritme en fasen</button>}
        {k!=='steps'&&day[k]==null&&<small className="missingTip">{missing(k,connected,demo)}</small>}
        {k==='hrv'&&<details className="pMore"><summary>HRV · gemiddelde van 7 nachten</summary>
          <Curve list={rollingHRV(data,date,n).map(x=>x.value)} ticks={days.map(d=>label(d.date))} color="var(--blue)" format={n=>number(n,1)+' ms'}/>
          <small>Elke waarde vereist zeven opeenvolgende nachtmetingen. Garmin kan een eigen gemiddelde rapporteren.</small>
          <Basis ids={['hrvWeek','hrv']}/>
        </details>}
        {k==='hrv'&&day.hrvReadings?.length&&<div className="inset">
          <h3>HRV tijdens je slaap</h3>
          <Curve list={day.hrvReadings.map(r=>r.value)} ticks={day.hrvReadings.map(r=>clockTime(r.at))} color="var(--teal)" format={n=>number(n)+' ms'}/>
        </div>}
        {['rest','low','high','battery'].includes(k)&&<IntraDay energyFirst={k==='battery'}/>}
        <Seg opts={nDays.map((d) => d + ' dagen')} value={i} change={change} />
        <Curve key={n} tone={k==='battery'?'energy':k==='stress'?'stress':k==='score'?'score':['rest','low','high'].includes(k)?'pulse':undefined}
          domain={['battery','stress','score'].includes(k)?[0,100]:undefined} list={list} color={c} format={fmt} ticks={days.map((d) => label(d.date))} />
        {numbers.length > 0 && (
          <>
            <div className="summary">
              {[
                ['Laagste', Math.min(...numbers)],
                ['Gemiddeld', mean],
                ['Hoogste', Math.max(...numbers)],
              ].map(([title, v]) => (
                <div key={title}>
                  <small>{title}</small>
                  <b>{show(k, v as number)}</b>
                </div>
              ))}
            </div>
            <p className="caption">
              Op {numbers.length} van de {n} dagen gemeten.{' '}
              {previous != null && (
                <>
                  Gemiddelde over de voorgaande {n} dagen <b>{fmt(previous)}</b>.
                </>
              )}
            </p>
          </>
        )}
        <p>{hint}</p>
        {(k==='vo2General' || k==='vo2') && <Basis ids={['oxygen','vo2Garmin']}/>}
        {k==='temp' && <Basis ids={['wrist','device']}/>}
        {['sleep','deep','light','rem','score','awake'].includes(k) && <Basis ids={['stages','wear']}/>}
        {k==='hrv' && <Basis ids={['hrv']}/>}
        {!!usable.length && (
          <div>
            <button className="link" onClick={() => expand(!history)}>
              {history ? 'Verberg waarden' : 'Bekijk alle waarden'}
            </button>
            {history &&
              usable
                .slice()
                .reverse()
                .map((d) => <DataLine key={d.date} name={label(d.date, 'full')} val={fmt(d[k]!)} />)}
          </div>
        )}
      </div>
    </>
  )
}
export function Measures() {
  const { day, open, favoriteKeys, pin, close, toast } = useApp()
  const [select, setSelect] = useState(false),
    [chosen, pick] = useState<Key[]>(favoriteKeys)

  return (
    <>
      <h2 id="modalHeading">Alle metingen</h2>
      <div className="stack">
        <div className="row wrap">
          <p className="caption">
            {select
              ? 'Kies vier metingen voor je dagoverzicht.'
              : 'Tik op een waarde om de trend te bekijken.'}
          </p>
          <button className="btn quiet" onClick={() => setSelect(!select)}>
            <SlidersHorizontal size={17} />
            {select ? 'Annuleren' : 'Overzicht aanpassen'}
          </button>
        </div>
        {select && (
          <button
            className="btn sticky"
            disabled={chosen.length !== 4}
            onClick={() => {
              pin(chosen)
              close()
              toast('Overzicht aangepast.')
            }}
          >
            Bewaren ({chosen.length}/4)
          </button>
        )}
        {categories.map(([name,group])=><section className="measurementGroup" key={name}>
          <h3>{name}</h3>
          {group.map((k) => (
            <button
              key={k}
              className="row listline full"
              onClick={() => {
                if (!select) open('metric', k)
                else pick(chosen.includes(k) ? chosen.filter((v) => v !== k) : [...chosen, k])
              }}
              disabled={select && chosen.length >= 4 && !chosen.includes(k)}
            >
              <span className="inline">
                {metricIcon(k, 19)}
                {ml[k][0]}
              </span>
              {select ? (
                chosen.includes(k) ? (
                  <Check color="var(--green)" size={20} />
                ) : (
                  <Plus size={20} />
                )
              ) : (
                <b className="inline">
                  {show(k, day[k])} {day[k] != null && k !== 'steps' ? ml[k][1] : ''}
                  <ChevronRight size={16} />
                </b>
              )}
            </button>
          ))}
        </section>)}
      </div>
    </>
  )
}
export function IntraDay({ energyFirst = false }: { energyFirst?: boolean }) {
  const { day, date } = useApp()
  const hasEnergy = !!(day.batteryReadings?.length || day.energy?.some(x=>x!=null))
  const hasPulse = day.pulse?.some(x=>x!=null)
  const [choice, change] = useChoice(energyFirst ? 'analysis.energy' : 'analysis.i2',energyFirst ? 1 : 0,[0,1])
  if (!hasPulse && !hasEnergy) return null
  const i = !hasEnergy ? 0 : !hasPulse ? 1 : choice
  const battery = i ? batteryPlot(day,true) : undefined
  const unit = i ? ' / 100' : ' bpm'
  const ticks = battery?.ticks ?? Array.from(
    { length: 144 },
    (_, j) => String(Math.floor(j / 6)).padStart(2, '0') + ':' + String((j % 6) * 10).padStart(2, '0'),
  )
  const list = battery?.list ?? (day.pulse ?? []).map((x) => x ?? undefined)
  const numbers = values(list)
  return (
    <div className="box pad stack">
      <div className="row wrap">
        <h2>Door de dag heen</h2>
        {hasPulse && hasEnergy ? (
          <Seg opts={['Hartslag', 'Body Battery']} value={i} change={change} />
        ) : (
          <small>{i ? 'Body Battery' : 'Hartslag'}</small>
        )}
      </div>
      <Curve
        key={date+'-'+i}
        timeAxis={battery?.timeAxis}
        list={list}
        color={i ? ml.battery[2] : ml.rest[2]} tone={i?'energy':'pulse'} domain={i?[0,100]:undefined}
        ticks={ticks}
        format={(n) => number(n) + unit}
      />
      {!!numbers.length && (
        <div className="row wrap">
          <span className="caption">{label(date)} · {battery?.caption ?? 'per 10 min'}</span>
          <span>
            {number(Math.min(...numbers))} – {number(Math.max(...numbers))}
            {unit}
          </span>
        </div>
      )}
    </div>
  )
}
export function Recovery() {
  const { data, date, day, open, pref, choose } = useApp()
  const history = daysFor(data, shift(date, -1), 28)
  const diff = day.sleep != null ? Math.round(day.sleep - 60 * pref.sleep) : undefined
  const base = day.hrvLow && day.hrvHigh ? ([day.hrvLow, day.hrvHigh] as [number, number]) : undefined
  const recent = daysFor(data, date, 28)
  const measured = recent.filter((d) => d.sleep != null)
  const nightGap = sum(measured.map((d) => Math.max(0, pref.sleep * 60 - d.sleep!)))
  return (
    <div className="stack">
      <div className="columns even">
        <div className="box pad stack">
          <div className="row">
            <h2 className="inline">
              <MoonStar color={ml.sleep[2]} />
              Je nacht
            </h2>
            <button className="link" onClick={() => open('metric', 'sleep')}>
              Slaaptrend <ChevronRight size={16} />
            </button>
          </div>
          <div className="row">
            <div>
              <div className="stat">{show('sleep', day.sleep)}</div>
              <span className="caption">
                {diff == null
                  ? 'Geen slaapduur'
                  : diff === 0
                    ? 'Slaapdoel bereikt'
                    : dur(Math.abs(diff) * 60) + (diff > 0 ? ' boven' : ' onder') + ' je doel'}
              </span>
            </div>
            <button className="score" onClick={() => open('metric', 'score')}>
              <b>{number(day.score)}</b> Slaapscore
            </button>
          </div>
          <p className="caption">De band schat je slaapfasen. Bekijk de trend en hoe uitgerust je je voelt, zonder een vast percentage diepe slaap na te streven.</p>
          <Basis ids={['stages','wear']}/>
        </div>
        <div className="box pad stack">
          <h2>Je nacht in context</h2>
          <p className="caption">Vergelijk {label(date)} met het gemiddelde van de 28 dagen ervoor.</p>
          <div>
            <div className="row listline capline">
              <span>Meting</span>
              <span>Dag · Gemiddeld</span>
            </div>
            {(['battery', 'rest', 'hrv', 'stress', 'sleep'] as Key[]).map((k) => (
              <button className="row full listline" key={k} onClick={() => open('metric', k)}>
                <span className="inline">
                  {metricIcon(k, 18)} {ml[k][0]}
                </span>
                <b>
                  {show(k, day[k])} <span className="muted"> · {show(k, avg(history.map((d) => d[k])))}</span>
                </b>
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="columns even">
        <div className="box pad stack">
          <h2 className="inline">{metricIcon('hrv', 24)}Hartslagvariabiliteit</h2>
          <Curve
            list={recent.map((d) => d.hrv)}
            color={ml.hrv[2]}
            ticks={recent.map((d) => label(d.date))}
            format={(n) => number(n) + ' ms'}
            baseline={base}
          />
          <p className="caption">
            Nachtgemiddelden over 28 dagen.
            {base &&
              ' De gekleurde band toont je actuele Garmin-bereik van ' +
                base[0] +
                ' tot ' +
                base[1] +
                ' ms voor het weekgemiddelde.'}{' '}
            {day.hrvAvg != null && 'Weekgemiddelde ' + number(day.hrvAvg) + ' ms.'}
          </p>
        </div>
        <div className="box pad stack">
          <h2>Slaapdoel over 28 dagen</h2>
          {measured.length ? (
            <>
              <div className="stat">
                {measured.filter((d) => d.sleep! >= pref.sleep * 60).length}{' '}
                <small>van {measured.length} nachten gehaald</small>
              </div>
              <div className="nights">
                {recent.map((d) => (
                  <button
                    key={d.date}
                    aria-label={label(d.date) + ' ' + show('sleep', d.sleep)}
                    onClick={() => choose(d.date)}
                    style={{
                      background: d.sleep == null ? '' : d.sleep >= pref.sleep * 60 ? 'var(--night-goal)' : 'var(--night-short)',
                    }}
                  >
                    {dt(d.date).getDate()}
                  </button>
                ))}
              </div>
              <p className="caption">
                Groen betekent dat je je doel van {dur(pref.sleep * 3600)} haalde. Op de paarse nachten sliep
                je samen {dur(nightGap * 60)} minder dan gepland. Grijze dagen hebben geen meting.
              </p>
            </>
          ) : (
            <Nothing />
          )}
        </div>
      </div>
      <IntraDay />
      <h2>Meer dagmetingen</h2>
      <TileGrid items={['steps', 'cal', 'ox', 'breath', 'high', 'low', 'vo2', 'temp']} />
      <p className="caption">
        Metingen hangen af van je toestel en welke gegevens Garmin deelt. Gebruik ze voor sportinzicht. Ze
        geven geen medische beoordeling.
      </p>
    </div>
  )
}
export function Goals() {
  const { pref, date, data, settings, toast } = useApp()
  const rows = range(date, 84),
    trained = new Set(data.acts.map((a) => a.date))
  const [day, select] = useState(date)
  const onDay = data.acts.filter((a) => a.date === day)
  return (
    <div className="stack">
      <WeekGoals/>
      <WeekPlan/>
      <div className="columns even">
        <div className="box pad stack">
          <h2 className="inline">
            <Target color="var(--green)" />
            Voortgang
          </h2>
          <p className="caption">
            {label(monday(date))} tot en met {label(date)} · dagdoelen voor {label(date)}
          </p>
          <GoalsList />
        </div>
        <form
          className="box pad stack"
          onSubmit={(e) => {
            e.preventDefault()
            const f = new FormData(e.currentTarget)
            settings({ ...pref, ...Object.fromEntries([...f.entries()].map(([k, v]) => [k, Number(v)])) })
            toast('Je doelen zijn bewaard.')
          }}
        >
          <h2>Doelen instellen</h2>
          <p className="caption">Kies je eigen streefwaarden. Je week begint op maandag.</p>
          {(
            [
              ['km', 'Fietsafstand per week', 'km', 3000],
              ['mins', 'Sporttijd per week', 'min', 10080],
              ['times', 'Trainingen per week', 'keer', 100],
              ['steps', 'Stappen per dag', 'stappen', 120000],
              ['sleep', 'Slaap per nacht', 'uur', 24],
            ] as const
          ).map(([k, title, u, max]) => (
            <label key={k} className="row field">
              <span>
                {title} <small>({u})</small>
              </span>
              <input
                type="number"
                step={k === 'sleep' ? 0.25 : 1}
                min={1}
                required
                max={max}
                name={k}
                defaultValue={pref[k]}
              />
            </label>
          ))}
          <button className="btn">Doelen opslaan</button>
        </form>
      </div>
      <div className="box pad stack">
        <div className="row wrap">
          <h2>Trainingskalender</h2>
          <small>{rows.filter((d) => trained.has(d)).length} sportdagen in 12 weken</small>
        </div>
        <div className="calendar">
          {rows.map((d) => (
            <button
              key={d}
              className={(trained.has(d) ? 'trained ' : '') + (day === d ? 'chosen' : '')}
              aria-label={label(d)}
              onClick={() => select(d)}
            >
              {dt(d).getDate()}
            </button>
          ))}
        </div>
        <div className="row">
          <b>{label(day, 'full')}</b>
          <span className="caption">
            {onDay.length ? dur(sum(onDay.map((a) => a.sec))) : 'Geen activiteit'}
          </span>
        </div>
        {onDay.map((a) => (
          <ListRow key={a.id} a={a} />
        ))}
      </div>
    </div>
  )
}
function insight(data: ReturnType<typeof useApp>['data'], date: string, n: number, k: Key, limit: number) {
  const rows = daysFor(data, date, n).filter((d) => d[k] != null),
    long: number[] = [],
    other: number[] = []
  const trained = new Map<string, number>()
  for (const a of data.acts) trained.set(a.date, (trained.get(a.date) || 0) + a.sec)
  for (const d of rows) {
    const vol = trained.get(shift(d.date, -1)) || 0
    if (vol >= limit * 60) long.push(d[k]!)
    else if (vol > 0) other.push(d[k]!)
  }
  return { long, other }
}
export function Trends() {
  const { date, data, open } = useApp()
  const [i, setI] = useChoice('trends.period',1),
    [metric, pick] = useChoice<Key>('analysis.metric1','hrv'),
    [sport, filter] = useChoice('analysis.sport1','Alle sporten'),
    [m, choose] = useChoice('analysis.m1',0),
    [out, setOut] = useChoice<Key>('analysis.out1','sleep')
  const n = nDays[i],
    start = shift(date, 1 - n),
    endPrev = shift(start, -1)
  const d = daysFor(data, date, n),
    before = daysFor(data, endPrev, n)
  const current = actsFor(data, start, date).filter((a) => matches(a, sport))
  const previous = actsFor(data, shift(start, -n), endPrev).filter((a) => matches(a, sport))
  const modes = [
    'Afstand',
    'Duur',
    'Stijging',
    'Activiteiten',
    'Gem. vermogen',
    'Gem. hartslag',
    'Gem. snelheid',
  ]
  const form = (v: number | undefined, j: number) =>
    v == null
      ? '–'
      : j === 1
        ? dur(v)
        : number(v, [0, 6].includes(j) ? 1 : 0) + [' km', '', ' m', '', ' W', ' bpm', ' km/u'][j]
  const total = (a: Activity[], j: number) => {
    if(j===6){
      if(sport==='Alle sporten')return
      const valid=a.filter(r=>r.sec>0&&r.km!=null&&r.km>0)
      return valid.length?3600*sum(valid.map(r=>r.km))/sum(valid.map(r=>r.sec)):undefined
    }
    const arr = a.map((r) => [r.km, r.sec, r.climb, 1, r.power, r.hr, speed(r)][j])
    return j > 3 ? avg(arr) : a.length && !values(arr).length ? undefined : sum(arr)
  }
  const avg1 = avg(d.map((x) => x[metric])),
    avg2 = avg(before.map((x) => x[metric]))
  const { long, other } = insight(data, date, n, out, 90)
  const name = ml[out][0].toLowerCase()
  return (
    <div className="stack">
      <div className="row wrap">
        <Seg opts={nDays.map((x) => x + ' dagen')} value={i} change={setI} />
        <span className="caption">
          {label(start, 'full')} – {label(date, 'full')}
        </span>
      </div>
      <div className="columns even">
        <div className="box pad stack">
          <div className="row">
            <h2>Training</h2>
            <select
              className="period"
              aria-label="Sport"
              value={sport}
              onChange={(e) => filter(e.target.value)}
            >
              {['Alle sporten', ...options(data.acts)].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
          <div className="row">
            <div className="stat slim">{form(total(current, m), m)}</div>
            <select aria-label="Trainingsmeting" value={m} onChange={(e) => choose(+e.target.value)}>
              {modes.map((s, j) => (
                <option value={j} key={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          {m===6&&sport==='Alle sporten'?<Nothing text="Kies één sport om de snelheid te vergelijken."/>:current.length ? (
            <Curve
              key={m + sport + i}
              list={d.map((day) =>
                total(
                  current.filter((a) => a.date === day.date),
                  m,
                ),
              )}
              color="var(--green)"
              ticks={d.map((x) => label(x.date))}
              format={(v) => form(v, m)}
            />
          ) : (
            <Nothing text="Geen activiteiten voor deze selectie." />
          )}
          <p className="caption">
            Voorgaande {n} dagen <b>{previous.length ? form(total(previous, m), m) : '–'}</b>.{' '}
            {m===6?'Totale afstand gedeeld door de totale tijd binnen dezelfde sport.':m > 3
              ? 'Het gemiddelde telt elke activiteit met deze meting één keer.'
              : 'Dagen zonder geregistreerde activiteit tellen als nul.'}
          </p>
        </div>
        <div className="box pad stack">
          <div className="row">
            <h2>Dagmetingen</h2>
            <select
              className="period"
              aria-label="Dagmeting"
              value={metric}
              onChange={(e) => pick(e.target.value as Key)}
            >
              {keys.filter(k => !['hrvHigh', 'hrvLow', 'hrvAvg'].includes(k)).map((k) => (
                <option key={k} value={k}>
                  {ml[k][0]}
                </option>
              ))}
            </select>
          </div>
          <div className="row">
            <div className="stat slim">
              {show(metric, avg1)} <small>{ml[metric][1]}</small>
            </div>
            <small>gemiddeld</small>
          </div>
          <Curve
            key={metric + i}
            list={d.map((x) => x[metric])}
            color={ml[metric][2]}
            ticks={d.map((x) => label(x.date))}
            format={(v) => show(metric, v) + ' ' + ml[metric][1]}
          />
          <p className="caption">
            Gemiddelde in de voorgaande {n} dagen <b>{show(metric, avg2)}</b>.{' '}
            {values(d.map((x) => x[metric])).length} dagmetingen in de gekozen periode.
          </p>
        </div>
      </div>
      <div className="columns even">
        <div className="box pad">
          <h2>Vergeleken met de vorige periode</h2>
          <div className="row listline capline">
            <span>{sport}</span>
            <span>Nu · Vorige</span>
          </div>
          {modes.map((x, j) => (
            <button
              key={x}
              className="row listline full"
              onClick={() => {
                choose(j)
                window.scrollTo({ top: 0, behavior: 'smooth' })
              }}
            >
              <span>{x}</span>
              <b>
                {current.length ? form(total(current, j), j) : '–'}{' '}
                <span className="muted"> · {previous.length ? form(total(previous, j), j) : '–'}</span>
              </b>
            </button>
          ))}
        </div>
        <div className="box pad stack">
          <h2>Na een lange trainingsdag</h2>
          <p>Hoe verschilt je volgende nacht na korte en lange sportdagen? Alle sporten tellen mee.</p>
          <Seg
            opts={['Slaapduur', 'HRV', 'Rustpols']}
            value={['sleep', 'hrv', 'rest'].indexOf(out)}
            change={(j) => setOut((['sleep', 'hrv', 'rest'] as Key[])[j])}
          />
          <div>
            {[long, other].map((xs, j) => (
              <DataLine
                key={j}
                name={(j ? 'Korter dan 90 min' : 'Minstens 90 min') + ' · ' + xs.length + '×'}
                val={xs.length ? show(out, avg(xs)) + ' ' + ml[out][1] : '–'}
              />
            ))}
          </div>
          {long.length >= 3 && other.length >= 3 ? (
            <p>
              Gemiddeld verschil in {name} na lange dagen{' '}
              <b>
                {delta(avg(long), avg(other))} {out === 'sleep' ? 'min' : ml[out][1]}
              </b>
              . Dit toont een verband in jouw gegevens. Andere factoren kunnen meespelen.
            </p>
          ) : (
            <p className="caption">
              Met minstens drie gemeten nachten in elke groep toont Puls het verschil. Vergroot eventueel de
              periode.
            </p>
          )}
          <button className="link" onClick={() => open('metric', out)}>
            Bekijk de dagwaarden
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
    </div>
  )
}
