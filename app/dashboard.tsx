/** @jsxImportSource ./i18n */
import {StepChart} from './step-chart'
import {CheckPanel,ReportPreview} from './personal-ui'
import {useChoice} from './choice'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {

  ChevronRight,
  HeartPulse, RefreshCw, Sparkles, ScanHeart, MessageCircle, CalendarDays,
  Bike,
  Clock3,
  Activity as Pulse,
  Footprints,
  MoonStar,
  ChartColumnIncreasing,
  Star,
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
  pct,
  monday,
  range,
  shift,
  actsFor,
  daysFor,
  dt,
} from './core'
import { Curve, Meter, sportIcons, metricIcon, sportColor } from './visuals'
import { ConditionLink } from './condition-panel'
import { HealthStrip } from './night'
import {NightSpark} from './sleep-rhythm'
import {SyncStatus} from './sync-status'
import {route} from './route-data'
import {Outline} from './track'
import {missing} from './metrics'
import { Battery, Stadium } from './energy-orb'
import { ArchiveCard } from './install'
import { activityCaption, coachText, signalHistory } from './overview'
import { asTime } from './health'
import { sportName } from './sports'
export function Section({
  name,
  action,
  click,
  children,
}: {
  name: string
  action?: string
  click?: () => void
  children?: ReactNode
}) {
  return (
    <div className="row section">
      <h2>{name}</h2>
      {action ? (
        <button className="link" onClick={click}>
          {action}
          <ChevronRight size={17} />
        </button>
      ) : (
        children
      )}
    </div>
  )
}
export function Nothing({ text = 'Nog geen gegevens voor deze datum.' }: { text?: string }) {
  const { open, demo } = useApp()
  return (
    <div className="absent">
      <span>{text}</span>
      <button className="btn quiet" onClick={() => open(demo ? 'calendar' : 'connect')}>
        {demo ? 'Andere datum' : 'Gegevens toevoegen'}
      </button>
    </div>
  )
}
export function Metric({ k }: { k: Key }) {
  const { data, date, open, day,connected,demo } = useApp()
  const s = daysFor(data, date, 18).map((d) => d[k]),
    v = day[k]
  return (
    <button className="box metric hover" onClick={() => open('metric', k)}>
      <div className="row">
        <span className="metric-name">
          {metricIcon(k)}
          {k==='temp'?<>Huid&shy;temperatuur</>:ml[k][0]}
        </span>
        <ChevronRight size={17} />
      </div>
      <div className="stat">
        {show(k, v)} {v != null && k !== 'steps' && <small>{ml[k][1]}</small>}
      </div>
      {v==null?<small className="missingTip">{missing(k,connected,demo)}</small>:<Curve mini color={ml[k][2]} list={s} />}
    </button>
  )
}
export function TileGrid({ items }: { items: Key[] }) {
  return (
    <div className="tiles">
      {items.map((k) => (
        <Metric k={k} key={k} />
      ))}
    </div>
  )
}
export function ListRow({ a }: { a: Activity }) {
  const { open, today } = useApp()
  const Icon = sportIcons[a.sport], c = sportColor(a.sport)
  const when = a.date === today ? 'Vandaag' : a.date === shift(today,-1) ? 'Gisteren' :
    label(a.date, dt(a.date).getFullYear() === dt(today).getFullYear() ? 'short' : 'full')
  const details = activityCaption(a)
  return (
    <button className="workout" onClick={()=>open('activity',undefined,a.id)}
      aria-label={[a.name,sportName(a),when,a.clock,...details].join(' · ')}>
      <span className="workIcon" style={{color:c}}><Icon size={22}/></span>
      <span className="workMeta">
        <span><b translate="no">{a.name}{a.favorite && <Star size={14} color="var(--gold)" fill="var(--gold)"/>}</b><small>{when}</small></span>
        <span className="workFigures">{(details.length?details:[sportName(a)]).map((part,i)=><span key={i}>{part}</span>)}</span>
      </span>
      <ChevronRight className="muted" size={17}/>
    </button>
  )
}
export function Week() {
  const { data, date } = useApp()
  const [period, setPeriod] = useChoice('dashboard.period1',0),
    [mode, setMode] = useChoice('dashboard.mode1',0,[0,1,2]),
    [selected, setSelected] = useState<number>()
  const start = shift(monday(date), -7 * period),
    dates = range(shift(start, 6), 7)
  const rows = dates.map((d) =>
    data.acts.filter((a) => a.date === d && d <= date && (mode !== 0 || a.sport === 'Fietsen')),
  )
  const bars = rows.map((batch) => sum(batch.map((a) => (mode === 0 ? a.km : mode === 1 ? a.sec : a.climb))))
  const max = Math.max(...bars, 1),
    v = selected == null ? sum(bars) : bars[selected],
    all = selected == null ? rows.flat() : rows[selected]
  const names = ['Fietsafstand', 'Sporttijd', 'Hoogtemeters'],
    I = [Bike, Clock3, ChartColumnIncreasing][mode]
  return (
    <div className="box week pad">
      <div className="row">
        <div className="inline smalltitle">
          <I color="var(--green)" size={22} />
          <select
            aria-label="Weekmeting"
            value={mode}
            onChange={(e) => {
              setMode(+e.target.value)
              setSelected(undefined)
            }}
          >
            {names.map((s, i) => (
              <option key={s} value={i}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <select
          aria-label="Week"
          className="period"
          value={period}
          onChange={(e) => {
            setPeriod(+e.target.value)
            setSelected(undefined)
          }}
        >
          {['Deze week', 'Vorige week', '2 weken terug', '3 weken terug'].map((s, i) => (
            <option key={s} value={i}>
              {s}
            </option>
          ))}
        </select>
      </div>
      <div className="row weekVal">
        <div className="stat">
          {mode === 1 ? dur(v) : number(v, mode === 0 ? 1 : 0)}{' '}
          <small>{mode === 0 ? 'km' : mode === 2 ? 'm' : ''}</small>
        </div>
        {selected != null ? (
          <button className="link" onClick={() => setSelected(undefined)}>
            Hele week
          </button>
        ) : null}
      </div>
      <div className="caption">
        {selected != null && label(dates[selected]) + ' · '}
        {all.length}{' '}
        {mode === 0
          ? all.length === 1
            ? 'rit'
            : 'ritten'
          : all.length === 1
            ? 'activiteit'
            : 'activiteiten'}{' '}
        {mode !== 1
          ? ' · ' + dur(sum(all.map((a) => a.sec)))
          : ' · ' + number(sum(all.map((a) => a.km)), 1) + ' km'}
      </div>
      <div className="bars">
        {dates.map((d, i) => (
          <button
            key={d}
            disabled={d > date}
            onClick={() => setSelected(selected === i ? undefined : i)}
            className={
              (selected == null || i === selected ? '' : 'dim ') +
              (date === d || i === selected ? 'active' : '')
            }
            aria-label={
              label(d) + ' ' + (mode === 1 ? dur(bars[i]) : number(bars[i], 1) + (mode ? ' m' : ' km'))
            }
          >
            <span>
              <i
                className={bars[i] ? 'filled' : ''}
                style={{ height: bars[i] ? Math.max(4, (bars[i] / max) * 98) + '%' : '4px' }}
              />
            </span>
            <small>{label(d, 'day')}</small>
          </button>
        ))}
      </div>
    </div>
  )
}
export function useGoals() {
  const { data, pref, date, day } = useApp()
  const wa = actsFor(data, monday(date), date)
  return [
    {
      title: 'Fietsafstand',
      period: 'week',
      value: sum(wa.filter((a) => a.sport === 'Fietsen').map((a) => a.km)),
      goal: pref.km,
      unit: 'km',
      icon: Bike,
      color: 'var(--green)',
    },
    {
      title: 'Sporttijd',
      period: 'week',
      value: Math.round(sum(wa.map((a) => a.sec)) / 60),
      goal: pref.mins,
      unit: 'min',
      icon: Clock3,
      color: 'var(--blue)',
    },
    {
      title: 'Stappen',
      period: 'dag',
      value: day.steps,
      goal: pref.steps,
      unit: '',
      icon: Footprints,
      color: 'var(--orange)',
    },
    {
      title: 'Slaapduur',
      period: 'nacht',
      value: day.sleep,
      goal: pref.sleep * 60,
      unit: 'min',
      icon: MoonStar,
      color: 'var(--violet)',
    },
    {
      title: 'Trainingen',
      period: 'week',
      value: wa.length,
      goal: pref.times,
      unit: '',
      icon: Pulse,
      color: 'var(--rose)',
    },
  ]
}
export function GoalsList({ limit = 5 }: { limit?: number }) {
  const rows = useGoals()
  return (
    <div className="goalList">
      {rows.slice(0, limit).map((r) => (
        <div key={r.title}>
          <div className="row">
            <span className="inline">
              <r.icon size={18} color={r.color} />
              {r.title}
            </span>
            <span className="goalNumbers">
              {r.value != null ? (
                <b>{r.unit === 'min' ? dur(r.value * 60) : number(r.value, r.unit === 'km' ? 1 : 0)}</b>
              ) : (
                '–'
              )}{' '}
              / {r.unit === 'min' ? dur(r.goal * 60) : number(r.goal)} {r.unit === 'min' ? '' : r.unit}
            </span>
          </div>
          <Meter color={r.color} value={r.value || 0} max={r.goal} />
          {limit > 3 && (
            <small className="caption row">
              <span>Per {r.period}</span>
              {r.value != null
                ? r.value >= r.goal
                  ? 'Doel bereikt'
                  : pct(r.value, r.goal) + '%'
                : 'Nog geen meting'}
            </small>
          )}
        </div>
      ))}
    </div>
  )
}
export function Morning() {
  const {pref,date,today,open,go,data,day}=useApp()
  const [now,setNow]=useState(()=>new Date())
  useEffect(()=>{
    const tick=()=>setNow(new Date())
    const handle=window.setInterval(tick,15000)
    document.addEventListener('visibilitychange',tick)
    return ()=>{window.clearInterval(handle);document.removeEventListener('visibilitychange',tick)}
  },[])
  const h=now.getHours()
  const greeting=h<6?'Hallo':h<12?'Goedemorgen':h<18?'Goedemiddag':'Goedenavond'
  const history=useMemo(()=>signalHistory(data,date,pref),[data,date,pref])
  const stats=[
    ['sleep','Slaap',MoonStar,'var(--violet)','Slaap'],
    ['recovery','Herstel',HeartPulse,'var(--mint)','Coach'],
    ['hrv','HRV',Pulse,'var(--blue)','Monitor']
  ] as const
  return <section className="morning">
    <div className="scenery">
      <Stadium/>
      <h1>{date===today?<>{greeting}, <span translate="no">{pref.name}</span></>:'Dagoverzicht'}</h1>
      <button className="dayPicker" onClick={()=>open('calendar')} aria-label={'Datum wijzigen, '+label(date,'full')}>
        {label(date,'long')}{date===today?<><span>·</span>{asTime(now.getHours()*60+now.getMinutes())}</>:<> {date.slice(0,4)}<CalendarDays size={15}/></>}
      </button>
      <Battery/>
    </div>
    <CheckPanel/>
    <SyncStatus/>
    <div className="dailyStats">
      {stats.map(([key,title,Icon,color,tab])=>{
        const values=history.map(row=>row[key])
        const n=values.at(-1), m=Math.round(n??0)
        return <button key={key} onClick={()=>go('Herstel',tab)}>
          <span><Icon color={color} size={17}/>{title}</span>
          <strong>{n==null?'–':key==='sleep'?
            m<60?<>{m}<small> min</small></>:<>{Math.floor(m/60)}<small> u </small>{String(m%60).padStart(2,'0')}</>:
            <>{number(n)}<small>{key==='hrv'?' ms':' / 100'}</small></>}</strong>
          {key==='sleep'&&day.sleepTimeline?<NightSpark timeline={day.sleepTimeline}/>:values.some(v=>v!=null)?<Curve mini color={color} list={values}/>:<small className="noLine">{key==='recovery'?'Nog te weinig data':'Geen meting'}</small>}
        </button>
      })}
    </div>
  </section>
}

export function CoachLink({title='Puls Coach',text,onClick}:{title?:string;text:string;onClick:()=>void}){
  return <button className="coachLink" onClick={onClick}>
    <span><Sparkles size={20}/><b>{title}</b><ChevronRight size={18}/></span>
    {text}
  </button>
}

function Featured({a}:{a:Activity}){
  const {open}=useApp()
  const model=useMemo(()=>route(a.points??[],a.hrLimits),[a])
  if(!model)return <ListRow a={a}/>
  return <button className="featured" onClick={()=>open('activity',undefined,a.id)}>
    <span><small>{label(a.date)} · {sportName(a)}</small><b translate="no">{a.name}</b>
      <strong>{a.km?number(a.km,1)+' km':dur(a.sec)}</strong>
      <small>{a.km?dur(a.sec):''}{a.hr?' · '+number(a.hr)+' bpm':''}</small></span>
    <Outline model={model} animate/>
  </button>
}
export function Home() {
  const {data,date,go,open,favoriteKeys,pref,day,connected,demo,archive,loadingArchive,busy}=useApp()
  const recent = data.acts.filter((a) => a.date <= date).slice(0, 3)
  const highlight=useMemo(()=>data.acts.filter(a=>a.date<=date).slice(0,3).find(a=>route(a.points??[],a.hrLimits)),[data.acts,date])
  const hasDays = data.days.some((d) => favoriteKeys.some((k) => d[k] != null))
  return (
    <>
      <div className="todayGrid">
        <Morning/>
        <div className="todaySide">
          <ReportPreview/>
          <Section name={recent.length?'Laatste activiteit':'Activiteiten'} action="Alles" click={()=>go('Activiteiten')}/>
          <div className="box recentList">
            {recent.length?recent.map((a)=>a===highlight?<Featured key={a.id} a={a}/>:<ListRow key={a.id} a={a}/>):<Nothing text="Nog geen activiteiten tot deze datum."/>}
          </div>
          <div className="todayActions">
            <button onClick={()=>open('connect')}><RefreshCw className={busy?'rotate':''}/>{demo||!connected?'Koppelen':'Garmin'}</button>
            <button onClick={()=>go('Herstel','Monitor')}><ScanHeart/>Monitor</button>
            <button onClick={()=>{go('Herstel');requestAnimationFrame(()=>document.getElementById('puls-vraag')?.scrollIntoView())}}><MessageCircle/>Vraag Puls</button>
          </div>
        </div>
      </div>
      {!demo && (loadingArchive || (!busy && archive?.next != null)) && <ArchiveCard compact/>}
      <CoachLink text={coachText(data,day,pref)} onClick={()=>go('Herstel')}/>
      <ConditionLink />
      <HealthStrip />
      <Section name="Dagelijkse metingen" action="Alle metingen" click={() => open('measures')} />
      {hasDays ? (
        <TileGrid items={favoriteKeys} />
      ) : (
        <div className="box pad row wrap">
          <div>
            <h3>Dagelijks inzicht met je Garmin</h3>
            <p>Na de eerste sync verschijnen hier je Garmin-metingen.</p>
          </div>
          <button className="btn quiet" onClick={() => open('connect')}>
            Garmin Connect
          </button>
        </div>
      )}
      <StepChart key={date + String(demo)} />
      <div className="columns even homeLower">
        <div><Section name="Deze week"/><Week key={date}/></div>
        <div>
          <Section name="Mijn doelen" action="Alle doelen" click={() => go('Doelen')} />
          <div className="box pad"><GoalsList limit={3}/></div>
        </div>
      </div>
    </>
  )
}
