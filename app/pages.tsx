/** @jsxImportSource ./i18n */
import {book} from './store'
import {SeasonChoice} from './season'
import {ClimbTest} from './climb-labels'
import {LabTools} from './lab-tools'
import {initial,deferred} from './core'
import {locale} from './locale'
import {useChoice} from './choice'
import {ScaleForm,PatternPanel,WeekPanel} from './personal-ui'
import {LanguagePicker} from './language'
import { useState, useRef, type FormEvent } from 'react'
import {
  Database,
  ChevronRight,
  ChevronLeft,
  FileUp,
  Download,
  RefreshCw,
  Eye,
  EyeOff,
  ShieldCheck,
  Smartphone,
  SlidersHorizontal,
} from 'lucide-react'
import { hasSleepSummary, nightImports } from './sleep-timeline'
import { type View, useApp } from './context'
import {
  type Day,
  type Data,
  type Key,
  empty,
  combine,
  range,
  dt,
  iso,
  label,
  monday,
  shift,
  cap,
} from './core'
import { Seg, Recovery, MetricReport, Measures, Goals, Trends } from './analysis'
import { Activities, Compare, Records, Detail } from './activities'
import { Nothing } from './dashboard'
import { ConditionPanel, TrendsSummary } from './condition-panel'
import { CloudPanel, CloudLink, GarminJobPanel } from './cloud'
import { Sources } from './evidence'
import { SleepEntry, TemperatureEntry } from './entries'
import { OverviewMenu } from './quick-links'
import { ThemeSelector } from './theme'
import { InstallPanel, ArchiveCard } from './install'
import { RecoveryHub, CheckIn } from './wellness'
function TrendsHub() {
  const {demo,conditionShortcut}=useApp()
  const [remember,setTab]=useChoice('trends.tab',0)
  const [tab,pick]=useState(conditionShortcut?1:remember)
  const select=(index:number)=>{pick(index);setTab(index)}
  function change(index:number){select(index);window.scrollTo(0,0)}
  return <div className="stack">
    {tab===0&&<TrendsSummary details={()=>change(1)}/>}
    <div className="condTabs trendsTabs"><Seg opts={['Overzicht','Conditie','Alle trends']} value={tab} change={change}/></div>
    {tab===1?<ConditionPanel key={String(demo)}/>:tab===2?<Trends/>:null}
  </div>
}
export function Secondary() {
  const { page } = useApp()
  return page === 'Activiteiten' ? (
    <Activities />
  ) : page === 'Herstel' ? (
    <RecoveryHub>
      <Recovery />
    </RecoveryHub>
  ) : page === 'Trends' ? (
    <TrendsHub />
  ) : (
    <Goals />
  )
}
export function PanelView({ view }: { view: View }) {
  const { data, legs, reset, busy, cloud } = useApp(),
    a = data.acts.find((x) => x.id === view.id) || legs.find((x) => x.id === view.id)
  switch (view.panel) {
    case 'klimtest': return <ClimbTest/>
    case 'lab': return <LabTools/>
    case 'overview':
      return <OverviewMenu/>
    case 'cloud':
      return <CloudPanel />
    case 'sources':
      return <Sources />
    case 'temperature':
      return <TemperatureEntry />
    case 'sleepLog':
      return <SleepEntry />
    case 'install':
      return <InstallPanel />
    case 'checkin':
      return <CheckIn />
    case 'metric':
      return <MetricReport k={view.key!} stepAnchor={view.key === 'steps' ? view.id : undefined} />
    case 'measures':
      return <Measures />
    case 'calendar':
      return <Calendar />
    case 'records':
      return <Records />
    case 'activity':
      return a ? <Detail a={a} /> : <Nothing />
    case 'compare':
      return <Compare id={view.id} />
    case 'weigh': return <ScaleForm/>
    case 'patterns': return <PatternPanel/>
    case 'weekly': return <WeekPanel/>
    case 'settings':
      return <Settings />
    case 'manual':
      return <Manual />
    case 'clear':
      return (
        <>
          <h2 id="modalHeading">Lokale gegevens wissen?</h2>
          <div className="stack">
            <p>
              Je verwijdert alle bewaarde activiteiten, dagmetingen, notities, voorkeuren en je koppeling uit
              deze browser. Een online kopie en je Garmin-account blijven bestaan. Nog niet gesynchroniseerde wijzigingen gaan verloren.
            </p>
            <button disabled={!!busy || cloud.active} className="btn danger" onClick={reset}>
              Alles op dit toestel wissen
            </button>
          </div>
        </>
      )
    default:
      return <Connect files={view.id==='files'} sleepOnly={view.id==='sleep-files'}/>
  }
}
function Calendar() {
  const { date, choose, data, today, page, section } = useApp()
  const sleepCalendar = page === 'Herstel' && section === 'Slaap'
  const [month, select] = useState(date.slice(0, 7) + '-01'),
    first = monday(month),
    days = range(shift(first, 41), 42)
  const step = (n: number) => {
    const a = dt(month)
    a.setMonth(a.getMonth() + n)
    select(iso(a))
  }
  const active = new Set(sleepCalendar ? data.days.filter(d=>d.sleepTimeline).map(d=>d.date) : data.acts.map(a=>a.date))
  const tracked = new Set(data.days.filter(d=>!sleepCalendar || hasSleepSummary(d)).map(d=>d.date))
  return (
    <>
      <h2 id="modalHeading">{sleepCalendar?'Kies een nacht':'Kies een dag'}</h2>
      <div className="stack">
        <div className="row">
          <button className="iconbtn" aria-label="Vorige maand" onClick={() => step(-1)}>
            <ChevronLeft />
          </button>
          <b>{cap(dt(month).toLocaleDateString(locale, { month: 'long', year: 'numeric' }))}</b>
          <button
            className="iconbtn"
            aria-label="Volgende maand"
            disabled={month.slice(0, 7) >= today.slice(0, 7)}
            onClick={() => step(1)}
          >
            <ChevronRight />
          </button>
        </div>
        <div className="month">
          {Array.from({length:7},(_,i)=>new Date(2024,0,i+1).toLocaleDateString(locale,{weekday:'short'}).slice(0,2)).map((x) => (
            <small key={x}>{x}</small>
          ))}
          {days.map((d) => (
            <button
              key={d}
              disabled={d > today}
              className={
                (month.slice(0, 7) !== d.slice(0, 7) ? 'outside ' : '') +
                (date === d ? 'chosen ' : '') +
                (active.has(d) ? 'trained' : tracked.has(d) ? 'tracked' : '')
              }
              onClick={() => choose(d)}
              aria-label={label(d, 'full') + (!sleepCalendar ? '' :
                active.has(d) ? ', met slaapgrafiek' : tracked.has(d) ? ', alleen nachtoverzicht' : ', geen slaapgegevens')}
              aria-current={date===d?'date':undefined}
            >
              {dt(d).getDate()}
            </button>
          ))}
        </div>
        <p className="caption">
          {sleepCalendar ? 'Kies de dag waarop je wakker werd. Groen betekent dat er een slaapgrafiek is. Paars geeft een nacht zonder tijdlijn aan.'
            : 'Groene stippen tonen sportdagen. Paarse stippen tonen dagen met alleen dagmetingen.'}
        </p>
        <div className="row">
          <label className="control wide">
            Datum
            <input
              type="date"
              defaultValue={date}
              max={today}
              onChange={(e) => {
                if (e.target.value && e.target.value <= today && e.target.validity.valid)
                  choose(e.target.value)
              }}
            />
          </label>
          <button className="btn alignend" onClick={() => choose(today)}>
            Vandaag
          </button>
        </div>
      </div>
    </>
  )
}
function Settings() {
  const { pref, settings, open, close, toast, demo, real, switchDemo } = useApp()
  return (
    <>
      <h2 id="modalHeading">Mijn profiel</h2>
      <LanguagePicker/>
      <ThemeSelector />
      <SeasonChoice/>
      <CloudLink/>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          settings({
            ...pref,
            name: String(f.get('name')).trim() || initial.name,
            ftp: Number(f.get('ftp')) || undefined,
            weight: Number(f.get('weight')) || undefined,
          })
          close()
          toast('Profiel bewaard.')
        }}
      >
        <label className="control">
          Voornaam
          <input name="name" required maxLength={24} defaultValue={pref.name} />
        </label>
        <div className="pair">
          <label className="control">
            FTP (watt)
            <input
              name="ftp"
              type="number"
              min={10}
              max={1000}
              defaultValue={pref.ftp}
              placeholder="Optioneel"
            />
          </label>
          <label className="control">
            Gewicht (kg)
            <input
              name="weight"
              type="number"
              min={10}
              max={350}
              step=".1"
              defaultValue={pref.weight}
              placeholder="Optioneel"
            />
          </label>
        </div>
        <p className="caption">
          Met je drempelvermogen en gewicht kan Puls de intensiteit en het vermogen per kilogram tonen bij
          ritten met vermogensdata.
        </p>
        <button className="btn">Profiel bewaren</button>
      </form>
      <div className="stack divided">
        <button className="row full" onClick={() => open('install')}>
          <span className="inline">
            <Smartphone size={19} />
            Op startscherm zetten
          </span>
          <ChevronRight size={18} />
        </button>
        <button className="row full" onClick={() => open('connect')}>
          <span className="inline">
            <RefreshCw size={19} />
            Garmin en data
          </span>
          <ChevronRight size={19} />
        </button>
        <button className="row full" onClick={() => open('measures')}>
          <span className="inline">
            <SlidersHorizontal size={19} />
            Mijn dagoverzicht
          </span>
          <ChevronRight size={19} />
        </button>
        <button className="row full" onClick={() => switchDemo(!demo)}>
          <span className="inline">
            <Database size={19} />
            {demo ? 'Demodata uitschakelen' : 'Demodata bekijken'}
          </span>
          <ChevronRight size={19} />
        </button>
        <p className="caption">
          Je eigen gegevens blijven apart van de demo. Deze browser bevat {real.acts.length} eigen{' '}
          {real.acts.length === 1 ? 'activiteit' : 'activiteiten'} en {real.days.length}{' '}
          {real.days.length === 1 ? 'dag' : 'dagen'} met metingen.
        </p>
        <button className="link red" onClick={() => open('clear')}>
          Lokale gegevens wissen
        </button>
      </div>
    </>
  )
}
export async function exportData(data:Data,demo=false) {
  const {backup}=await import('./lab-backup')
  const db=data.acts.some(a=>a[deferred]===true&&!a.points)?await book():undefined
  const rev=db?.revision()
  return backup({...data,meta:{demo}},async(id:string,a:Data['acts'][number])=>{
    if(a.points||!a[deferred])return a.points
    if(a[deferred] instanceof Blob)return JSON.parse(await a[deferred].text())
    return (await db!.paths([id],false)).get(id)
  },async()=>{if(db&&(rev!==db.revision()||await db.changed()))throw Error('Gegevens zijn gewijzigd. Start de export opnieuw.')})
}
async function download(data: Data,demo=false) {
  const url = URL.createObjectURL(await exportData(data,demo))
  const a = document.createElement('a')
  a.href = url
  a.download = 'Puls-' + iso(new Date()) + '.json'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}
