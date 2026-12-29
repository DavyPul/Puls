import { useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, Eye, EyeOff, RefreshCw, Upload } from 'lucide-react'
import { languages, lang, locale, type Language } from '../app/locale'
import { clearTicket } from '../app/store'
import { shift } from '../app/core'
import { loadOf } from '../health/load'
import { Card, Facts, Field, More, Segment, Switch } from './base'
import { useApp } from './context'
import { useStatus } from './status'
import { fullDate, num, setLanguage, t } from './text'
import { ConnectSteps, Sources } from './why'

type Part = 'profiel' | 'doelen' | 'garmin' | 'uiterlijk' | 'gegevens' | 'uitleg'
export const version = '27'
export function Settings() {
  const { route, go, back, state } = useApp(), part = route.arg as Part | undefined, { pref } = state.saved
  const names: Record<Part, string> = { profiel: t('Profiel'), doelen: t('Doelen'), garmin: t('Garmin'), uiterlijk: t('Uiterlijk en taal'), gegevens: t('Je gegevens'), uitleg: t('Hoe rekent Puls?') }
  const hints: Record<Part, string> = { profiel: pref.name && pref.name !== 'Athlete' ? pref.name : t('Naam en drempelvermogen'), doelen: t('Stappen, slaap en je wedstrijd'), garmin: state.connected ? t('Gekoppeld') : t('Nog niet gekoppeld'), uiterlijk: languages[lang], gegevens: t('Back-up, bestanden en wissen'), uitleg: t('Rekenregels en bronnen') }
  return <div className="screen">
    <div className="top"><button type="button" className="icon" aria-label={t('Terug')} onClick={() => (part ? go('meer', { replace: true }) : back())} style={{ marginLeft: -12 }}><ChevronLeft /></button><h1 className="grow">{part ? names[part] : t('Instellingen')}</h1></div>
    {!part ? <div className="cards one">
      <Card><div className="list">{(Object.keys(names) as Part[]).map(k => <button key={k} type="button" className="item" onClick={() => go('meer', { arg: k })}><span className="grow tight" style={{ gap: 0 }}><b>{names[k]}</b><small>{hints[k]}</small></span><ChevronRight size={18} className="muted" /></button>)}</div></Card>
      <p className="small">{t('Puls versie {v}. Geen medisch hulpmiddel. Persoonlijk gebruik.', { v: version })}</p>
    </div> : <div className="cards one" key={part}>{{ profiel: <Profile />, doelen: <Goals />, garmin: <Garmin />, uiterlijk: <Look />, gegevens: <Records />, uitleg: <Card><Sources /></Card> }[part]}</div>}
  </div>
}
const digits = (s: string) => { const n = Number(s.replace(',', '.').trim()); return s.trim() && Number.isFinite(n) ? n : undefined }
function Profile() {
  const { state, puls } = useApp(), { pref } = state.saved, [name, set] = useState(pref.name === 'Athlete' ? '' : pref.name), [ftp, watts] = useState(pref.ftp ? String(pref.ftp) : '')
  return <Card><form className="stack" onSubmit={e => { e.preventDefault(); const f = digits(ftp); void puls.setPref({ name: name.trim().slice(0, 40) || 'Athlete', ftp: f && f >= 50 && f <= 600 ? Math.round(f) : undefined }); puls.notice('saved') }}>
    <Field label={t('Voornaam')}><input value={name} maxLength={40} autoComplete="given-name" onChange={e => set(e.target.value)} /></Field>
    <Field label={t('Drempelvermogen op de fiets')} hint={t('Laat leeg, dan schat Puls het uit je beste 20 minuten.')}><span className="with"><input inputMode="numeric" value={ftp} onChange={e => watts(e.target.value)} /><span className="sub">W</span></span></Field>
    <button className="btn main wide">{t('Bewaren')}</button>
  </form></Card>
}
const races = [['5', 5], ['10', 10], ['21', 21.0975], ['42', 42.195]] as const
function Goals() {
  const { state, puls, today } = useApp(), { pref } = state.saved, g = pref.goal, preset = g ? races.find(r => Math.abs(r[1] - g.km) < 0.2)?.[0] ?? 'x' : ''
  const [race, pick] = useState<string>(preset), [km, set] = useState(g && preset === 'x' ? num(g.km, 1) : ''), [h, hours] = useState(g ? String(Math.floor(g.sec / 3600)) : ''), [m, minutes] = useState(g ? String(Math.floor(g.sec / 60) % 60) : ''), [s, seconds] = useState(g ? String(g.sec % 60) : ''), [date, day] = useState(g?.date ?? '')
  const [steps, walk] = useState(String(pref.steps)), [sleep, rest] = useState(num(pref.sleep, pref.sleep % 1 ? 1 : 0)), [wrong, warn] = useState('')
  return <Card><form className="stack" onSubmit={e => {
    e.preventDefault()
    const far = race === 'x' ? digits(km) : races.find(r => r[0] === race)?.[1], sec = (digits(h) ?? 0) * 3600 + (digits(m) ?? 0) * 60 + (digits(s) ?? 0), a = digits(steps), b = digits(sleep)
    if (!a || a < 500 || a > 60000 || !b || b < 5 || b > 12) return warn(t('Kies 500 tot 60.000 stappen en 5 tot 12 uur slaap.'))
    if (race && (!far || far < 1 || far > 300 || sec / far < 140 || sec / far > 900)) return warn(t('Deze tijd past niet bij de afstand.'))
    void puls.setPref({ steps: Math.round(a), sleep: Math.round(b * 4) / 4, goal: race && far ? { km: far, sec: Math.round(sec), ...(date && date >= shift(today, -1) ? { date } : {}) } : undefined })
    warn('')
    puls.notice('saved')
  }}>
    <Field label={t('Waar loop je naartoe?')}><select value={race} onChange={e => pick(e.target.value)}><option value="">{t('Geen wedstrijddoel')}</option><option value="5">5 km</option><option value="10">10 km</option><option value="21">{t('Halve marathon')}</option><option value="42">{t('Marathon')}</option><option value="x">{t('Andere afstand')}</option></select></Field>
    {race === 'x' && <Field label={t('Afstand (km)')}><input inputMode="decimal" value={km} onChange={e => set(e.target.value)} /></Field>}
    {race && <><div className="row"><Field label={t('Uren')}><input inputMode="numeric" value={h} onChange={e => hours(e.target.value)} /></Field><Field label={t('Minuten')}><input inputMode="numeric" value={m} onChange={e => minutes(e.target.value)} /></Field><Field label={t('Seconden')}><input inputMode="numeric" value={s} onChange={e => seconds(e.target.value)} /></Field></div>
      <Field label={t('Datum, als je die weet')}><input type="date" min={today} value={date} onChange={e => day(e.target.value)} /></Field></>}
    <Field label={t('Stappen per dag')}><input inputMode="numeric" value={steps} onChange={e => walk(e.target.value)} /></Field>
    <Field label={t('Slaap per nacht, in uren')} hint={t('Geeft Garmin zelf een slaapbehoefte, dan gaat die voor.')}><input inputMode="decimal" value={sleep} onChange={e => rest(e.target.value)} /></Field>
    {wrong && <p role="alert" className="bad">{wrong}</p>}
    <button className="btn main wide">{t('Bewaren')}</button>
  </form></Card>
}
function Garmin() {
  const { state, puls, data } = useApp(), status = useStatus(), [key, set] = useState(''), [keep, hold] = useState(true), [see, show] = useState(false), claude = puls.host.kind === 'claude', archive = state.saved.archive, history = state.saved.pref.history
  return <>
    <Card title={state.connected ? t('Gekoppeld') : t('Koppel je Garmin')}>
      {claude ? (state.connected ? <p className="sub">{t('Je Garmin-sleutel zit versleuteld in je Puls-connector. Deze pagina ziet hem nooit.')}</p> : <ConnectSteps />)
        : state.connected ? <button type="button" className="btn danger" onClick={() => void puls.disconnect()}>{t('Ontkoppel Garmin op dit toestel')}</button>
        : <form className="stack" onSubmit={e => { e.preventDefault(); const value = key.trim(); if (/^[!-~]{8,4096}$/.test(value)) { set(''); void puls.connect(value, keep) } }}>
          <p className="sub">{t('Maak een persoonlijke sleutel in Garmin Connect en plak hem hier. Hij blijft versleuteld in deze browser.')} <a href="https://connect.garmin.com/app/settings/personalApiToken" target="_blank" rel="noopener noreferrer">{t('Open Garmin Connect')}</a></p>
          <Field label={t('Garmin-sleutel')}><span className="with"><input type={see ? 'text' : 'password'} autoComplete="off" autoCapitalize="off" spellCheck={false} value={key} onChange={e => set(e.target.value)} /><button type="button" className="icon" aria-label={see ? t('Verberg') : t('Toon')} onClick={() => show(!see)}>{see ? <EyeOff size={20} /> : <Eye size={20} />}</button></span></Field>
          <Switch on={keep} onChange={hold}>{t('Onthouden op dit toestel')}</Switch>
          <button className="btn main wide" disabled={!!state.busy || !key.trim()}>{state.busy ? t('Even nakijken…') : t('Koppel')}</button>
        </form>}
      <p className="small" role="status">{status.text}</p>
      <button type="button" className="btn" disabled={status.busy} onClick={() => { if (puls.host.kind === 'sites') clearTicket(); void puls.refresh('manual') }}><RefreshCw size={18} className={status.busy ? 'spin' : ''} />{t('Nu bijwerken')}</button>
    </Card>
    <Card title={t('Geschiedenis')}>
      <Facts rows={[[t('Dagen'), num(data.days.length)], [t('Trainingen'), num(data.acts.length)], data.days.length > 0 && [t('Vanaf'), fullDate(data.days[0].date)], state.missing.length > 0 && [t('Ontbrak de laatste keer'), lang === 'nl' ? state.missing.join(', ') : state.missing.length]]} />
      <p className="small">{history?.done ? t('Je laatste jaar is binnen.') : t('Puls haalt op de achtergrond een jaar aan dagen op, zolang de pagina open staat.')}</p>
      <button type="button" className="btn" disabled={!!state.busy || !state.connected} onClick={() => void puls.archive()}>{archive?.next ? t('Ga verder met oudere trainingen, {n} opgehaald', { n: num(archive.seen) }) : t('Haal al je trainingen op')}</button>
    </Card>
  </>
}
function Look() {
  const { state, puls } = useApp(), ui = state.saved.pref.ui ?? {}, save = (patch: typeof ui) => void puls.setPref({ ui: Object.fromEntries(Object.entries({ ...ui, ...patch }).filter(([, v]) => v != null)) })
  return <Card>
    <Field group label={t('Thema')}><Segment label={t('Thema')} value={ui.theme ?? 'auto'} onChange={v => save({ theme: v === 'auto' ? undefined : v })} options={[{ id: 'auto', label: t('Automatisch') }, { id: 'light', label: t('Licht') }, { id: 'dark', label: t('Donker') }]} /></Field>
    <Field label={t('Taal')}><select value={lang} onChange={e => { const next = e.target.value as Language; setLanguage(next); save({ lang: next }) }}>{(Object.keys(languages) as Language[]).map(k => <option key={k} value={k}>{languages[k]}</option>)}</select></Field>
    <Field label={t('Foto op Vandaag')}><select value={ui.scene ?? 'Automatisch'} onChange={e => save({ scene: e.target.value === 'Automatisch' ? undefined : e.target.value })}>{([['Automatisch', t('Volgt het seizoen')], ['Lente', t('Lente')], ['Zomer', t('Zomer')], ['Herfst', t('Herfst')], ['Winter', t('Winter')], ['Origineel', t('Geen foto')]] as const).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></Field>
    <Switch on={ui.streets === true} onChange={v => save({ streets: v })}>{t('Straten op de kaart')}</Switch>
  </Card>
}
function Records() {
  const { state, puls, data, book } = useApp(), files = useRef<HTMLInputElement>(null), [sure, ask] = useState<'all' | 'online'>(), o = state.online, busy = !!state.busy
  const csv = () => { const rows = [['datum', 'tijd', 'sport', 'naam', 'duur_s', 'km', 'hartslag', 'belasting', 'hoogtemeters'], ...data.acts.map(a => [a.date, a.clock, a.sport, a.name, Math.round(a.sec), a.km?.toFixed(3) ?? '', a.hr ?? '', Math.round(loadOf(book, a).value), a.climb ?? ''])]; return new Blob(['\ufeff' + rows.map(r => r.map(c => /[",;\n]/.test(String(c)) ? '"' + String(c).replace(/"/g, '""') + '"' : c).join(';')).join('\n')], { type: 'text/csv' }) }
  return <>
    <Card title={t('Back-up en bestanden')}>
      <p className="sub">{t('Een back-up bevat al je dagen, trainingen, routes en je dagboek. Je kan hem terugzetten in deze versie van Puls of een nieuwere.')}</p>
      <button type="button" className="btn" disabled={busy || !!state.demo} onClick={() => void puls.backup()}><Download size={18} />{t('Back-up maken')}</button>
      <button type="button" className="btn" disabled={busy} onClick={() => files.current?.click()}><Upload size={18} />{t('Bestanden inlezen')}</button>
      <input ref={files} type="file" hidden multiple accept=".json,.fit,.gpx,.tcx,.csv,.zip,application/json" onChange={e => { const list = [...(e.target.files ?? [])]; e.target.value = ''; if (list.length) void puls.importFiles(list) }} />
      <small>{t('Back-up van Puls (json), FIT, GPX, TCX, CSV of ZIP.')}</small>
      <button type="button" className="link" disabled={!data.acts.length} onClick={() => void puls.host.save('puls-trainingen.csv', csv()).catch(() => {})}>{t('Trainingen als tabel (csv)')}</button>
    </Card>
    <Card title={t('Waar staan je gegevens?')}>
      {o.mode === 'auto' ? <p className="sub">{t('In de privédatabase van deze pagina in Claude en in deze browser. Niemand anders kan ze lezen, ook niet als je de pagina deelt. Je andere toestellen zien hetzelfde.')}</p>
        : o.mode === 'on' ? <p className="sub">{t('In deze browser en in de database van je eigen site.')}</p> : <p className="sub">{t('Alleen in deze browser. Maak af en toe een back-up.')}</p>}
      {state.storage !== 'ok' && <p className="bad">{state.storage === 'full' ? t('De opslag van deze browser is vol. Maak een back-up.') : t('Deze browser bewaart niets blijvend.')}</p>}
      <Facts rows={[(o.mode === 'auto' || o.mode === 'on') && [t('Laatst bewaard'), o.at ? new Date(o.at).toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–'], o.error && [t('Melding'), o.error === 'busy' ? t('een ander toestel bewaart nu') : o.error === 'quota_exceeded' ? t('de database is vol') : t('niet bereikbaar, Puls probeert opnieuw')]].map(r => r || false) as Parameters<typeof Facts>[0]['rows']} />
      {o.mode === 'off' && <><p className="small">{t('Zet je gegevens ook in de database van je site, dan zie je ze op elk toestel waar je aangemeld bent.')}</p><button type="button" className="btn" disabled={o.active} onClick={() => void puls.turnOn()}>{o.active ? t('Bewaren…') : t('Ook online bewaren')}</button></>}
      {o.clash && <><p>{t('Dezelfde gegevens zijn op twee toestellen gewijzigd. Welke wil je houden?')}</p><div className="row"><button type="button" className="btn" onClick={() => void puls.syncOnline('device')}>{t('Van dit toestel')}</button><button type="button" className="btn" onClick={() => void puls.syncOnline('online')}>{t('Van online')}</button></div></>}
      {o.mode === 'on' && <div className="row wrap"><button type="button" className="btn" disabled={o.active} onClick={() => void puls.syncOnline()}>{t('Nu bewaren')}</button><button type="button" className="btn" onClick={() => void puls.turnOff()}>{t('Stop op dit toestel')}</button></div>}
    </Card>
    <Card title={t('Voorbeeld')}><Switch on={!!state.demo} onChange={v => void puls.show(v)}>{t('Toon verzonnen gegevens')}</Switch><small>{t('Je eigen gegevens blijven apart en veilig.')}</small></Card>
    <Card title={t('Wissen')}>
      <More title={t('Alles wissen')}>
        <p className="sub">{o.mode === 'auto' ? t('Dit wist je gegevens op dit toestel en in Claude. Garmin Connect blijft zoals het is.') : t('Dit wist je gegevens op dit toestel. Garmin Connect blijft zoals het is.')}</p>
        <button type="button" className="btn danger" onClick={() => { if (sure !== 'all') return ask('all'); ask(undefined); void puls.reset().then(() => puls.notice('erased')) }}>{sure === 'all' ? t('Ja, wis alles') : t('Alles wissen')}</button>
        {o.mode === 'on' && <button type="button" className="btn danger" onClick={() => { if (sure !== 'online') return ask('online'); ask(undefined); void puls.eraseOnline() }}>{sure === 'online' ? t('Ja, wis de online kopie') : t('Alleen de online kopie wissen')}</button>}
      </More>
    </Card>
  </>
}
