import { useEffect, useRef, useState } from 'react'
import { Copy, SendHorizontal, Sparkles, Square } from 'lucide-react'
import { languages, lang } from '../app/locale'
import type { Ask } from '../client/host'
import { prompt, summary } from '../health/summary'
import { Card } from './base'
import { useApp } from './context'
import { t } from './text'

// In Claude the page can ask Claude itself. Elsewhere it offers a summary to
// paste in the assistant of your choice. Nothing is sent before you tap.
export function Coach() {
  const { puls, book, date, today, minutes } = useApp(), claude = puls.host.kind === 'claude' && !!puls.host.ask
  const [ask, ready] = useState<Ask | null>(), [text, type] = useState(''), [talk, set] = useState<{ q: string; a: string }[]>([]), [live, stream] = useState<string>(), [trouble, warn] = useState(''), stop = useRef<AbortController>(undefined)
  useEffect(() => {
    let on = true
    if (claude) void puls.host.ask!().then(a => { if (on) ready(() => a ?? null) })
    return () => { on = false; stop.current?.abort() }
  }, [puls, claude])
  if (claude && ask === null) return null
  const send = async (question: string) => {
    if (!ask || live != null || !question.trim()) return
    const job = stop.current = new AbortController()
    stream('')
    warn('')
    type('')
    try {
      const a = await ask(prompt(book, date, { today, minutes }, question.trim(), languages[lang], talk), { signal: job.signal, onText: s => stream(/^thinking\W*$/i.test(s) ? '' : s) })
      set(old => [...old, { q: question.trim(), a: a.trim() }].slice(-6))
    } catch (e) {
      const code = (e as { code?: string }).code
      if (!job.signal.aborted) warn(code === 'rate_limited' ? t('Je Claude-limiet is even bereikt. Probeer het later opnieuw.') : code === 'not_granted' ? t('Je gaf Puls geen toestemming om Claude iets te vragen.') : t('Claude antwoordde niet. Probeer het nog eens.'))
    } finally { stream(undefined) }
  }
  const ideas = [t('Wat doe ik vandaag het best?'), t('Hoe herstel ik sneller?'), t('Wat valt op deze week?')]
  if (!claude) return <Card title={t('Vraag het aan je assistent')}><p className="sub">{t('Kopieer een samenvatting van deze dag en plak ze in ChatGPT of Claude. Er staan geen namen, plaatsen of routes in.')}</p>
    <CopyButton text={() => JSON.stringify(summary(book, date, { today, minutes }), null, 1)} label={t('Samenvatting kopiëren')} /></Card>
  return <Card title={<span className="row" style={{ gap: 8 }}><Sparkles size={18} className="good" />{t('Vraag het aan Claude')}</span>}>
    {!talk.length && live == null && <p className="sub">{t('Claude kijkt naar je nacht, je training en je gewone waarden. Je naam en je routes blijven hier.')}</p>}
    {talk.map((x, i) => <div key={i} className="tight"><b>{x.q}</b><p className="answer sub">{x.a}</p></div>)}
    {live != null && <p className="answer sub" aria-live="polite">{live || t('Claude denkt na…')}</p>}
    {trouble && <p role="alert" className="bad">{trouble}</p>}
    {!talk.length && live == null && <div className="chips">{ideas.map(q => <button key={q} type="button" className="chip" disabled={!ask} onClick={() => void send(q)}>{q}</button>)}</div>}
    <form className="row" style={{ gap: 8 }} onSubmit={e => { e.preventDefault(); void send(text) }}>
      <input aria-label={t('Je vraag')} placeholder={t('Je vraag')} value={text} maxLength={400} onChange={e => type(e.target.value)} style={{ flex: 1, minWidth: 0, minHeight: 48, borderRadius: 14, border: '1px solid var(--band)', background: 'var(--bg)', padding: '0 14px', fontSize: 16 }} />
      {live != null ? <button type="button" className="btn" aria-label={t('Stop')} onClick={() => stop.current?.abort()}><Square size={18} /></button> : <button className="btn" aria-label={t('Verstuur')} disabled={!ask || !text.trim()}><SendHorizontal size={18} /></button>}
    </form>
  </Card>
}
export function CopyButton({ text, label }: { text: () => string; label: string }) {
  const [state, set] = useState<'idle' | 'done' | string>('idle')
  return <>
    <button type="button" className="btn" onClick={async () => {
      const value = text()
      try { await navigator.clipboard.writeText(value); set('done'); setTimeout(() => set('idle'), 2500) } catch { set(value) }
    }}><Copy size={18} />{state === 'done' ? t('Gekopieerd') : label}</button>
    {state !== 'idle' && state !== 'done' && <textarea aria-label={label} readOnly value={state} onFocus={e => e.target.select()} style={{ width: '100%', minHeight: 120, borderRadius: 12, padding: 12, background: 'var(--bg)', border: '1px solid var(--band)' }} />}
  </>
}