function Connect({files,sleepOnly}:{files:boolean,sleepOnly:boolean}) {
  const { archive, date, demo, connected, request, disconnect, busy, last, real, open, add, switchDemo, hidden,cloud,toast } =
    useApp()
  const [index, show] = useState(files||sleepOnly?1:0),
    [days, period] = useState(connected ? 1 : real.acts.length ? 7 : 0),
    [keep, remember] = useState(false),
    [visible, reveal] = useState(false)
  const [reading, load] = useState(''),
    [summary, note] = useState(''),
    [buffer, setBuffer] = useState<Data>(empty)
  const fileRef = useRef<HTMLInputElement>(null)
  async function importFiles(files: File[]) {
    const failed: string[] = []
    let combined = empty, reason = ''
    note('')
    setBuffer(empty)
    try {
      const { parseFile } = await import('./import')
      for (const [i, f] of files.entries()) {
        load('Lezen… ' + (i + 1) + ' / ' + files.length)
        try {
          const d = await parseFile(f,!cloud.enabled)
          if (!d.days.length && !d.acts.length) failed.push(f.name)
          else combined = combine(combined, d)
        } catch (e) {
          failed.push(f.name)
          if (e instanceof Error && e.message.length < 115) reason = e.message
          if(/\.json$/i.test(f.name)&&f.size>25000000){combined=empty;break}
        }
      }
      if(sleepOnly) combined={days:nightImports(combined.days,real.days),acts:[]}
      setBuffer(combined)
      const { acts, days } = combined
      const missing = failed.length
        ? ' Overgeslagen: ' +
          failed.slice(0, 3).join(', ') +
          (failed.length > 3 ? ' en ' + (failed.length - 3) + ' andere.' : '.')
        : ''
      if (sleepOnly) {
        note(days.length ? (days.length===1 ? 'Slaapgrafiek voor '+label(days[0].date,'full') :
          days.length+' slaapgrafieken van '+label(days[0].date,'full')+' tot '+label(days.at(-1)!.date,'full'))+
          '. '+(days.some(d=>d.sleepTimeline?.partialStart)?'Bij een of meer nachten ontbreekt het begin. ':'')+
          (days.some(d=>d.sleepTimeline?.source==='fit')?'FIT-tijden staan in Belgische tijd.':'')+missing :
          'Geen slaapfasen met tijdstippen gevonden. Kies de welzijnsexport van de juiste dag of een slaapbestand met fasen. '+reason)
        return
      }
      const updated = combine(real, combined)
      note(
        acts.length || days.length
          ? acts.length +
              ' activiteiten en ' +
              days.length +
              ' dagoverzichten herkend. Daarvan zijn ' +
              (updated.acts.length - real.acts.length) +
              ' activiteiten nieuw.' +
              missing
          : 'Geen leesbare gegevens gevonden. ' + reason + missing,
      )
    } catch {
      note('Kan de import niet openen. Controleer je internetverbinding en herlaad de pagina.')
    } finally {
      load('')
      if (fileRef.current) fileRef.current.value = ''
    }
  }
  return (
    <>
      <h2 id="modalHeading">{sleepOnly?'Slaapbestand importeren':'Garmin en data'}</h2>
      <div className="stack">
        {!sleepOnly && <>
          <CloudLink compact/>
          <Seg opts={['Garmin', 'Back-up en bestanden']} value={index} change={show} />
        </>}
        {index === 0 ? (
          <>
            <div className="inset">
              <h3 className="inline">
                <ShieldCheck size={21} color="var(--green)" />
                {connected ? 'Garmin gekoppeld' : 'Garmin Connect'}
              </h3>
              <p className="caption">
                {demo
                  ? 'Je ziet voorbeeldgegevens. Bij de eerste import schakelt Puls over naar je eigen gegevens.'
                  : last
                    ? 'Laatst opgehaald op ' + new Date(last).toLocaleString(locale) + '.'
                    : 'Je eigen gegevens staan in deze browser.'}
              </p>
            </div>
            {!connected && (
              <ol className="steps">
                <li>Synchroniseer je Garmin of CIRQA met Garmin Connect.</li>
                <li>
                  Open{' '}
                  <a
                    href="https://connect.garmin.com/app/settings/personalApiToken"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Persoonlijke API-sleutel
                  </a>{' '}
                  in Garmin Connect Web. Kies <b>Create Key</b> en volg de stappen bij Garmin.
                </li>
                <li>Kopieer de sleutel naar dit veld. Deel hem nooit in de chat.</li>
              </ol>
            )}
            <form
              className="stack"
              autoComplete="off"
              onSubmit={(e) => {
                e.preventDefault()
                const form = e.currentTarget,
                  field = form.elements.namedItem('key') as HTMLInputElement | null
                void request(field?.value, keep, days)
                if (field) field.value = ''
              }}
            >
              {!connected && (
                <>
                  <label className="control">
                    Persoonlijke API-sleutel
                    <div className="password">
                      <input
                        type={visible ? 'text' : 'password'}
                        required
                        minLength={8}
                        maxLength={4096}
                        placeholder="Plak je Garmin-sleutel"
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        name="key"
                      />
                      <button
                        onClick={() => reveal(!visible)}
                        type="button"
                        aria-label={visible ? 'Verberg sleutel' : 'Toon sleutel'}
                      >
                        {visible ? <EyeOff size={20} /> : <Eye size={20} />}
                      </button>
                    </div>
                  </label>
                  <label className="check">
                    <input
                      type="checkbox"
                      disabled={hidden}
                      checked={keep}
                      onChange={(e) => remember(e.target.checked)}
                    />
                    <span>
                      Onthoud op dit privétoestel
                      <small>
                        Automatisch bij openen, bij terugkeer en als je omlaag veegt.
                      </small>
                    </span>
                  </label>
                </>
              )}
              <label className="control">
                Gegevens ophalen
                <select value={days} onChange={(e) => period(+e.target.value)}>
                  {connected&&<option value={1}>Vandaag en ontbrekende gegevens</option>}
                  <option value={0}>
                    {archive?.next != null ? 'Historiek hervatten' : 'Alle activiteiten'}
                  </option>
                  {[7, 28, 84].map((d) => (
                    <option key={d} value={d}>
                      Laatste {d} dagen
                    </option>
                  ))}
                </select>
              </label>
              {days === 0 && (
                <small>
                  Inclusief 84 dagen aan dagmetingen. Houd Puls open tot de historiek is opgehaald.
                </small>
              )}
              <button className="btn" disabled={!!busy}>
                <RefreshCw size={17} className={busy ? 'rotate' : ''} />
                {connected
                  ? days === 0
                    ? 'Alles synchroniseren'
                    : 'Nu synchroniseren'
                  : 'Koppelen en ophalen'}
              </button>
            </form>
            {cloud.enabled && <GarminJobPanel/>}
            {connected && !cloud.enabled && <button className="btn quiet" onClick={()=>open('cloud')}>
              Achtergrondsync instellen via Online opslag
            </button>}
            {connected && <ArchiveCard />}
            {connected && (
              <button className="link" disabled={!!busy} onClick={disconnect}>
                Koppeling op dit toestel verwijderen
              </button>
            )}
            <p className="caption">
              Je sleutel gaat via de privéserver van Puls naar Garmin. Bij achtergrondsync bewaart de server hem
              versleuteld tot je die functie stopt. Je kunt je sleutel apart onthouden in deze browser. Iedereen met toegang
              tot dit browserprofiel kan dan synchroniseren. Puls hergebruikt een versleuteld toegangsbewijs in dit tabblad
              tot het verloopt of je de koppeling verwijdert. Alleen de eindtijd van een Garmin-pauze wordt tussen tabbladen gedeeld.
            </p>
            <details>
              <summary>Privacy en beschikbare metingen</summary>
              <p>
                Puls gebruikt de{' '}
                <a
                  href="https://developer.garmin.com/gc-developer-program/personal/personal-faq/"
                  target="_blank"
                  rel="noreferrer"
                >
                  Garmin Connect Personal API
                </a>{' '}
                om je gegevens te lezen. Je gegevens blijven in deze browser. Als je online opslag aanzet, bewaart Puls ook een kopie in je privédatabase.
                Je kunt je sleutel bij Garmin intrekken. Niet alle velden uit Garmin Connect zijn via deze API
                beschikbaar.
              </p>
            </details>
          </>
        ) : (
          <>
            {sleepOnly ? <>
              <p>Voor de grafiek heeft Puls per slaapfase de begin- en eindtijd nodig. Garmin deelt die soms alleen via een bestand.</p>
              <ol className="steps">
                <li>Open <a href="https://connect.garmin.com/app/settings/accountInformation"
                  target="_blank" rel="noopener noreferrer">Accountgegevens in Garmin Connect</a> in je browser.</li>
                <li>Ga onderaan naar <b>Welzijnsgegevens exporteren</b> (Export Wellness Data).
                  Kies de ochtend waarop je wakker werd, bijvoorbeeld <b>{label(date,'full')}</b>, en exporteer de dag.</li>
                <li>Kies hieronder de gedownloade ZIP. Je hoeft die niet uit te pakken.</li>
              </ol>
              <small>Ook losse Garmin FIT- en JSON-bestanden met slaapfasen zijn welkom. Je kunt meerdere nachten tegelijk kiezen.
                Puls neemt alleen slaapgegevens over. Je dagboek en bestaande nachttotalen blijven behouden.</small>
              {demo && <p className="demoNotice">Na bevestiging zie je je eigen gegevens.</p>}
            </> : <>
              <h3>Import vanaf je gsm</h3>
              <p>
                Kies een Garmin-activiteitenlijst (CSV), een FIT-, TCX- of GPX-bestand, een ZIP met ritten of
                een ondersteund JSON-overzicht. Ook een eerdere back-up van de app kun je hier terugzetten.
              </p>
              <button className="link" onClick={()=>open('connect',undefined,'sleep-files')}>Slaapbestand importeren</button>
            </>}
            <input
              type="file"
              ref={fileRef}
              multiple
              hidden
              accept={sleepOnly?".fit,.zip,.json":".csv,.fit,.zip,.json,.gpx,.tcx"}
              onChange={(e) => {
                if (e.target.files?.length) void importFiles(Array.from(e.target.files))
              }}
            />
            <button className="btn" disabled={!!reading} onClick={() => fileRef.current?.click()}>
              <FileUp size={19} />
              {reading || 'Bestanden kiezen'}
            </button>
            {summary && <p role="status">{summary}</p>}
            {!!(buffer.days.length + buffer.acts.length) && (
              <button className="btn" disabled={!!busy} onClick={() => add(buffer)}>
                Import bevestigen
              </button>
            )}
            {sleepOnly ? <small>Maximaal 25 MB per bestand.</small> : <>
            <small>
              Puls-back-ups tot 512 MiB en 60.000 records. Andere bestanden tot 25 MB. Pak grotere Garmin-archieven eerst uit. Gebruik CSV in km, tenzij de
              kolom mijlen vermeldt. Bestaande activiteiten worden op identificatie of sport en startminuut
              samengevoegd.
            </small>
            <details>
              <summary>Waar vind ik mijn bestanden?</summary>
              <p>
                Ga in de browser naar{' '}
                <a href="https://connect.garmin.com/modern/activities" rel="noreferrer" target="_blank">
                  Garmin Connect
                </a>
                . Kies Activiteiten, Alle activiteiten en vervolgens Exporteren naar CSV. Een afzonderlijke
                activiteit kun je via het tandwiel in de originele indeling exporteren. Voor dagmetingen kun
                je ook losse JSON-bestanden met slaap, HRV of dagsamenvattingen proberen.
              </p>
            </details>
            <div className="inset stack">
              <h3>Back-up van je sportdata</h3>
              <p className="caption">
                {real.acts.length} activiteiten · {real.days.length} dagoverzichten. De back-up bevat ook je
                check-ins, slaapdagboek, temperatuurmetingen, krachtsets, notities en eventuele gps-sporen. Je sleutel en profielinstellingen worden
                weggelaten. Bewaar dit bestand privé.
              </p>
              <button
                className="btn quiet"
                disabled={!real.acts.length && !real.days.length}
                onClick={() => void download(real).catch(()=>toast('Export mislukt. Controleer je opslag en probeer opnieuw.'))}
              >
                <Download size={18} />
                Back-up downloaden
              </button>
            </div>
            </>}
          </>
        )}
        {demo && (
          <button className="link" onClick={() => switchDemo(false)}>
            {real.acts.length || real.days.length
              ? 'Terug naar mijn gegevens'
              : 'Begin met een leeg overzicht'}
          </button>
        )}
      </div>
    </>
  )
}
function Manual() {
  const { date, today, real, add, toast } = useApp()
  const [d, select] = useState(date),
    entry = real.days.find((a) => a.date === d)
  const fields: [Key, string, number, number?][] = [
    ['battery', 'Body Battery', 100],
    ['steps', 'Stappen', 200000],
    ['active', 'Intensieve minuten', 2880],
    ['score', 'Slaapscore', 100],
    ['rest', 'Rustpols (bpm)', 260],
    ['hrv', 'HRV (ms)', 600],
    ['stress', 'Stress', 100],
    ['charged', 'Geladen (pt)', 300],
    ['drained', 'Verbruikt (pt)', 300],
    ['cal', 'Actief (kcal)', 50000],
    ['ox', 'Pulse Ox (%)', 100],
    ['breath', 'Adem / min', 100, 0.1],
    ['vo2', 'VO₂max fiets', 120, 0.1],
    ['vo2General', 'VO₂max algemeen', 120, 0.1],
    ['deep', 'Diep (min)', 1440],
    ['light', 'Licht (min)', 1440],
    ['rem', 'Rem (min)', 1440],
    ['awake', 'Wakker (min)', 1440],
  ]
  function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget),
      day: Day = { date: d }
    fields.forEach(([k]) => {
      if (form.get(k)) day[k] = Number(form.get(k))
    })
    if (form.get('hours') || form.get('minutes'))
      day.sleep = Number(form.get('hours')) * 60 + Number(form.get('minutes'))
    if ((day.sleep || 0) > 1440) {
      toast('Controleer de slaapduur.')
      return
    }
    if (Object.keys(day).length === 1) {
      toast('Vul minstens één waarde in.')
      return
    }
    add({ acts: [], days: [day] })
  }
  const s = entry?.sleep == null ? undefined : Math.round(entry.sleep)
  return (
    <>
      <h2 id="modalHeading">Dagmetingen</h2>
      <form className="stack" onSubmit={send}>
        <label className="control">
          Datum
          <input type="date" required max={today} value={d} onChange={(e) => select(e.target.value)} />
        </label>
        <div className="pair" key={d}>
          <label className="control">
            Slaap (uren)
            <input
              name="hours"
              type="number"
              min={0}
              max={24}
              defaultValue={s == null ? '' : Math.floor(s / 60)}
            />
          </label>
          <label className="control">
            Extra minuten
            <input name="minutes" type="number" min={0} max={59} defaultValue={s == null ? '' : s % 60} />
          </label>
          {fields.map(([k, t, max, step]) => (
            <label key={k} className="control">
              {t}
              <input
                name={k}
                type="number"
                min={k==='vo2General'||k==='vo2'?0.1:0}
                step={step || 1}
                max={max}
                inputMode={step ? 'decimal' : 'numeric'}
                defaultValue={entry?.[k] == null ? '' : +entry[k]!.toFixed(step ? 1 : 0)}
              />
            </label>
          ))}
        </div>
        <small>
          Lege velden behouden een bestaande meting. Een volgende Garmin-sync kan handmatige waarden voor
          dezelfde dag bijwerken.
        </small>
        <button className="btn">Dagmetingen bewaren</button>
      </form>
    </>
  )
}
