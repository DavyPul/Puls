import type { Problem } from '../client/host'
import { useApp } from './context'
import { hour, longDate, num, t } from './text'

// One short line under the date: what is Puls doing, or why does it wait?
export function problemTitle(p: Problem): string {
  return { connect: t('Garmin is nog niet gekoppeld'), reconnect: t('Koppel Garmin opnieuw'), choose: t('Kies je Puls-connector'), approve: t('Geef Puls toestemming'), blocked: t('Connectors werken hier niet'),
    asleep: t('De server wordt wakker…'), away: t('Je server antwoordt niet'), refused: t('Garmin weigert de server'), pause: t('Garmin vraagt een pauze'), offline: t('Geen internet'), session: t('Meld je opnieuw aan'), server: t('Bijwerken lukte niet') }[p.kind]
}
export function useStatus(): { text: string; busy: boolean } {
  const { state, today } = useApp()
  if (state.demo) return { text: t('Voorbeeld, tik om te stoppen'), busy: false }
  const b = state.busy
  if (state.problem) return { text: problemTitle(state.problem), busy: state.problem.kind === 'asleep' }
  if (b) return { busy: true, text: { today: t('Vandaag bijwerken…'), recent: t('Laatste dagen nakijken…'), history: t('Geschiedenis ophalen…'), recording: t('Trainingen ophalen…'), archive: t('{n} activiteiten opgehaald…', { n: num(b.done) }), import: t('Bestand {i} van {n}…', { i: (b.done ?? 0) + 1, n: b.total ?? 1 }), backup: t('Back-up maken…'), online: t('Bewaren…') }[b.step] }
  const h = state.behind
  if (h?.step === 'history') return { busy: true, text: t('Geschiedenis: {done} dagen', { done: h.done ?? 0 }) }
  if (h?.step === 'recording') return { busy: true, text: t('Nog {n} opname ophalen|Nog {n} opnames ophalen', { n: h.total ?? 1 }) }
  if (h?.step === 'online') return { busy: true, text: t('Bewaren: {done} van {total}', { done: h.done ?? 0, total: h.total ?? 0 }) }
  const last = state.saved.last ? new Date(state.saved.last) : undefined
  if (!last || !Number.isFinite(+last)) return { text: state.connected ? t('Nog niet bijgewerkt') : t('Garmin is nog niet gekoppeld'), busy: false }
  const date = last.toLocaleDateString('sv')
  return { text: date === today ? t('Bijgewerkt om {time}', { time: hour(+last) }) : t('Bijgewerkt op {date}', { date: longDate(date).toLowerCase() }), busy: false }
}
