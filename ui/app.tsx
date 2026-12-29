import { Component, useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Moon, RefreshCw, Timer, TrendingUp } from 'lucide-react'
import type { Notice, Puls } from '../client/puls'
import type { Vital } from '../health/normal'
import { Card, Sheet } from './base'
import { Track } from './charts'
import { AppContext, readRoute, useApp, writeRoute, type App as Context, type Page, type Route } from './context'
import { ActivityPage } from './activity'
import { Habits, ManualActivity, NightTimes, Temperature, Weight } from './input'
import { Energy, Night } from './recovery'
import { Settings } from './settings'
import { problemTitle, useStatus } from './status'
import { num, setLanguage, t, useLanguage } from './text'
import { Today } from './today'
import { Training } from './training'
import { MetricSheet, Trends } from './trends'
import { vitalName } from './verdict'
import { ConnectSteps, ProblemHelp, Sources, WhyVerdict } from './why'

const lap = <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="3" y="7" width="18" height="10" rx="5" /><path d="M9 12h6" /></svg>
const media = (query: string) => (typeof matchMedia === 'undefined' ? undefined : matchMedia(query))
// Your own choice first, then the theme of the app around the page, then the device.
function useMode(own?: 'light' | 'dark'): 'light' | 'dark' {
  const outside = useSyncExternalStore(fn => {
    const watcher = new MutationObserver(fn), query = media('(prefers-color-scheme: light)')
    watcher.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    query?.addEventListener('change', fn)
    return () => { watcher.disconnect(); query?.removeEventListener('change', fn) }
  }, () => document.documentElement.dataset.theme ?? (media('(prefers-color-scheme: light)')?.matches ? 'light' : 'dark'), () => 'dark')
  return own ?? (outside === 'light' ? 'light' : 'dark')
}
function noticeText({ code, vars }: Notice): string {
  switch (code) {
    case 'imported': return t('{days} dagen en {acts} trainingen ingelezen.', vars) + (vars?.bad ? ' ' + t('{n} bestand was onleesbaar.|{n} bestanden waren onleesbaar.', { n: vars.bad }) : '')
    case 'import-empty': return t('Puls vond niets bruikbaars in dit bestand.')
    case 'archive-done': return t('Al je trainingen zijn binnen: {n}.', { n: num(Number(vars?.n)) })
    case 'storage-full': return t('Deze browser kan niets meer bewaren. Maak een back-up.')
    case 'storage-clash': return t('Een ander venster bewaarde net iets anders. Kijk je laatste wijziging na.')
    case 'online-erased': return t('Je online kopie is gewist.')
    case 'save-failed': return t('Het bestand kon hier niet bewaard worden.')
    case 'backup-partial': return t('De back-up is bewaard, maar {n} opname ontbreekt erin.|De back-up is bewaard, maar {n} opnames ontbreken erin.', vars)
    case 'erased': return t('Alles is gewist.')
    default: return t('Bewaard.')
  }
}
class Guard extends Component<{ children: ReactNode; reset: string }, { failed?: string }> {
  state: { failed?: string } = {}
  static getDerivedStateFromError() { return { failed: 'yes' } }
  componentDidUpdate(before: { reset: string }) { if (before.reset !== this.props.reset && this.state.failed) this.setState({ failed: undefined }) }
  render() { return this.state.failed ? <div className="screen"><div className="head" style={{ marginTop: 40 }}><h1>{t('Dit scherm liep vast.')}</h1><p className="lead">{t('Je gegevens zijn veilig. Kies een ander scherm of herlaad de pagina.')}</p></div></div> : this.props.children }
}
type Input = Parameters<Context['input']>[0]
export function App({ puls }: { puls: Puls }) {
  const state = useSyncExternalStore(puls.subscribe, puls.snapshot, puls.snapshot), ui = state.saved.pref.ui, mode = useMode(ui?.theme), language = useLanguage()
  const [route, move] = useState<Route>(() => readRoute(typeof location === 'undefined' ? '' : location.hash)), [minutes, tick] = useState(() => { const d = new Date(puls.now()); return d.getHours() * 60 + d.getMinutes() })
  const [metric, openMetric] = useState<{ key: Vital; date: string }>(), [why, explain] = useState<string>(), [input, ask] = useState<Input>()
  useEffect(() => { if (ui?.lang) setLanguage(ui.lang) }, [ui?.lang])
  useEffect(() => { document.documentElement.lang = language }, [language])
  useEffect(() => { const color = mode === 'light' ? '#f1f5fa' : '#0a111f'; document.documentElement.style.background = document.body.style.background = color; document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color) }, [mode])
  // Pull down at the top of the page to refresh.
  useEffect(() => {
    let from: number | undefined
    const start = (e: TouchEvent) => { from = window.scrollY <= 0 && e.touches.length === 1 && !document.querySelector('.puls .sheet,.puls .map:active') ? e.touches[0].clientY : undefined }
    const end = (e: TouchEvent) => { if (from != null && e.changedTouches[0].clientY - from > 130 && window.scrollY <= 0) void puls.refresh('manual'); from = undefined }
    window.addEventListener('touchstart', start, { passive: true })
    window.addEventListener('touchend', end, { passive: true })
    return () => { window.removeEventListener('touchstart', start); window.removeEventListener('touchend', end) }
  }, [puls])
  useEffect(() => { const timer = setInterval(() => { const d = new Date(puls.now()); tick(d.getHours() * 60 + d.getMinutes()) }, 30000); return () => clearInterval(timer) }, [puls])
  useEffect(() => { const listen = () => { move(readRoute(location.hash)); openMetric(undefined); explain(undefined); ask(undefined) }; window.addEventListener('popstate', listen); window.addEventListener('hashchange', listen); return () => { window.removeEventListener('popstate', listen); window.removeEventListener('hashchange', listen) } }, [])
  useEffect(() => { if (!state.notice) return; const timer = setTimeout(() => puls.dismiss(), state.notice.bad ? 7000 : 3200); return () => clearTimeout(timer) }, [state.notice, puls])
  const go = useCallback<Context['go']>((page, o = {}) => {
    const next: Route = { page, date: o.date, arg: o.arg }, hash = writeRoute(next)
    try { if (o.replace) history.replaceState(history.state, '', hash); else history.pushState({ puls: ((history.state as { puls?: number } | null)?.puls ?? 0) + 1 }, '', hash) } catch { /* A view without history still navigates. */ }
    move(readRoute(hash))
    openMetric(undefined)
    if (!o.replace) window.scrollTo(0, 0)
  }, [])
  const back = useCallback(() => { if ((history.state as { puls?: number } | null)?.puls) history.back(); else go(route.page === 'activiteit' ? 'training' : 'vandaag', { replace: true }) }, [go, route.page])
  const date = route.date && route.date <= state.today ? route.date : state.today, book = puls.book
  const app = useMemo<Context>(() => ({ puls, state, book, data: puls.data, today: state.today, minutes, route, date, mode, go, back, metric: (key, d) => openMetric({ key, date: d ?? date }), why: explain, input: ask }), [puls, state, book, minutes, route, date, mode, go, back])
  const empty = state.ready && !state.demo && !puls.data.days.length && !puls.data.acts.length, tab: Page = route.page === 'energie' ? 'herstel' : route.page === 'activiteit' ? 'training' : route.page
  // From the start screen, which can be long, to the top of the app.
  useEffect(() => { if (!empty) window.scrollTo(0, 0) }, [empty])
  const close = () => ask(undefined)
  return <AppContext.Provider value={app}><div className="puls" data-mode={mode} lang={language}>
    {!state.ready ? <Loading /> : empty && route.page !== 'meer' ? <Start /> : <div className="withnav">
      <main key={route.page + (route.page === 'activiteit' ? route.arg : '')}><Guard reset={route.page + route.arg}>{{ vandaag: <Today />, herstel: <Night />, energie: <Energy />, training: <Training />, trends: <Trends />, activiteit: <ActivityPage />, meer: <Settings /> }[route.page]}</Guard></main>
      <nav className="nav" aria-label={t('Hoofdmenu')}><ul>{([['vandaag', t('Vandaag'), lap], ['herstel', t('Herstel'), <Moon key="i" size={22} />], ['training', t('Training'), <Timer key="i" size={22} />], ['trends', t('Trends'), <TrendingUp key="i" size={22} />]] as const).map(([id, name, icon]) => <li key={id}><button type="button" aria-current={tab === id ? 'page' : undefined} onClick={() => go(id)}>{icon}<span>{name}</span></button></li>)}</ul></nav>
    </div>}
    {metric && <Sheet title={vitalName(metric.key)} onClose={() => openMetric(undefined)}><MetricSheet key={metric.key + metric.date} metric={metric.key} date={metric.date} /></Sheet>}
    {why === 'verdict' && <Sheet title={t('Waarom dit oordeel?')} onClose={() => explain(undefined)}><WhyVerdict /></Sheet>}
    {why === 'sources' && <Sheet title={t('Hoe rekent Puls?')} onClose={() => explain(undefined)}><Sources /></Sheet>}
    {why === 'problem' && state.problem && <Sheet title={problemTitle(state.problem)} onClose={() => explain(undefined)}><ProblemHelp problem={state.problem} onClose={() => explain(undefined)} /></Sheet>}
    {input === 'habits' && <Sheet title={t('Dagboek')} onClose={close}><Habits done={() => { close(); puls.notice('saved') }} /></Sheet>}
    {input === 'weight' && <Sheet title={t('Weging')} onClose={close}><Weight done={() => { close(); puls.notice('saved') }} /></Sheet>}
    {input === 'night' && <Sheet title={t('Je nacht')} onClose={close}><NightTimes done={() => { close(); puls.notice('saved') }} /></Sheet>}
    {input === 'temperature' && <Sheet title={t('Thermometer')} onClose={close}><Temperature done={() => { close(); puls.notice('saved') }} /></Sheet>}
    {input === 'activity' && <Sheet title={t('Training toevoegen')} onClose={close}><ManualActivity done={close} /></Sheet>}
    {state.notice && <div className={'notice' + (state.notice.bad ? ' wrong' : '')} role="status">{noticeText(state.notice)}</div>}
  </div></AppContext.Provider>
}
function Loading() {
  return <div className="screen" aria-busy="true"><div className="top" /><div className="skeleton" style={{ height: 68, width: '80%', marginTop: 8 }} /><div className="skeleton" style={{ height: 170, borderRadius: 85, marginTop: 20 }} /><div className="cards">{[190, 150].map(h => <div key={h} className="skeleton" style={{ height: h }} />)}</div><p className="sr" role="status">{t('Puls wordt geladen')}</p></div>
}
// The first visit: what Puls needs, in the order you do it.
function Start() {
  const { puls, state, go } = useApp(), claude = puls.host.kind === 'claude', status = useStatus(), kind = state.problem?.kind
  const waking = kind === 'asleep', working = waking || (!!state.busy && !kind), link = !kind || kind === 'connect' || (kind === 'reconnect' && !claude)
  return <div className="screen narrow"><div className="top"><h2>Puls</h2></div>
    <div className="track"><Track><span className="sub row" style={{ maxWidth: 190, gap: 8 }}>{working ? <><RefreshCw size={16} className="spin" />{status.text}</> : t('Hier staat straks je Body Battery')}</span></Track></div>
    <div className="head" style={{ marginTop: 26 }}><h1>{waking ? t('Je server wordt wakker.') : working ? t('Je gegevens komen binnen.') : t('Koppel je Garmin en zie waar je staat.')}</h1><p className="lead">{waking ? t('Een gratis server slaapt als je hem even niet gebruikt. Dit duurt meestal minder dan een minuut.') : working ? t('De eerste keer duurt dat even. Laat deze pagina open.') : t('Dat duurt een paar minuten. Je slaap en je trainingen van het laatste jaar komen mee.')}</p></div>
    {!working && <div className="stack" style={{ marginTop: 26 }}>
      {state.problem && !link && <Card title={problemTitle(state.problem)}><ProblemHelp problem={state.problem} onClose={() => {}} /></Card>}
      {link && claude && <ConnectSteps />}
      {claude && kind === 'connect' && <p role="alert" className="alert" style={{ marginTop: 8 }}>{t('Claude vindt nog geen connector met de naam Puls. Kijk de stappen nog eens na.')}</p>}
      {link && <button type="button" className="btn main wide" style={{ marginTop: 8 }} onClick={() => (claude ? void puls.refresh('manual') : go('meer', { arg: 'garmin' }))}>{claude ? t('Ik heb verbonden, haal alles op') : t('Garmin koppelen')}</button>}
      <div className="row"><button type="button" className="btn grow" onClick={() => void puls.show(true)}>{t('Toon voorbeeld')}</button><button type="button" className="btn grow" onClick={() => go('meer', { arg: 'gegevens' })}>{t('Back-up inlezen')}</button></div>
      <p className="small">{claude ? t('Je sleutel gaat naar je eigen server en zit daarna versleuteld in je connector. Deze pagina en Claude zien hem niet.') : t('Je sleutel blijft versleuteld in deze browser.')}</p>
    </div>}
  </div>
}
