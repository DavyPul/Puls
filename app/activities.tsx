/** @jsxImportSource ./i18n */
import {locale} from './locale'
import {useChoice} from './choice'
import {Comparison,Series,Weather} from './workout-detail'
import {rank} from './ride'
import {ClimbPanel,CyclingReport,type RideWeather} from './cycling-detail'
import {RunDetails,RunRecords} from './run-details'
import {RecoveryCard} from './personal-ui'
import {weightAt} from './personal'
import {ActivityRoute} from './track'
import {Permissions} from './share'

import { RecentSports } from './quick-links'
import { sessionEffort } from './guidance'
import { workoutFacts, liftGroups, sessionWeek, shortTime, peakPower } from './overview'
import { Trio } from './day-detail'
import { sessionStats, isFitness } from './health'
import { ArchiveCard } from './install'
import { matches, options, sportName } from './sports'
import { useMemo, useState } from 'react'
import { ActivityMap } from './activity-map'
import {
  type Activity,
  number,
  dur,
  sum,
  avg,
  delta,
  values,
  speed,
  shift,
  label,
} from './core'
import { useApp } from './context'
import { iconFor, sportIcons, sportColor, Meter } from './visuals'
import { ListRow, Nothing } from './dashboard'
import { Seg, DataLine } from './analysis'
import {
  Star,
  Search,
  Trophy,
  GitCompare,
  Trash2,
  ChevronRight,
  SlidersHorizontal,
} from 'lucide-react'
const statNames = [
  'Afstand',
  'Duur',
  'Gem. snelheid',
  'Hoogtemeters',
  'Gem. hartslag',
  'Max. hartslag',
  'Gem. vermogen',
  'Norm. vermogen',
  'Cadans',
  'Energie',
  'Gem. tempo',
]
function stats(a: Activity) {
  return [
    a.km,
    a.sec || undefined,
    speed(a),
    a.climb,
    a.hr,
    a.maxHr,
    a.power,
    a.np,
    a.rpm,
    a.cal,
    a.km && a.km > 0 && a.sec > 0 ? a.sec / a.km : undefined,
  ]
}
const unit = ['km', '', 'km/u', 'm', 'bpm', 'bpm', 'W', 'W', 'rpm', 'kcal', '/km']
function formatStat(j: number, n: number | undefined) {
  if (n == null) return '–'
  if (j === 1) return dur(n, true)
  if (j === 10)
    return Math.floor(Math.round(n) / 60) + ':' + String(Math.round(n) % 60).padStart(2, '0') + ' /km'
  return number(n, [0, 2].includes(j) ? 1 : 0) + ' ' + unit[j]
}
export function Activities() {
  const { data, legs, date, today, open, demo, go, loadingArchive, archive } = useApp()
  const [scope, setScope] = useChoice('activities.scope1',0)
  const all = scope === 1 && legs.length ? legs : data.acts
  const [sport, filter] = useChoice('activities.sport1','Alle sporten'),
    [days, setDays] = useChoice('activities.days1',0),
    [month, setMonth] = useChoice('activities.month1',0),
    [measure, pick] = useChoice('activities.measure1',0),
    [q, search] = useState(''),
    [fav, favorite] = useChoice('activities.fav1',false),
    [count, more] = useState(16),
    [sort, order] = useChoice('activities.sort1',0)
  const years = Array.from(new Set(all.map((a) => a.date.slice(0, 4))))
    .sort()
    .reverse()
  const from = days > 0 ? shift(date, -days) : ''
  function period(n: number) {
    setMonth(0)
    setDays(n)
    more(16)
  }
  const query = q.toLowerCase().trim()
  const matching = useMemo(() => all.filter(
    (a) =>
      a.date <= date &&
      matches(a, sport) &&
      (!fav || a.favorite) &&
      (!query || (a.name + ' ' + a.date + ' ' + a.sport + ' ' + sportName(a)).toLowerCase().includes(query)),
  ), [all, date, sport, fav, query])
  const selection = [
    scope === 1 && legs.length > 0 && 'Multisport-onderdelen',
    sport !== 'Alle sporten' && sport,
    fav && 'Favorieten',
    query && '‘' + q.trim() + '’',
  ].filter(Boolean).join(' · ')
  const eligible = matching.filter(
    (a) => days < 0 ? a.date.startsWith(String(-days)) : a.date > from,
  )
  const months =
    days < 0
      ? Array.from({ length: 12 }, (_, i) => {
          const entries = eligible.filter((a) => Number(a.date.slice(5, 7)) === i + 1)
          const v =
            measure === 0
              ? sum(entries.map((a) => a.sec))
              : measure === 1
                ? sum(entries.map((a) => a.km))
                : entries.length
          return { i: i + 1, v, n: entries.length }
        })
      : []
  const maxMonth = Math.max(...months.map((m) => m.v), 1)
  const rows = month ? eligible.filter((a) => Number(a.date.slice(5, 7)) === month) : eligible
  if (sort) rows.sort((a, b) => (stats(b)[sort - 1] ?? -1) - (stats(a)[sort - 1] ?? -1))
  const week = sessionWeek(matching,date)
  const [filters, expand] = useChoice('activities.filters',false)
  const filtered = !!(selection || days || sort || month)
  const allKm = sum(rows.map((a) => a.km)),
    sec = sum(rows.map((a) => a.sec))
  return (
    <div className="stack">
      <div className="activityHero">
        <ActivityMap compact sessions={matching} years={years} selection={selection} />
        <div className="stack weekSummary">
          <div className="row"><h2>{date===today?'Deze week':'Week van '+label(week.start)}</h2>
            <button className="link" onClick={()=>go('Doelen')}>Doelen <ChevronRight size={17}/></button>
          </div>
          <Trio rows={[[scope===1&&legs.length?'Onderdelen':'Trainingen',String(week.rows.length)],['Sporttijd',shortTime(week.minutes)],['Afstand',week.distance==null?'–':number(week.distance,1)+' km']]}/>
          {week.missing>0&&<small>De duur van {week.missing} {week.missing===1?'training ontbreekt.':'trainingen ontbreekt.'}</small>}
          {demo&&<button className="link" onClick={()=>open('klimtest')}>Test vijf Vlaamse hellingen</button>}
          <div className="workTools">
      <div className="row wrap gap">
        <div className="tools">
          <button className="btn quiet" onClick={() => open('records')}>
            <Trophy size={18} color="var(--gold)" />
            Records
          </button>
          <button className="btn quiet" onClick={() => open('compare')}>
            <GitCompare size={18} />
            Vergelijk
          </button>
        </div>
      </div>
          </div>
        </div>
      </div>
      {!demo && (loadingArchive || archive?.next!=null) && <ArchiveCard compact/>}
      <div className="row wrap sessionsHeading">
        <h2>{filtered?'Selectie':'Recente trainingen'}</h2>
        <button className="link" aria-controls="activityFilters" aria-expanded={filters} onClick={()=>expand(!filters)}>
          <SlidersHorizontal size={17}/>{filters?'Sluit filters':filtered?'Filters actief':'Filters'}
        </button>
      </div>
      <div id="activityFilters" hidden={!filters}>
      <div className="stack">
      {legs.length > 0 && (
        <div>
          <Seg
            opts={['Activiteiten', 'Multisport-onderdelen']}
            value={scope}
            change={(i) => {
              setScope(i)
              filter('Alle sporten')
              period(0)
              search('')
              favorite(false)
              more(16)
            }}
          />
          {scope === 1 && (
            <p className="caption">
              Deze onderdelen zijn in de totale duur van je multisportsessies opgenomen. Ze tellen één keer
              mee.
            </p>
          )}
        </div>
      )}
      <div className="box pad filters">
        <label className="search">
          <Search size={19} />
          <input
            aria-label="Activiteit zoeken"
            type="search"
            placeholder="Zoek op naam of datum"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <select aria-label="Sport" value={sport} onChange={(e) => filter(e.target.value)}>
          {['Alle sporten', ...options(all)].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <select aria-label="Periode" value={days} onChange={(e) => period(+e.target.value)}>
          {[0, 7, 28, 84, 365].map((d) => (
            <option key={d} value={d}>
              {d ? d + ' dagen' : 'Alle datums'}
            </option>
          ))}
          {years.map((year) => (
            <option key={year} value={-Number(year)}>
              {year}
            </option>
          ))}
        </select>
        <select aria-label="Sortering" value={sort} onChange={(e) => order(+e.target.value)}>
          {['Nieuwste eerst', 'Verste eerst', 'Langste eerst', 'Snelste eerst', 'Meeste klimmeters'].map(
            (x, i) => (
              <option key={i} value={i}>
                {x}
              </option>
            ),
          )}
        </select>
        {!demo && (
          <button
            className="iconbtn"
            aria-label="Alleen favorieten"
            aria-pressed={fav}
            onClick={() => favorite(!fav)}
          >
            <Star size={19} color={fav ? 'var(--gold)' : 'currentColor'} fill={fav ? 'var(--gold)' : 'none'} />
          </button>
        )}
      </div>
      {filtered&&<button className="link" onClick={()=>{filter('Alle sporten');period(0);setScope(0);favorite(false);search('');order(0)}}>Alle filters wissen</button>}
      </div>
      </div>
      {days < 0 && (
        <div className="box pad stack">
          <div className="row wrap">
            <h2>
              {month
                ? new Date(-days, month - 1, 1).toLocaleDateString(locale, {
                    month: 'long',
                    year: 'numeric',
                  })
                : 'Sportjaar ' + -days}
            </h2>
            <select
              aria-label="Meting per maand"
              className="period"
              value={measure}
              onChange={(e) => pick(+e.target.value)}
            >
              <option value="0">Sporttijd</option>
              <option value="1">Afstand</option>
              <option value="2">Activiteiten</option>
            </select>
          </div>
          <div className="yearBars">
            {months.map((m) => {
              const name = new Date(-days, m.i - 1, 1).toLocaleDateString(locale, { month: 'long' })
              return (
                <button
                  aria-pressed={month === m.i}
                  aria-label={
                    name +
                    ' · ' +
                    (measure === 0
                      ? dur(m.v)
                      : measure === 1
                        ? number(m.v, 1) + ' km'
                        : m.n + ' activiteiten')
                  }
                  key={m.i}
                  disabled={!m.n}
                  onClick={() => {
                    setMonth(month === m.i ? 0 : m.i)
                    more(16)
                  }}
                >
                  <span>
                    <i style={{ height: Math.max(3, (100 * m.v) / maxMonth) + '%' }} />
                  </span>
                  {name[0].toUpperCase()}
                </button>
              )
            })}
          </div>
          {month ? (
            <button className="link" onClick={() => setMonth(0)}>
              Toon het hele jaar
            </button>
          ) : (
            <small>Tik op een maand om je activiteiten en totalen hieronder te bekijken.</small>
          )}
        </div>
      )}
      {(filters||filtered)&&<div className="summary summaryBox">
        <div>
          <small>Activiteiten</small>
          <b>{rows.length}</b>
        </div>
        <div>
          <small>Afstand</small>
          <b>{allKm ? number(allKm, 1) + ' km' : '–'}</b>
        </div>
        <div>
          <small>Sporttijd</small>
          <b>{rows.length&&!sec?'–':shortTime(sec/60)}</b>
        </div>
      </div>}
      <div className="columns sessionsColumns">
        <div className="box list">
          {rows.slice(0, count).map((a) => (
            <ListRow key={a.id} a={a} />
          ))}
          {!rows.length && (
            <Nothing text="Geen activiteiten gevonden. Probeer een andere periode of sport." />
          )}
          {rows.length > count && (
            <button className="link more" onClick={() => more(count + 20)}>
              Meer tonen ({rows.length - count})
            </button>
          )}
        </div>
        <div className="stack">
          {!demo && !loadingArchive && archive?.next==null && <ArchiveCard/>}
          <div className="box pad stack">
            <h2>Sportverdeling</h2>
            {Array.from(new Set(rows.map(sportName))).map((s) => {
              const r = rows.filter((a) => sportName(a) === s),
                I = iconFor(r[0].sport),
                c = sportColor(r[0].sport),
                v = sum(r.map((a) => a.sec))
              return (
                !!r.length && (
                  <button key={s} onClick={() => filter(s === sport ? 'Alle sporten' : s)}>
                    <div className="row">
                      <span className="inline">
                        <I size={19} color={c} />
                        {s} <small>× {r.length}</small>
                      </span>
                      <b>{dur(v)}</b>
                    </div>
                    <Meter value={v} max={sec} color={c} />
                  </button>
                )
              )
            })}
            {!rows.length && <p>Geen tijd geregistreerd.</p>}
          </div>
          <div className="box pad">
            <h3>Trainingscijfers</h3>
            <DataLine
              name="Hoogtemeters"
              val={
                values(rows.map((a) => a.climb)).length ? number(sum(rows.map((a) => a.climb))) + ' m' : '–'
              }
            />
            <DataLine name="Gem. duur" val={dur(avg(rows.map((a) => a.sec || undefined)))} />
            <DataLine name="Actieve dagen" val={String(new Set(rows.map((a) => a.date)).size)} />
            <DataLine
              name="Langste afstand"
              val={allKm ? number(Math.max(...values(rows.map((a) => a.km))), 1) + ' km' : '–'}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
function TrainingReport({a}:{a:Activity}) {
  const {rows,volume}=sessionStats(a)
  const load=sessionEffort(a)
  const peak=a.sport==='Fietsen'?peakPower(a.points??[]):undefined
  return <>
    {rows.length>0&&<div className="inset strengthTable">
      <div><small>Oefening</small><small>Sets × reps</small><small>Gewicht</small></div>
      {liftGroups(rows).map((r,i)=><div key={i}>
        <b>{r.name}</b><span>{r.count} × {r.reps??'–'}</span><span>{r.kg==null?'–':r.kg.toLocaleString(locale)+' kg'}</span>
      </div>)}
    </div>}
    {(volume.kg!=null||peak!=null||a.maxHr!=null||a.hr!=null||a.power!=null||load!=null)&&<section className="sessionEffort">
      <h3>Inspanning</h3>
      <div className="inset">
        {volume.kg!=null&&<DataLine name={volume.n<rows.length?'Volume · '+volume.n+' sets':'Trainingsvolume'} val={number(volume.kg)+' kg'}/>}
        {peak!=null?<DataLine name="Piek in meetpunten" val={number(peak)+' W'}/>:a.maxHr!=null&&<DataLine name="Hoogste hartslag" val={number(a.maxHr)+' bpm'}/>}
        {a.hr!=null&&<DataLine name="Gem. hartslag" val={number(a.hr)+' bpm'}/>}
        {a.power!=null&&<DataLine name="Gem. vermogen" val={number(a.power)+' W'}/>}

        {load!=null&&<DataLine name="Sessiebelasting" val={number(load)+' pt'}/>}
      </div>
    </section>}
  </>
}

export function Detail({ a }: { a: Activity }) {
  const {
      data,
      legs,
      today,
      choose,
      go,
      open,
      edit,
      remove,
      demo,
      cloud,
      pref,
    } = useApp(),
    [confirm, ask] = useState(false)
  const I = sportIcons[a.sport],
    c = sportColor(a.sport),
    numbers = stats(a)

  const [rideWeather,setRideWeather]=useState<RideWeather>()
  const points = a.points || []
  const weighing=weightAt(data,a.date),kg=weighing?.weightKg??pref.weight
  const elapsed=points.at(-1)?.sec
  const pauses=points.reduce((s,p,i)=>s+(p.pauseUntil!=null?Math.max(0,Math.min(p.pauseUntil,points[i+1]?.sec??p.sec)-p.sec):0),0)
  const canCompare=[...data.acts,...legs].some(b=>b.id!==a.id&&sportName(b)===sportName(a))
  const zones = a.zones || [],
    zsum = sum(zones),
    colors = ['var(--neutral-zone)', 'var(--blue)', 'var(--mint)', 'var(--orange)', 'var(--rose)']
  const previous = data.acts
    .filter((b) => sportName(b) === sportName(a) && b.date + b.clock < a.date + a.clock)
    .slice(0, 5)
  const linked = a.garminId ? legs.filter((x) => x.parentId === a.garminId) : []
  const next = shift(a.date, 1),
    morning = data.days.find((d) => d.date === next)
  const diff = avg(previous.map((b) => b.km)),
    power = a.np
  return (
    <>
      <h2 id="modalHeading" translate="no">{a.name}</h2>
      <div className="stack">
        <div className="row">
          <div className="inline">
            <I size={23} color={c} />
            <div>
              <b>{sportName(a)}</b>
              <div className="caption">
                {label(a.date, 'full')} · {a.clock}
              </div>
            </div>
          </div>
          {!demo && (
            <button
              className="iconbtn"
              aria-label="Favoriet"
              aria-pressed={!!a.favorite}
              onClick={() => edit({ ...a, favorite: !a.favorite })}
            >
              <Star size={20} color="var(--gold)" fill={a.favorite ? 'var(--gold)' : 'none'} />
            </button>
          )}
        </div>
        {linked.length > 0 && (
          <div className="inset">
            <h3>Onderdelen</h3>
            {linked.map((x) => (
              <button
                key={x.id}
                className="row full listline"
                onClick={() => open('activity', undefined, x.id)}
              >
                <b>{sportName(x)}</b>
                <span>
                  {dur(x.sec)} · {x.clock}
                </span>
                <ChevronRight size={17} />
              </button>
            ))}
          </div>
        )}
        <Trio rows={workoutFacts(a)}/>
        {a.sport==='Fietsen'&&<CyclingReport a={a} weather={rideWeather}/>}
        <ActivityRoute a={a}/>
        {a.sport==='Fietsen'&&<ClimbPanel a={a}/>}
        {a.sport==='Hardlopen'&&<RunDetails a={a}/>}
        {canCompare&&<button className="btn quiet" onClick={()=>open('compare',undefined,a.id)}><GitCompare size={19}/>Vergelijk met een andere training</button>}
        <Weather a={a} onFlow={a.sport==='Fietsen'?setRideWeather:undefined}/>
        <Permissions a={a}/>
        {points.length && !isFitness(a) ? <Series pts={points}/> : null}
        <TrainingReport a={a}/>

        <RecentSports current={a.id}/>
        <h3>Alle trainingsgegevens</h3>
        <div className="factgrid">
          {numbers.map(
            (v, j) =>
              v != null &&
              (j !== 10 || ['Hardlopen', 'Wandelen'].includes(a.sport)) && (
                <div key={j}>
                  <small>{statNames[j]}</small>
                  <b>{formatStat(j, v)}</b>
                </div>
              ),
          )}
          {elapsed!=null&&elapsed>a.sec+1&&<div><small>Totale tijd</small><b>{dur(elapsed,true)}</b></div>}
          {pauses>0&&<div><small>Pauzes</small><b>{dur(pauses,true)}</b></div>}
          {!!kg && !!a.power && (
            <div>
              <small>Gem. W/kg</small>
              <b>{number(a.power / kg, 2)} W/kg</b>
              <small>{number(kg,1)} kg · {weighing?label(weighing.date):'Profiel'}</small>
            </div>
          )}
          {!!pref.ftp && power != null && a.sport === 'Fietsen' && (
            <>
              <div>
                <small>Intensiteit (NP / FTP)</small>
                <b>{number(power / pref.ftp, 2)}</b>
              </div>
              <div>
                <small>Belasting op vermogen</small>
                <b>{number(100 * (a.sec / 3600) * (power / pref.ftp) ** 2)} pt</b>
              </div>
            </>
          )}
        </div>

        {!!pref.ftp && power != null && a.sport === 'Fietsen' && (
          <p className="caption">
            Belasting is een schatting met je ingestelde FTP van {pref.ftp} W. We vermenigvuldigen de duur in
            uren met 100 en het kwadraat van de intensiteit.
          </p>
        )}
        {[a.load, a.aerobic, a.anaerobic, a.batteryChange].some((x) => x != null) && (
          <div className="inset">
            <h3>Impact van je training</h3>
            {a.load != null && <DataLine name="Garmin-belasting" val={number(a.load) + ' pt'} />}
            {a.aerobic != null && <DataLine name="Aeroob effect" val={number(a.aerobic, 1) + ' / 5'} />}
            {a.anaerobic != null && <DataLine name="Anaeroob effect" val={number(a.anaerobic, 1) + ' / 5'} />}
            {a.batteryChange != null && (
              <DataLine name="Body Battery" val={delta(a.batteryChange, 0) + ' pt'} />
            )}
          </div>
        )}
        {a.km != null && diff != null && (
          <p>
            Afstand ten opzichte van je vorige {previous.length}{' '}
            {previous.length === 1 ? 'activiteit' : 'activiteiten'} in deze sport{' '}
            <b>{delta(a.km, diff, 1)} km</b>.
          </p>
        )}
        <RecoveryCard a={a}/>
        {next <= today && (
          <div className="inset afterSession">
            <h3>De dag erna · {label(next)}</h3>
            {morning?.sleep != null && <DataLine name="Slaap" val={dur(morning.sleep * 60)} />}
            {morning?.wakeBattery != null && (
              <DataLine name="Bij het opstaan" val={number(morning.wakeBattery) + ' / 100'} />
            )}
            {morning?.charged != null && (
              <DataLine name="Opgeladen die dag" val={'+' + number(morning.charged) + ' pt'} />
            )}
            {morning?.rest != null && <DataLine name="Rusthartslag" val={number(morning.rest) + ' bpm'} />}
            {morning?.hrv != null && <DataLine name="HRV" val={number(morning.hrv) + ' ms'} />}
            {morning?.feeling && (
              <DataLine
                name="Kracht · frisse benen"
                val={morning.feeling.strength + '/10 · ' + morning.feeling.legs + '/10'}
              />
            )}
            <button
              className="link"
              onClick={() => {
                choose(next)
                go('Herstel')
              }}
            >
              Bekijk herstel op {label(next)} <ChevronRight size={16} />
            </button>
          </div>
        )}
        {isFitness(a)&&points.length>0&&<Series pts={points}/>}
        {zsum > 0 && (
          <div>
            <h3>Hartslagzones</h3>
            <div className="stagebar">
              {zones.map((n, j) => (
                <span key={j} style={{ flex: n, background: colors[j] }} />
              ))}
            </div>
            {zones.map((n, j) => (
              <DataLine
                key={j}
                name={'Zone ' + (j + 1)}
                color={colors[j]}
                val={dur(n) + ' · ' + number((n * 100) / zsum) + '%'}
              />
            ))}
          </div>
        )}
        {!demo && (
          <>
            {a.note&&<p translate="no">{a.note}</p>}
            <div className="row wrap">
              <button className="link red" onClick={() => ask(!confirm)}>
                <Trash2 size={17} />
                Verwijderen
              </button>
            </div>
            {confirm && (
              <div className="inset stack">
                <p>
                  {cloud.enabled?'Deze activiteit verdwijnt uit je lokale en online gegevens.':'Je verwijdert de lokale kopie.'}
                  {' '}Een volgende import uit Garmin kan deze activiteit opnieuw laden.
                </p>
                <button className="btn danger" onClick={() => remove(a.id)}>
                  Verwijderen bevestigen
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </>
  )
}
export function Compare({ id }: { id?: string }) {
  const { data, legs, today:date } = useApp(),
    all = useMemo(()=>[...data.acts, ...legs].filter((a) => a.date <= date),[data.acts,legs,date])
  const [first, select] = useState(id || all[0]?.id),
    [second, other] = useState('')
  const a = all.find((x) => x.id === first)
  const choices = useMemo(()=>a ? rank(a,all.filter((x) => sportName(x) === sportName(a) && x.id !== a.id)) : [],[a,all])
  const b = choices.find((x) => x.id === second) || choices[0]
  return (
    <>
      <h2 id="modalHeading">Vergelijk trainingen</h2>
      {!a ? (
        <Nothing />
      ) : (
        <div className="stack">
          {[all, choices].map((xs, i) => (
            <label key={i} className="control">
              {i ? 'Zelfde sport' : 'Eerste activiteit'}
              <select
                disabled={!xs.length}
                value={i ? b?.id : a.id}
                onChange={(e) => {
                  if (i) other(e.target.value)
                  else {
                    select(e.target.value)
                    other('')
                  }
                }}
              >
                {!xs.length && <option>Geen tweede activiteit</option>}
                {xs.map((x) => (
                  <option key={x.id} value={x.id}>
                    {label(x.date, 'full')} · {x.clock} · {x.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
          {b ? (<>
            <Comparison a={a} b={b}/>
            <div className="compare">
              <div>
                <span>Meting</span>
                <b>{label(a.date)}</b>
                <b>{label(b.date)}</b>
              </div>
              {stats(a).map((n, j) => {
                const v = stats(b)[j]
                return (
                  (n != null || v != null) &&
                  (j !== 10 || ['Hardlopen', 'Wandelen'].includes(a.sport)) && (
                    <div key={j}>
                      <span>{statNames[j]}</span>
                      <b>{formatStat(j, n)}</b>
                      <b>{formatStat(j, v)}</b>
                    </div>
                  )
                )
              })}
              {a.km && b.km ? (
                <p className="caption">
                  Verschil van de eerste ten opzichte van de tweede training {delta(a.km, b.km, 1)} km en{' '}
                  {delta(speed(a), speed(b), 1)} km/u.
                </p>
              ) : null}
            </div>
            {a.points?.length&&b.points?.length?<Series pts={a.points} other={b.points}/>:null}
          </>) : (
            <p>Kies een sport met minstens twee activiteiten.</p>
          )}
        </div>
      )}
    </>
  )
}
export function Records() {
  const { data, date, open } = useApp()
  const acts = data.acts.filter((a) => a.date <= date)
  const opts = options(acts),
    [selectedSport, filter] = useChoice('records.sport',opts[0]), sport=opts.includes(selectedSport)?selectedSport:opts[0]
  const list = acts.filter((a) => matches(a, sport))
  const titles = [
    'Langste afstand',
    'Langste duur',
    'Hoogste gemiddelde snelheid',
    'Meeste hoogtemeters',
    '',
    '',
    'Hoogste gemiddelde vermogen',
  ]
  return (
    <>
      <h2 id="modalHeading">Persoonlijke records</h2>
      {sport==='Hardlopen'&&<RunRecords/>}

      {!list.length ? (
        <Nothing />
      ) : (
        <div className="stack">
          <label className="control">
            Sport
            <select value={sport} onChange={(e) => filter(e.target.value)}>
              {opts.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <p className="caption">
            Berekend op {list.length} bewaarde activiteiten tot en met {label(date, 'full')}. Elke meting
            geldt voor een volledige training.
          </p>
          {titles.map((title, i) => {
            if (!title) return null
            const top = list.slice().sort((x, y) => (stats(y)[i] || 0) - (stats(x)[i] || 0))[0],
              n = stats(top)[i]
            return n ? (
              <button
                key={title}
                className="inset record"
                onClick={() => open('activity', undefined, top.id)}
              >
                <span className="inline">
                  <Trophy size={19} color="var(--gold)" />
                  {title}
                </span>
                <b>{formatStat(i, n)}</b>
                <small>
                  {label(top.date)} · {top.name}
                </small>
              </button>
            ) : null
          })}
        </div>
      )}
    </>
  )
}
