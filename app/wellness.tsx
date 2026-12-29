/** @jsxImportSource ./i18n */
import {useChoice} from './choice'
import { useState, type ReactNode } from 'react'
import {
  Sparkles,
  BatteryCharging,
  BicepsFlexed,
  ChevronRight,
  Check,
  PencilLine,
  Zap,
  HeartPulse,
  Clock3,
  Trash2,
  ArrowUpRight,
  ArrowDownRight,
  RefreshCw,
} from 'lucide-react'
import { HealthLinks } from './quick-links'
import { EnergyToday, SleepToday } from './day-detail'
import { DailyCoach } from './coach'
import { SleepCoach } from './routines'
import { Monitor, AgePanel } from './monitor'
import { ConditionLink } from './condition-panel'
import { healthTabs, useApp } from './context'
import { Basis, SourcesLink } from './evidence'
import { SleepPanel, TemperaturePanel } from './night'
import { FitnessPanel } from './fitness'
import {
  type Feeling,
  number,
  daysFor,
  actsFor,
  values,
  show,
  dur,
  pct,
  label,
  sum,
  avg,
  shift,
  delta,
  metricLabels as ml,
} from './core'
import { Seg, IntraDay } from './analysis'
import { Curve, Meter, metricIcon, iconFor, sportColor } from './visuals'
import { dayInsight, level, net, signalList, dimensions, weekly, patterns } from './insights'
import { sportName } from './sports'
export function CheckIn() {
  const { date, checkin, real, demo } = useApp()
  const original = real.days.find((d) => d.date === date)?.feeling
  const [rating, set] = useState<Partial<Feeling>>(original || {})
  const [confirm, ask] = useState(false)
  const done = dimensions.filter(([key]) => rating[key] != null).length
  return (
    <>
      <h2 id="modalHeading">Hoe voel je je?</h2>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          if (done === 4) checkin({ note: '', ...rating } as Feeling)
        }}
      >
        <p className="caption">
          {label(date, 'full')} · Kies per rij een score van 1 tot 10. Vul dit liefst elke dag rond hetzelfde
          uur in.
        </p>
        {demo && (
          <p className="demoNotice">
            Na het bewaren zie je je eigen gegevens. De voorbeelden verdwijnen uit beeld.
          </p>
        )}
        {dimensions.map(([key, title, low, high, c]) => (
          <div
            key={key}
            className="rating"
            style={{ '--tone': c } as React.CSSProperties}
            role="group"
            aria-label={title}
          >
            <div className="row">
              <b>{title}</b>
              <strong style={{ color: c }}>{rating[key] != null ? rating[key] + '/10' : '–'}</strong>
            </div>
            <div className="ratingKeys">
              {Array.from({ length: 10 }, (_, i) => (
                <button
                  type="button"
                  aria-label={title + ' ' + (i + 1)}
                  key={i}
                  aria-pressed={rating[key] === i + 1}
                  className={i + 1 < (rating[key] ?? 0) ? 'under' : ''}
                  onClick={() => set((p) => ({ ...p, [key]: i + 1 }))}
                >
                  {i + 1}
                </button>
              ))}
            </div>
            <div className="row">
              <small>{low}</small>
              <small>{high}</small>
            </div>
          </div>
        ))}
        <label className="control">
          Notitie (optioneel)
          <textarea
            rows={2}
            placeholder="Wat valt je vandaag op?"
            maxLength={800}
            value={rating.note || ''}
            onChange={(e) => set({ ...rating, note: e.target.value })}
          />
        </label>
        <button className="btn" disabled={done < 4}>
          <Check size={18} />
          {done < 4 ? done + ' van 4 ingevuld' : 'Check-in bewaren'}
        </button>
        {original && (
          <button
            className={confirm ? 'btn danger' : 'link red'}
            type="button"
            onClick={() => (confirm ? checkin() : ask(true))}
          >
            <Trash2 size={16} />
            {confirm ? 'Ja, deze check-in verwijderen' : 'Check-in verwijderen'}
          </button>
        )}
      </form>
    </>
  )
}

