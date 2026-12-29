import { useEffect, useState } from 'react'
import { activityKey } from '../app/cloud-model'
import type { Activity } from '../app/core'
import { options, type Shared } from '../app/sharing'
import { shareApi } from '../client/share'
import { Card, Facts, Switch } from './base'
import { CopyButton } from './coach'
import { useApp } from './context'
import { fit, project } from './tiles'
import { fullDate, loadWords, num, span, t, useLanguage } from './text'

const names = (): Record<number, string> => ({ 1: t('Afstand en duur'), 2: t('Dag en starttijd'), 4: t('Volledige route'), 8: t('Hartslag'), 16: t('Vermogen en hoogte') })
export function ShareActivity({ activity: a }: { activity: Activity }) {
  const { state } = useApp(), generation = state.saved.cloud?.status.generation, id = activityKey(a), [saved, keep] = useState<{ fields: number; link?: string }>(), [fields, set] = useState(0), [note, say] = useState(''), [busy, wait] = useState(false)
  useEffect(() => { let on = true; if (generation) shareApi({ action: 'track', id, generation }).then(s => { if (on) { keep(s); set(s.fields) } }, () => { if (on) say(t('De deelinstellingen zijn niet bereikbaar.')) }); return () => { on = false } }, [id, generation])
  if (!generation) return <p className="sub">{t('Bewaar je gegevens eerst online. Daarna kan je één training met een link delen.')}</p>
  const save = async (value: number) => { wait(true); try { const s = await shareApi({ action: 'track', generation, id, fields: value }); keep(s); set(s.fields); say(value ? t('De link is klaar. Oudere links werken niet meer.') : t('Deze training is weer privé.')) } catch { say(t('Dat lukte niet. Probeer het opnieuw.')) } finally { wait(false) } }
  const link = saved?.link ? location.origin + '/gedeeld#' + saved.link : ''
  return <div className="stack">
    <p className="sub">{t('Alleen wie toegang heeft tot je site én de link kent, ziet wat je hier aanzet.')}</p>
    {options.map(([bit]) => <Switch key={bit} on={!!(fields & bit)} onChange={() => set(fields ^ bit)}>{names()[bit]}</Switch>)}
    {!!(fields & 4) && <small>{t('Een volledige route kan je thuisadres verraden.')}</small>}
    <button type="button" className="btn" disabled={busy || !fields} onClick={() => void save(fields)}>{link ? t('Nieuwe link maken') : t('Link maken')}</button>
    {link && <><CopyButton text={() => link} label={t('Link kopiëren')} /><button type="button" className="btn danger" disabled={busy} onClick={() => void save(0)}>{t('Weer privé maken')}</button></>}
    {note && <small role="status">{note}</small>}
  </div>
}
// What someone with the link sees. Reads nothing from this browser.
export function SharedView() {
  useLanguage()
  useEffect(() => { void loadWords() }, [])
  const [data, set] = useState<Shared>(), [failed, fail] = useState(false)
  useEffect(() => {
    const load = () => { const link = location.hash.slice(1); if (!link) return fail(true); shareApi({ link }, true).then(r => { set(r.track); fail(false) }, () => { set(undefined); fail(true) }) }
    load()
    window.addEventListener('hashchange', load)
    return () => window.removeEventListener('hashchange', load)
  }, [])
  const path = data?.points?.filter(p => p.x != null && p.y != null).map(p => project(p.x!, p.y!)), view = path?.length ? fit(path, 440, 260) : undefined, scale = view ? 256 * 2 ** view.zoom : 1
  return <div className="puls" data-mode="dark"><div className="screen"><div className="top"><h2>Puls</h2></div>
    {!data ? <p className="lead">{failed ? t('Deze training is privé of de link werkt niet meer.') : t('Training ophalen…')}</p> : <div className="cards one"><Card title={data.date ? fullDate(data.date) : data.sport} aside={data.clock}>
      {view && <svg viewBox="0 0 440 260" role="img" aria-label={t('Kaart van je route')} style={{ width: '100%', height: 'auto' }}><path fill="none" stroke="var(--train)" strokeWidth="4" strokeLinejoin="round" d={path!.map((p, i) => (i ? 'L' : 'M') + (220 + (p.x - view.x) * scale).toFixed(1) + ' ' + (130 + (p.y - view.y) * scale).toFixed(1)).join('')} /></svg>}
      <Facts rows={[data.km != null && [t('Afstand'), num(data.km, 2) + ' km'], data.sec != null && [t('Tijd'), span(data.sec / 60)], data.hr != null && [t('Hartslag'), num(data.hr) + ' bpm'], data.maxHr != null && [t('Hoogste hartslag'), num(data.maxHr) + ' bpm'], data.power != null && [t('Vermogen'), num(data.power) + ' W'], data.climb != null && [t('Hoogtemeters'), num(data.climb) + ' m']]} />
    </Card></div>}
  </div></div>
}
