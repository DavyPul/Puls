/** @jsxImportSource ./i18n */
import {locale} from './locale'
import { useEffect, useState } from 'react'
import {
  Copy,
  Smartphone,
  MonitorDown,
  Check,
  ArrowDownToLine,
  CloudDownload,
  CheckCircle2,
  LoaderCircle,
  Pause,
  Play,
  RotateCw,
} from 'lucide-react'
import { useApp } from './context'
import { label, number } from './core'
export function ArchiveCard({ compact = false }: { compact?: boolean }) {
  const { archive, real, connected, loadingArchive, getArchive, stopArchive, busy, open } = useApp()
  const acts = real.acts.filter((a) => !!a.garminId)
  const paused = archive?.next != null
  const complete = archive?.next === null
  const I = loadingArchive ? LoaderCircle : complete ? CheckCircle2 : CloudDownload
  const A = loadingArchive ? Pause : paused ? Play : complete ? RotateCw : CloudDownload
  return (
    <section className={'archive ' + (compact ? 'archSmall' : '')}>
      <div className="archCopy">
        <div className="inline">
          <I className={loadingArchive ? 'rotate' : ''} size={19} color="var(--green)" />
          <strong aria-live="polite">
            {loadingArchive
              ? busy
              : paused
                ? 'Historiek onderbroken'
                : complete
                  ? 'Historiek opgehaald'
                  : 'Je volledige historiek'}
          </strong>
        </div>
        <small>
          {acts.length
            ? number(acts.length) + ' Garmin-vermeldingen · vanaf ' + label(acts.at(-1)!.date, 'full')
            : complete
              ? 'Geen activiteiten ontvangen.'
              : 'Ook activiteiten van eerdere jaren.'}
          {loadingArchive
            ? ' Laat Puls open.'
            : !compact && complete && archive?.updated
              ? ' Laatste volledige import op ' + new Date(archive.updated).toLocaleDateString(locale) + '.'
              : ''}
        </small>
        {!!archive?.skipped && <small>{number(archive.skipped)} vermeldingen onleesbaar of dubbel.</small>}
      </div>
      <button
        type="button"
        className={'btn ' + (complete || loadingArchive ? 'quiet' : '')}
        disabled={!!busy && !loadingArchive}
        onClick={loadingArchive ? stopArchive : connected ? getArchive : () => open('connect')}
      >
        <A size={16} />
        {loadingArchive
          ? 'Pauzeren'
          : paused
            ? 'Hervatten'
            : complete
              ? 'Opnieuw ophalen'
              : 'Alle activiteiten ophalen'}
      </button>
    </section>
  )
}
interface Prompt extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}
export type Installation = { installed: boolean; available: boolean; start: () => Promise<void> }
export function useInstallation(): Installation {
  const [installed, done] = useState(false),
    [prompt, setPrompt] = useState<Prompt>()
  useEffect(() => {
    function ready(e: Event) {
      e.preventDefault()
      setPrompt(e as Prompt)
    }
    function marked() {
      done(true)
      setPrompt(undefined)
    }
    if (window.matchMedia('(display-mode: standalone)').matches) marked()
    window.addEventListener('beforeinstallprompt', ready)
    window.addEventListener('appinstalled', marked)
    return () => {
      window.removeEventListener('beforeinstallprompt', ready)
      window.removeEventListener('appinstalled', marked)
    }
  }, [])
  return {
    installed,
    available: !!prompt,
    start: async () => {
      if (!prompt) return
      try {
        await prompt.prompt()
        await prompt.userChoice
      } catch {
        /* Chrome still exposes its manual install menu. */
      } finally {
        setPrompt(undefined)
      }
    },
  }
}
export function InstallButton() {
  const { installation, open, demo } = useApp()
  if (installation.installed) return null
  return (
    <button
      className={'installBtn inline ' + (demo ? 'demoInstall' : '')}
      aria-label="Op startscherm zetten"
      onClick={() => open('install')}
    >
      <Smartphone size={19} />
      <span>Startscherm</span>
    </button>
  )
}
export function InstallPanel() {
  const {
    installation: { installed, available, start },
    close,
  } = useApp()
  const [copied, mark] = useState(false),
    [show, manual] = useState(false)
  const url = location.origin + '/'
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      mark(true)
    } catch {
      manual(true)
    }
  }
  return (
    <>
      <h2 id="modalHeading">Puls op je startscherm</h2>
      <div className="stack">
        <div className="appStamp inline">
          <picture style={{display:"contents"}}><source srcSet="/cadans-512.png" media="(min-resolution: 4dppx)" /><img src="/cadans-192.png" width={58} height={58} alt="" /></picture>
          <div>
            <h3>Puls</h3>
            <span className="caption">Gezondheid · Sport · Herstel</span>
          </div>
        </div>
        {installed ? (
          <>
            <p className="inline">
              <Check color="var(--green)" /> Puls is als app geopend of geïnstalleerd.
            </p>
            <button className="btn" onClick={close}>
              Terug naar Puls
            </button>
          </>
        ) : (
          <>
            {available && (
              <button className="btn" onClick={start}>
                <ArrowDownToLine size={18} />
                Puls installeren
              </button>
            )}
            <h3 className="inline">
              <MonitorDown size={20} color="var(--green)" />{' '}
              {available ? 'Of via Chrome op Android' : 'Via Chrome op Android'}
            </h3>
            <ol className="steps">
              <li>
                Open deze privélink in <b>Chrome</b>. Vanuit ChatGPT kun je de link hieronder kopiëren en in
                Chrome plakken.
              </li>
              <li>
                Tik rechtsboven op <b>⋮</b> en kies <b>Installeren en snelkoppeling maken</b> of{' '}
                <b>Toevoegen aan startscherm</b>.
              </li>
              <li>
                Kies <b>Installeren</b>. Zie je alleen <b>Snelkoppeling maken</b>? Kies die optie en bevestig
                met <b>Toevoegen</b>.
              </li>
            </ol>
            <button className="btn quiet" onClick={copy}>
              {copied ? <Check size={18} /> : <Copy size={18} />}
              {copied ? 'Privélink gekopieerd' : 'Privélink kopiëren'}
            </button>
            {show && (
              <label className="control">
                Houd de link ingedrukt om hem te kopiëren
                <input value={url} readOnly onFocus={(e) => e.target.select()} />
              </label>
            )}
            <p className="caption">
              Je hebt internet nodig. Open je Puls voor het eerst in Chrome? Meld je daar aan en koppel zo
              nodig Garmin opnieuw. Via Online opslag in je profiel kun je de gegevens van je andere toestel
              ophalen. Je kunt ook een eigen back-up terugzetten via Bestanden.
            </p>
          </>
        )}
      </div>
    </>
  )
}