export function DayBrief() {
  const { data, day, pref, open, go } = useApp()
  const f = day.feeling,
    hints = dayInsight(data, day, pref.sleep)
  return (
    <section className="box daybrief">
      <button className="row full moodBtn" onClick={() => open('checkin')}>
        <span className="softIcon">
          <BicepsFlexed size={22} />
        </span>
        <div className="wide">
          <b>{f ? 'Kracht ' + f.strength + '/10 · Energie ' + f.energy + '/10' : 'Hoe sterk voel je je?'}</b>
          <small>
            {f
              ? 'Frisse benen ' + f.legs + '/10 · Motivatie ' + f.drive + '/10'
              : 'Doe je dagelijkse check-in'}
          </small>
        </div>
        {f ? <PencilLine size={18} color="var(--green)" /> : <span className="quick">Invullen</span>}
      </button>
      <button className="row full briefBtn" onClick={() => go('Herstel','Energie')}>
        <Sparkles color="var(--violet)" size={19} />
        <div className="wide">
          <b>Mijn energieverloop</b>
          <small>{hints[f ? 1 : 0] || 'Bekijk je energie, slaap, gevoel en trainingsbelasting.'}</small>
        </div>
        <ChevronRight size={18} />
      </button>
    </section>
  )
}

export function RecoveryHub({ children }: { children: ReactNode }) {
  const { date, today, connected, demo, request, busy, go, section } = useApp()
  const navigate = (i: number) => go('Herstel', healthTabs[i])
  const menu = ['Coach','Energie','Slaap','Monitor','Leeftijd','Training','Fitness'] as const
  const active = section==='Temperatuur'?'Monitor':section
  return (
    <div className="stack wellness">
      {section === 'Energie' && <EnergyReport navigate={navigate} />}
      {section === 'Coach' && <DailyCoach/>}
      {section === 'Monitor' && <Monitor/>}
      {section === 'Leeftijd' && <AgePanel/>}

      {section === 'Slaap' && <><SleepToday/><SleepCoach/><SleepPanel/>{children}</>}
      {section === 'Temperatuur' && <><button className="link" onClick={()=>go('Herstel','Monitor')}>Gezondheidsmonitor</button><TemperaturePanel/></>}
      {section === 'Training' && <><ConditionLink/><Training/></>}
      {section === 'Fitness' && <FitnessPanel/>}

      <div className="recoveryTabs">
        <Seg opts={[...menu]} value={menu.findIndex(x=>x===active)} change={i=>go('Herstel',menu[i])} />
      </div>
      {date < today && connected && !demo && (
        <button className="btn quiet" disabled={!!busy} onClick={() => void request('', false, 28, date)}>
          <RefreshCw size={17} />
          Metingen t.e.m. {label(date, 'full')} ophalen
        </button>
      )}
      <div className="row wrap">
        <small>Metingen en tips voor volwassenen. Geen medische beoordeling.</small>
        <SourcesLink/>
      </div>
    </div>
  )
}
function FeelStrip() {
  const { day, open } = useApp()
  const f = day.feeling
  return (
    <div className="box pad stack">
      <div className="row">
        <h2 className="inline">
          <BicepsFlexed color="var(--blue)" size={22} />
          Mijn gevoel
        </h2>
        {f && (
          <button className="link" onClick={() => open('checkin')}>
            Wijzig <PencilLine size={16} />
          </button>
        )}
      </div>
      {f ? (
        <div className="feelingCols">
          {dimensions.map(([key, name, , , color]) => (
            <div key={key}>
              <small>{name}</small>
              <div>
                <b style={{ color }}>{f[key]}</b> / 10
              </div>
              <Meter value={f[key]} max={10} color={color} />
            </div>
          ))}
        </div>
      ) : (
        <>
          <p>
            Hoe sterk voel je je? Geef ook je energie, de frisheid van je benen en je motivatie een score.
          </p>
          <button className="btn" onClick={() => open('checkin')}>
            <PencilLine size={18} />
            Check-in invullen
          </button>
        </>
      )}
      {f?.note && <p translate="no" className="moodNote">{f.note}</p>}
    </div>
  )
}

