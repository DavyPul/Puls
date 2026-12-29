'use client'
import { useEffect, useState } from 'react'
import { Puls } from '../client/puls'
import { sites } from '../client/sites'
import { watch } from '../client/watch'
import { App } from '../ui/app'
import { loadWords } from '../ui/text'

// Older shortcuts and home-screen icons used ?view=…
const older: Record<string, string> = { herstel: '#herstel', slaap: '#herstel', monitor: '#herstel', activiteiten: '#training', trends: '#trends', energie: '#energie' }
export default function Site() {
  const [puls, set] = useState<Puls>()
  useEffect(() => {
    let live = true, stop = () => {}
    const view = new URLSearchParams(location.search).get('view')
    if (view) history.replaceState(null, '', location.pathname + (older[view] ?? ''))
    void Promise.all([sites(), loadWords().catch(() => {})]).then(([{ host, repo, lasting }]) => {
      if (!live) return
      const next = new Puls(host, repo, lasting ? 'ok' : 'memory')
      stop = () => { off(); next.stop() }
      const off = watch(next)
      set(next)
      void next.start()
    })
    return () => { live = false; stop() }
  }, [])
  return puls ? <App puls={puls} /> : <div className="puls" data-mode="dark" />
}
