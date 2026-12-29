import { watchReturns } from '../app/live-refresh'
import type { Puls } from './puls'

// Refresh when you come back to the page and every ten minutes while it is open.
// Going away stores waiting changes at once.
export function watch(puls: Puls) {
  const stop = watchReturns(window, document, () => void puls.returned())
  const timer = setInterval(() => { if (!document.hidden) void puls.refresh('timer') }, 6e5)
  const hidden = () => { if (document.hidden) puls.flush() }
  document.addEventListener('visibilitychange', hidden)
  return () => { stop(); clearInterval(timer); document.removeEventListener('visibilitychange', hidden) }
}