function EnergyReport({ navigate }: { navigate: (i: number) => void }) {
  const { data, day, date, open, pref } = useApp()
  const balance = net(day)
  const hints = dayInsight(data, day, pref.sleep)
  const traces = day.batteryReadings?.map(p=>p.value) ?? values((day.energy || []).map((x) => x ?? undefined))
  const high = day.peakBattery ?? (traces.length ? Math.max(...traces) : undefined)
  const low = day.lowBattery ?? (traces.length ? Math.min(...traces) : undefined)
  const signals = signalList(data, day).filter((s) => s.v != null)
  const prev = daysFor(data, date, 28)
  const [chart, pick] = useChoice('wellness.chart',0)
  const graphOpts = ['Body Battery', 'Bij opstaan', 'Opgeladen', 'Verbruikt']
  const series = prev.map((d) => [level(d), d.wakeBattery, d.charged, d.drained][chart])
  const stats = weekly(data, date)
  return (
    <>
      <EnergyToday key={day.date}/>
      <HealthLinks items={['Coach','Slaap','Monitor']}/>
      <div className="columns even">
        <div className="box pad stack batteryPanel">
          <div className="row">
            <h2 className="inline"><BatteryCharging size={23} color="var(--mint)" />Dagbalans</h2>
            <button className="link" onClick={()=>open('metric','battery')}>Details <ChevronRight size={16}/></button>
          </div>
          {balance!=null&&<div className="netDelta"><b>{delta(balance,0)} pt</b><small>Sinds middernacht</small></div>}
          {(high != null || low != null || day.wakeBattery != null) && (
            <div className="summary">
              <div>
                <small>Bij opstaan</small>
                <b>{number(day.wakeBattery)}</b>
              </div>
              <div>
                <small>Hoogste</small>
                <b>{number(high)}</b>
              </div>
              <div>
                <small>Laagste</small>
                <b>{number(low)}</b>
              </div>
            </div>
          )}
          {(day.charged != null || day.drained != null) && (
            <div className="row energyFlux">
              <button className="inline" onClick={() => open('metric', 'charged')}>
                <ArrowUpRight size={18} color="var(--green)" /> Geladen <b>{number(day.charged)}</b>
              </button>
              <button className="inline" onClick={() => open('metric', 'drained')}>
                <ArrowDownRight size={18} color="var(--orange)" /> Verbruikt <b>{number(day.drained)}</b>
              </button>
            </div>
          )}
          <small>Body Battery schat je energiereserve op 100.</small>
        </div>
        <div className="box pad stack">
          <h2 className="inline">
            <Sparkles size={21} color="var(--violet)" />
            Wat valt op?
          </h2>
          {hints.length ? (
            <ul className="insightList">
              {hints.slice(0,1).map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          ) : (
            <p>
              Je eerste vergelijking verschijnt na veertien meetdagen.
            </p>
          )}
          <button className="link" onClick={() => navigate(3)}>
            Bekijk je trainingsweek
          </button>
          <Basis ids={['self','hrv','wear','band']}/>
        </div>
      </div>
      <div className="columns even">
        <div className="stack">
          <button className="box pad row full" onClick={() => navigate(3)}>
            <div className="wide">
              <h3>{dur(stats.total)} sport in 7 dagen</h3>
              <small>
                {stats.list.length} activiteiten · {stats.active} sportdagen
                {stats.change != null ? ' · ' + delta(stats.change, 0) + '% t.o.v. normaal' : ''}
              </small>
            </div>
            <ChevronRight color="var(--green)" size={18} />
          </button>
        </div>
        <div className="box pad stack">
          <h2>Jouw persoonlijke bereik</h2>
          {signals.length ? (
            <div>
              {signals.map(({ key: k, v, n, ref }) => (
                <button key={k} className="signalLine full" onClick={() => open('metric', k)}>
                  <div className="row">
                    <span className="inline">
                      {metricIcon(k, 17)}
                      {ml[k][0]}
                    </span>
                    <b>
                      {show(k, v)} {ml[k][1]}
                    </b>
                  </div>
                  {ref ? (
                    <>
                      <div className="rail">
                        <i style={{ left: ref.start + '%', width: Math.max(1, ref.end - ref.start) + '%' }} />
                        <b style={{ left: ref.marker + '%', background: ml[k][2] }} />
                      </div>
                      <div className="row">
                        <small>
                          {show(k, ref.lo)} – {show(k, ref.hi)} · {n} dagen
                        </small>
                        <small>
                          {ref.pos === 'binnen' ? 'Binnen bereik' : ref.pos === 'lager' ? 'Lager' : 'Hoger'}
                        </small>
                      </div>
                    </>
                  ) : (
                    <small>{n} van 14 eerdere metingen</small>
                  )}
                </button>
              ))}
            </div>
          ) : (
            <button className="btn quiet" onClick={() => open('connect')}>
              Garmin Connect
            </button>
          )}
          <p className="caption">
            De band toont het robuuste bereik rond je mediaan over de 28 dagen hiervoor. De stip is de gekozen
            dag. Vanaf 14 metingen maken we de vergelijking. Een dag die nog loopt kan afwijken.
          </p>
        </div>
      </div>
      <div className="columns even">
        <div className="box pad stack">
          <div className="row">
            <h2>Energie</h2>
            <select
              aria-label="Energietrend"
              className="period"
              value={chart}
              onChange={(e) => pick(+e.target.value)}
            >
              {graphOpts.map((x, i) => (
                <option key={i} value={i}>
                  {x}
                </option>
              ))}
            </select>
          </div>
          <Curve
            key={chart} tone={chart<2?'energy':undefined} domain={chart<2?[0,100]:undefined}
            list={series}
            color={['var(--mint)', 'var(--blue)', 'var(--sky)', 'var(--orange)'][chart]}
            ticks={prev.map((x) => label(x.date))}
            format={(n) => number(n) + ' pt'}
          />
          <small>
            28 dagen · {values(series).length} metingen · Gemiddeld {number(avg(series))} pt
          </small>
        </div>
        <IntraDay energyFirst/>
      </div>
      <p className="caption">
        Deze vergelijkingen zijn bedoeld voor sportinzicht. Ze voorspellen je prestaties niet en geven geen
        medische beoordeling.
      </p>
    </>
  )
}
function Training() {
  const { data, date, open, go, choose } = useApp()
  const s = weekly(data, date)
  const [mode, pick] = useChoice('wellness.mode1',0)
  const colors = ['var(--neutral-zone)', 'var(--blue)', 'var(--mint)', 'var(--orange)', 'var(--rose)']
  const max = Math.max(1, ...s.byDay.map((d) => (mode ? d.load || 0 : d.sec)))
  const recent = s.list[0]
  const lead = s.list.filter((a) => !!a.load).sort((a, b) => b.load! - a.load!)[0]
  const zoneCount = s.list.filter((a) => sum(a.zones || []) > 0).length
  const top = Array.from(new Set(s.list.map(sportName)))
    .map((name) => {
      const items = s.list.filter((a) => sportName(a) === name)
      return { name, items, time: sum(items.map((a) => a.sec)) }
    })
    .sort((a, b) => b.time - a.time)
  const [focus, show] = useState(27)
  const selected = s.byDay[focus]
  return (
    <>
      <div className="columns even">
        <div className="box pad stack">
          <div className="row">
            <h2 className="inline">
              <Clock3 color="var(--green)" size={22} />
              Je voorbije week
            </h2>
            <small>
              {label(s.start)} – {label(date)}
            </small>
          </div>
          <div className="stat">{dur(s.total)}</div>
          {s.change != null ? (
            <p>
              Dat is{' '}
              <b className="green">
                {s.change === 0
                  ? 'evenveel als'
                  : number(Math.abs(s.change)) + '% ' + (s.change > 0 ? 'meer' : 'minder') + ' dan'}
              </b>{' '}
              je weekgemiddelde van {dur(s.ref)} in de 4 weken ervoor.
            </p>
          ) : (
            <p className="caption">
              Voor een vergelijking gebruiken we vier eerdere weken met voldoende trainingsgegevens.
            </p>
          )}
          <div className="summary">
            <div>
              <small>Activiteiten</small>
              <b>{s.list.length}</b>
            </div>
            <div>
              <small>Sportdagen</small>
              <b>{s.active} / 7</b>
            </div>
            <div>
              <small>Belasting</small>
              <b>{s.loads.length ? number(sum(s.loads)) + ' pt' : '–'}</b>
            </div>
          </div>
          {top.length > 0 && (
            <div>
              {top.map((t) => {
                const sport = t.items[0].sport,
                  I = iconFor(sport)
                return (
                  <div key={t.name} className="loadSport">
                    <div className="row">
                      <span className="inline">
                        <I size={18} color={sportColor(sport)} />
                        {t.name}
                        <small>× {t.items.length}</small>
                      </span>
                      <b>{dur(t.time)}</b>
                    </div>
                    <Meter value={t.time} max={s.total} color={sportColor(sport)} />
                  </div>
                )
              })}
            </div>
          )}
          <small>
            De belasting telt de Garmin-punten op van {s.loads.length} van de {s.list.length} activiteiten.
            Sporttijd omvat alle geregistreerde duren.
          </small>
        </div>
        <div className="box pad stack">
          <div className="row wrap">
            <h2>Vier weken</h2>
            <Seg opts={['Tijd', 'Belasting']} value={mode} change={pick} />
          </div>
          <div className="row">
            <span>{label(selected.date, 'full')}</span>
            <b className="green">
              {mode
                ? selected.load == null
                  ? 'Geen score'
                  : number(selected.load) + ' pt'
                : dur(selected.sec)}
            </b>
          </div>
          <div className="weekBars">
            {s.byDay.map((d, i) => {
              const v = mode ? d.load : d.sec
              return (
                <button
                  key={d.date}
                  aria-label={label(d.date) + ' ' + (mode ? number(v) + ' punten' : dur(v))}
                  aria-pressed={i === focus}
                  onClick={() => show(i)}
                >
                  <span
                    style={{
                      height: (v ? Math.max(3, (100 * v) / max) : 1.5) + '%',
                      background: !v
                        ? 'var(--bar-idle)'
                        : i === focus
                          ? 'var(--bar-active)'
                          : i >= 21
                            ? 'var(--green)'
                            : '#5087a4',
                    }}
                  />
                </button>
              )
            })}
          </div>
          <div className="row">
            {s.byDay
              .filter((_, i) => i % 7 === 0 || i === 27)
              .map((x) => (
                <small key={x.date}>{label(x.date)}</small>
              ))}
          </div>
          <p className="caption">
            Groene balken tonen de laatste 7 dagen. Tik op een dag voor de waarde.{' '}
            {mode
              ? 'Een dagscore verschijnt als al je trainingen die dag een Garmin-belasting hebben.'
              : 'We tonen enkel de geregistreerde sporttijd.'}
          </p>
          <button
            className="link"
            onClick={() => {
              choose(selected.date)
              go('Vandaag')
            }}
          >
            Bekijk {label(selected.date)}
          </button>
        </div>
      </div>
      <div className="columns even">
        <div className="box pad stack">
          <h2 className="inline">
            <HeartPulse color="var(--rose)" size={22} />
            Hartslagzones
          </h2>
          {s.zoneTime ? (
            <>
              <div className="stat">
                {dur(s.hard)} <small>in zone 4 en 5</small>
              </div>
              <div className="zoneBand">
                {s.zones.map((v, i) =>
                  v > 0 ? <span key={i} style={{ flex: v, background: colors[i] }} /> : null,
                )}
              </div>
              {s.zones.map((v, i) => (
                <div className="row" key={i}>
                  <span className="inline">
                    <i className="zoneDot" style={{ background: colors[i] }} />
                    Zone {i + 1}
                  </span>
                  <b>
                    {dur(v)} <small>· {pct(v, s.zoneTime)}%</small>
                  </b>
                </div>
              ))}
              <small>
                Gemeten zonetijd van {zoneCount} van je {s.list.length} activiteiten. Garmin kan per sport
                andere zonegrenzen gebruiken.
              </small>
            </>
          ) : (
            <p>
              Voor de voorbije 7 dagen zijn geen minuten per hartslagzone beschikbaar. Open een activiteit om
              te kijken of er extra meetpunten zijn.
            </p>
          )}
        </div>
        <div className="box pad stack">
          <h2>Trainingen met impact</h2>
          {recent && (
            <p className="caption">
              Je laatste geregistreerde training in deze week was op {label(recent.date)} om {recent.clock}.
            </p>
          )}
          {lead && (
            <p>
              De meeste belastingspunten kwamen van <b>{lead.name}</b> ({number(lead.load)} pt).
            </p>
          )}
          {s.list.map((a) => (
            <button
              key={a.id}
              className="row full impactLine"
              onClick={() => open('activity', undefined, a.id)}
            >
              <div className="wide">
                <b translate="no">{a.name}</b>
                <small>
                  {label(a.date)} · {sportName(a)} · {dur(a.sec)}
                </small>
              </div>
              <strong>{a.load != null ? number(a.load) + ' pt' : '–'}</strong>
              <ChevronRight size={16} />
            </button>
          ))}
          <button className="link" onClick={() => go('Activiteiten')}>
            Alle activiteiten
          </button>
        </div>
      </div>
      <SessionEnergy />
    </>
  )
}
function SessionEnergy() {
  const { data, date, open } = useApp()
  const [i, period] = useChoice('wellness.i1',1)
  const all = actsFor(data, shift(date, 1 - [28, 84, 365][i]), date)
  const measured = all.filter((a) => a.batteryChange != null)
  const bySport = Array.from(new Set(measured.map(sportName)))
    .map((name) => {
      const items = measured.filter((a) => sportName(a) === name)
      return {
        name,
        n: items.length,
        change: avg(items.map((a) => a.batteryChange))!,
        duration: avg(items.map((a) => a.sec || undefined)),
        color: sportColor(items[0].sport),
      }
    })
    .sort((a, b) => b.n - a.n)
  return (
    <div className="box pad stack">
      <div className="row wrap">
        <h2 className="inline">
          <Zap color="var(--green)" size={22} />
          Energie per sport
        </h2>
        <Seg opts={['28 dagen', '84 dagen', '1 jaar']} value={i} change={period} />
      </div>
      {measured.length > 0 ? (
        <>
          <p className="caption">
            Gemiddelde verandering in je Body Battery tijdens een training. Garmin deelt dit voor{' '}
            {measured.length} van de {all.length} activiteiten. De duur en intensiteit kunnen per sport
            verschillen.
          </p>
          <div className="columns even">
            <div>
              {bySport.map((r) => (
                <div key={r.name} className="energySport">
                  <div className="row">
                    <b>{r.name}</b>
                    <b style={{ color: r.color }}>{delta(r.change, 0, 1)} pt</b>
                  </div>
                  <small>
                    {r.n}× · gemiddeld {dur(r.duration)}
                  </small>
                  <Meter
                    value={Math.abs(r.change)}
                    max={Math.max(1, ...bySport.map((s) => Math.abs(s.change)))}
                    color={r.color}
                  />
                </div>
              ))}
            </div>
            <div className="stack">
              <h3>Recent gemeten</h3>
              {measured.slice(0, 4).map((a) => (
                <button
                  key={a.id}
                  onClick={() => open('activity', undefined, a.id)}
                  className="row impactLine full"
                >
                  <div className="wide">
                    <b translate="no">{a.name}</b>
                    <small>
                      {label(a.date, 'full')} · {dur(a.sec)}
                    </small>
                  </div>
                  <b>{delta(a.batteryChange, 0)} pt</b>
                  <ChevronRight size={16} />
                </button>
              ))}
            </div>
          </div>
        </>
      ) : (
        <p className="caption">
          Geen Body Battery-veranderingen bij je trainingen in deze periode. Deze vergelijking verschijnt als
          Garmin die waarden per activiteit deelt.
        </p>
      )}
    </div>
  )
}
export function Journal() {
  const { data, date, pref, choose } = useApp()
  const [i, select] = useChoice('wellness.i2',1),
    [windowIndex, period] = useChoice('wellness.windowIndex1',1)
  const [dim, name, , , color] = dimensions[i]
  const n = [7, 28, 84][windowIndex]
  const days = daysFor(data, date, n)
  const logs = days.filter((d) => d.feeling).reverse()
  const series = days.map((d) => d.feeling?.[dim])
  const rows = patterns(data, date, dim, pref.sleep)
  const before = avg(daysFor(data, shift(date, -n), n).map((d) => d.feeling?.[dim]))
  const mean = avg(series)
  return (
    <>
      <div className="columns even">
        <div className="stack">
          <FeelStrip />
          <div className="box pad stack">
            <div className="row">
              <h2>Mijn dagboek</h2>
              <select
                className="period"
                aria-label="Score in mijn dagboek"
                value={i}
                onChange={(e) => select(+e.target.value)}
              >
                {dimensions.map(([k, t], j) => (
                  <option key={k} value={j}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <Seg opts={['7 dagen', '28 dagen', '84 dagen']} value={windowIndex} change={period} />
            <div className="row">
              <b style={{ color }}>{name}</b>
              <small>{logs.length} check-ins</small>
            </div>
            <Curve
              key={i + '-' + n}
              list={series}
              color={color}
              ticks={days.map((d) => label(d.date))}
              format={(v) => number(v) + ' / 10'}
            />
            {mean != null && (
              <p className="caption">
                Gemiddeld {number(mean, 1)}/10.{' '}
                {before != null
                  ? 'Verschil met de vorige ' + n + ' dagen is ' + delta(mean, before, 1) + ' punt.'
                  : ''}
              </p>
            )}
          </div>
        </div>
        <div className="stack">
          <div className="box pad stack">
            <h2>Wat hangt samen met je gevoel?</h2>
            <p className="caption">
              Gemiddelde score voor {name.toLowerCase()} over de laatste 84 dagen. Kies een andere score bij
              Mijn dagboek om te vergelijken.
            </p>
            {rows.map((row) => (
              <div key={row.title} className="pattern">
                <h3>{row.title}</h3>
                {[row.left, row.right].map((t, j) => {
                  const v = j === 0 ? row.a : row.b,
                    count = j === 0 ? row.x : row.y
                  return (
                    <div className="loadSport" key={t}>
                      <div className="row">
                        <span>
                          {t} <small>· {count}×</small>
                        </span>
                        <b>{row.enough ? number(v, 1) + '/10' : '–'}</b>
                      </div>
                      {row.enough && <Meter value={v || 0} max={10} color={j ? '#7993b5' : color} />}
                    </div>
                  )
                })}
                {!row.enough && <small>Vanaf 3 check-ins per groep zie je het verschil.</small>}
              </div>
            ))}
            <small>
              Je slaapdoel is {dur(pref.sleep * 3600)}. Alleen gekoppelde metingen tellen mee. Een samenhang
              bewijst geen oorzaak. Voor Body Battery splitsen we de ochtenden rond je eigen mediaan.
            </small>
            <Basis ids={['self','diary','wear']}/>
          </div>
        </div>
      </div>
      <div className="box pad stack">
        <h2>Je check-ins</h2>
        {!logs.length && <p>Na je eerste check-in verschijnen hier je scores en notities.</p>}
        {logs.map((d) => (
          <button className="journalRow full" key={d.date} onClick={() => choose(d.date)}>
            <div className="row">
              <b>{label(d.date, 'full')}</b>
              <ChevronRight size={17} />
            </div>
            <div className="logValues">
              {dimensions.map(([key, title, , , tone]) => (
                <span key={key}>
                  {title} <b style={{ color: tone }}>{d.feeling![key]}</b>
                </span>
              ))}
            </div>
            {d.feeling?.note && <p translate="no" className="moodNote">{d.feeling.note}</p>}
          </button>
        ))}
      </div>
    </>
  )
}
