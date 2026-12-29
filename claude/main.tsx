import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans'
import '../ui/puls.css'
import { claude } from '../client/claude'
import { Puls } from '../client/puls'
import { watch } from '../client/watch'
import { App } from '../ui/app'
import { loadWords } from '../ui/text'

declare const __PULS_SERVER__: string
declare global { interface Window { claude?: { use(name: string): Promise<unknown> } } }

// The page in Claude. Storage and connectors arrive a moment after the first
// paint, so an empty frame shows until the first of them has answered.
const root = createRoot(document.getElementById('puls')!)
root.render(<div className="puls" data-mode={document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'}><div className="screen" aria-busy="true"><div className="top" /><div className="skeleton" style={{ height: 68, width: '80%', marginTop: 8 }} /><div className="skeleton" style={{ height: 170, borderRadius: 85, marginTop: 20 }} /></div></div>)
void Promise.all([claude(window.claude, __PULS_SERVER__ || undefined), loadWords().catch(() => {})]).then(([{ host, repo, lasting }]) => {
  const puls = new Puls(host, repo, lasting ? 'ok' : 'memory')
  watch(puls)
  root.render(<StrictMode><App puls={puls} /></StrictMode>)
  void puls.start()
})
