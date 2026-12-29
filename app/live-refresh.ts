// A single Android return can fire visibilitychange, pageshow and focus.
// Coalesce those notifications, but never suppress a genuine quick return.
export function watchReturns(win: Window, doc: Document, request: () => void) {
  let away = doc.hidden, pending: number | undefined
  function leave() {
    away = true
    if (pending != null) win.clearTimeout(pending)
    pending = undefined
  }
  function resume() {
    if (doc.hidden || pending != null) return
    away = false
    pending = win.setTimeout(() => {
      pending = undefined
      if (!doc.hidden) request()
    },50)
  }
  function visibility() { if (doc.hidden) leave(); else resume() }
  function focus() { if (away) resume() }
  function show(event: PageTransitionEvent) { if (event.persisted) resume() }
  win.addEventListener('blur',leave)
  win.addEventListener('focus',focus)
  win.addEventListener('pagehide',leave)
  win.addEventListener('pageshow',show)
  win.addEventListener('online',resume)
  doc.addEventListener('visibilitychange',visibility)
  return () => {
    leave()
    win.removeEventListener('blur',leave)
    win.removeEventListener('focus',focus)
    win.removeEventListener('pagehide',leave)
    win.removeEventListener('pageshow',show)
    win.removeEventListener('online',resume)
    doc.removeEventListener('visibilitychange',visibility)
  }
}

// Only one foreground job can use the session at a time. Retain one pending
// refresh through an ongoing import or a Garmin rate-limit pause.
export class RefreshQueue {
  constructor(private readonly clock:()=>number=Date.now){}
  pending = false
  clear(){this.pending=false}
  timestamp(){return this.clock()}
  paused(until:number){return this.timestamp()<until}
  request(busy: boolean, until: number, now: number) {
    this.pending = busy || now < until
    return !this.pending
  }
}
