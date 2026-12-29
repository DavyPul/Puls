import { ExternalLink } from 'lucide-react'
import { need } from '../health/sleep'
import { verdict } from '../health/verdict'
import type { Problem } from '../client/host'
import { Facts, More } from './base'
import { CopyButton } from './coach'
import { useApp } from './context'
import { hour, span, t } from './text'
import { causeText, confidenceText, reasonText, vitalName, vitalUnit, vitalValue } from './verdict'

const pubmed = (id: string) => 'https://pubmed.ncbi.nlm.nih.gov/' + id + '/'
// What Puls takes from each source, so anyone can check the reasoning.
const sources = (): [string, string, string, string][] => [
  [t('Trainen op je HRV'), 'Vesterinen 2016', pubmed('26909534'), t('Het gemiddelde van zeven nachten tegenover je eigen weken ervoor, met een halve standaardafwijking als kleinste zinvolle verschil.')],
  [t('Heeft trainen op HRV zin?'), 'IJERPH 2021', pubmed('34639599'), t('HRV helpt om training af te stemmen, maar één waarde beslist nooit. Daarom weegt Puls ze samen met andere signalen.')],
  [t('Ziekte zien aankomen'), 'Alavi 2022', pubmed('34845389'), t('Een hogere rusthartslag gedurende meerdere nachten kan een infectie voorafgaan. Puls kijkt naar meerdere signalen tegelijk en stelt geen diagnose.')],
  [t('Herstel en overbelasting'), 'Meeusen 2013', pubmed('23247672'), t('Vooruitgang vraagt belasting én herstel. Geen enkel getal toont alleen of je te veel traint.')],
  [t('Hoe je je voelt telt mee'), 'Saw 2016', pubmed('26423706'), t('Je eigen gevoel volgt je training vaak beter dan een meting. Daarom verandert je check-in het oordeel.')],
  [t('Verhoudingen van belasting'), 'Impellizzeri 2020', pubmed('32502973'), t('De verhouding tussen korte en lange belasting voorspelt geen blessure. Puls toont ze enkel als vergelijking met je gewone week.')],
  [t('Eén te lange loop'), 'Schuster Brandt Frandsen 2025', pubmed('40623829'), t('Bij 5.200 lopers hing een loop van meer dan 10% boven de langste van de laatste 30 dagen samen met meer blessures.')],
  [t('Conditie en vermoeidheid'), 'Morton 1990', pubmed('2246166'), t('Het model met een trage en een snelle opbouw, 42 en 7 dagen. Het zijn rekenkeuzes, geen persoonlijke metingen.')],
  [t('Hoeveel slaap'), 'AASM & SRS 2015', pubmed('26039963'), t('Minstens zeven uur voor volwassenen. Puls gebruikt de behoefte die Garmin per nacht berekent, of je eigen doel.')],
  [t('Slapen op vaste uren'), 'Windred 2024', pubmed('37738616'), t('De regelmaat van je slaap hing sterker samen met gezondheid dan de duur. Puls rekent dezelfde index uit je slaaptijden.')],
  [t('Slaapfasen van een horloge'), 'Chinoy 2021', pubmed('33378539'), t('De totale slaap klopt vrij goed, de fasen zijn een schatting.')],
  [t('Bewegen en kracht'), 'WHO 2020', pubmed('33239350'), t('150 tot 300 minuten matige inspanning per week en twee dagen kracht.')],
  [t('Nauwkeurigheid van VO₂max'), 'Molina-Garcia 2022', pubmed('35072942'), t('Een schatting van een horloge kan enkele punten afwijken. Kijk naar de lijn, niet naar één waarde.')],
  [t('Kracht en gezondheid'), 'Momma 2022', pubmed('35228201'), t('Spierversterkende oefeningen hangen samen met een betere gezondheid.')],
]
export function Sources() {
  return <div className="stack">
    <p className="sub">{t('Puls vergelijkt je alleen met jezelf. Normaal is de middelste waarde van je laatste 28 dagen, met een marge die past bij hoe sterk jij schommelt.')}</p>
    <More title={t('Het oordeel van de dag')}><p>{t('Je herstel telt vijf nachtsignalen: HRV (35%), rusthartslag (25%), slaapduur (25%), ademhaling (10%) en huidtemperatuur (5%). 75 is een gewone dag. Daarna wegen ook je gevoel, je slaaptekort, je training van gisteren en je week mee. Elke reden telt punten bij of af. De som beslist.')}</p></More>
    <More title={t('Hoeveel training past')}><p>{t('Puls neemt je gewone week en trekt af wat je de laatste zes dagen al deed. Wat overblijft is de ruimte voor vandaag, nooit veel meer dan je zwaarste recente dagen. Na een zware dag is dat minder.')}</p></More>
    <More title={t('Je wedstrijdtijd')}><p>{t('Uit je snelste 5, 10 of 21 km van de laatste vier maanden, met de regel van Riegel. De trainingstempo’s volgen de formules van Daniels en Gilbert.')}</p></More>
    <More title={t('Wat werkt voor jou')}><p>{t('Elke nacht wordt eerst met je normaal van dat moment vergeleken. Daarna toetst Puls of het verschil groter is dan toeval, met een strengere grens omdat er veel vragen tegelijk zijn.')}</p></More>
    <h3>{t('Bronnen')}</h3>
    <div className="list">{sources().map(([title, who, url, use]) => <div key={url} style={{ padding: '12px 0' }} className="tight"><b>{title}</b><span className="sub">{use}</span><a href={url} target="_blank" rel="noopener noreferrer" className="row" style={{ gap: 6 }}>{who} <ExternalLink size={14} /></a></div>)}</div>
    <p className="small">{t('Puls is geen medisch hulpmiddel. Ga bij klachten naar je huisarts.')}</p>
  </div>
}
export function WhyVerdict() {
  const { book, date, today, minutes } = useApp(), v = verdict(book, date, { today, minutes }), sum = v.reasons.reduce((s, r) => s + r.effect, 0), cause = causeText(v)
  return <div className="stack">
    <p className="sub">{confidenceText(v)}{v.missing ? '. ' + t('Je hebt {n} van de 14 nachten die Puls nodig heeft.', { n: v.nights }) : '.'}</p>
    {v.reasons.length ? <div className="list">{v.reasons.map((r, i) => <div key={i} className="item"><b aria-label={t('{n} punten', { n: r.effect })} style={{ minWidth: 40, fontSize: 19 }} className={r.effect < 0 ? 'bad' : 'good'}>{r.effect > 0 ? '+' : '−'}{Math.abs(r.effect)}</b><span className="grow">{reasonText(r)}{r.code === 'strain' && r.strain.flags.length ? <small style={{ display: 'block' }}>{r.strain.flags.map(f => vitalName(f.key) + ' ' + vitalValue(f.key, f.value) + ' ' + (vitalUnit(f.key) ?? '')).join(', ')}</small> : null}</span></div>)}</div> : <p>{t('Er is niets dat duidelijk voor of tegen een training pleit.')}</p>}
    {cause && <p className="sub">{cause}</p>}
    <Facts rows={[[t('Samen'), (sum > 0 ? '+' : sum < 0 ? '−' : '') + Math.abs(sum)], v.score != null && [t('Herstel'), v.score + ' ' + t('op 100')], [t('Past vandaag'), v.plan.high ? (v.plan.low ? v.plan.low + '–' : '≤ ') + v.plan.high + ' ' + t('belasting') : t('rust')], [t('Slaapbehoefte'), span(need(book, book.day(date)))]]} />
    <p className="small">{t('+1 of meer: stevig trainen kan. 0 of −1: train zoals gepland. −2 of −3: rustig. −4 of lager: rust.')}</p>
    <Sources />
  </div>
}
// Every problem says what is wrong, whose move it is and what to press.
export function ProblemHelp({ problem: p, onClose }: { problem: Problem; onClose: () => void }) {
  const { puls, go } = useApp(), claude = puls.host.kind === 'claude', wait = p.until && Number.isFinite(p.until) ? t('Vanaf {time} kan het opnieuw.', { time: hour(p.until) }) : ''
  const text: Record<Problem['kind'], string> = {
    connect: claude ? t('Voeg de Puls-connector toe in Claude. Dat doe je één keer.') : t('Vul je persoonlijke Garmin-sleutel in bij de instellingen.'),
    reconnect: claude ? t('De koppeling is verlopen of je Garmin-sleutel werkt niet meer. Open in Claude je connectors, kies Puls en verbind opnieuw met een geldige sleutel.') : t('Garmin aanvaardt je sleutel niet meer. Maak een nieuwe sleutel en vul hem in bij de instellingen.'),
    choose: t('Je hebt meer dan één connector met de naam Puls. Kies in Claude welke deze pagina mag gebruiken, of verwijder de oude.'), approve: t('Deze pagina mag je Puls-connector nog niet gebruiken. Druk op opnieuw en geef in Claude toestemming. Vraagt Claude niets, herlaad dan de pagina.'),
    blocked: t('In deze weergave kunnen pagina’s geen connectors gebruiken. Open Puls in de Claude-app of op claude.ai, als eigenaar van de pagina.'), asleep: t('De gratis server valt in slaap als je hem even niet gebruikt. Wakker worden duurt meestal minder dan een minuut.'),
    away: t('Een gratis server slaapt als je hem even niet gebruikt. Open hem één keer om hem te wekken en probeer het dan opnieuw.'),
    refused: t('Garmin geeft deze server geen toegang. Dat gebeurt sinds december 2026 bij veel datacenters en ligt niet aan je sleutel. Je gegevens blijven staan. Blijft dit duren, dan helpt het omwegscript uit de handleiding.') + ' ' + wait,
    pause: t('Garmin krijgt te veel vragen en vraagt even te wachten.') + ' ' + wait, offline: t('Je toestel heeft geen verbinding. Je bewaarde gegevens blijven zichtbaar.'), session: t('Je aanmelding bij deze site is verlopen. Herlaad de pagina en meld je opnieuw aan.'), server: t('Er ging iets mis aan de andere kant. Je gegevens zijn veilig. Probeer het straks opnieuw.'),
  }
  return <div className="stack">
    <p>{text[p.kind]}</p>
    {(p.kind === 'connect' && claude) && <ConnectSteps />}
    {p.kind === 'away' && puls.host.connector && <a className="btn wide" href={puls.host.connector.replace(/\/mcp$/, '/')} target="_blank" rel="noopener noreferrer"><ExternalLink size={18} />{t('Open je server')}</a>}
    {p.code && <small>{t('Code')}: {p.code}</small>}
    <button type="button" className="btn main wide" onClick={() => { onClose(); if (!claude && (p.kind === 'connect' || p.kind === 'reconnect')) go('meer', { arg: 'garmin' }); else if (p.kind === 'session') location.reload(); else void puls.refresh('manual') }}>{!claude && (p.kind === 'connect' || p.kind === 'reconnect') ? t('Naar de instellingen') : p.kind === 'session' ? t('Herladen') : t('Probeer opnieuw')}</button>
  </div>
}
export function ConnectSteps() {
  const { puls } = useApp(), address = puls.host.connector, home = address?.replace(/\/mcp$/, '/')
  return <ol className="steps">
    <li><div className="tight"><b>{t('Maak een sleutel bij Garmin')}</b><span className="sub">{t('Kies een geldigheid van een jaar en kopieer de sleutel.')} <a href="https://connect.garmin.com/app/settings/personalApiToken" target="_blank" rel="noopener noreferrer">{t('Open Garmin Connect')}</a></span></div></li>
    {home && <li><div className="tight"><b>{t('Wek je server')}</b><span className="sub">{t('Een gratis server slaapt als je hem niet gebruikt. Open hem en wacht tot er staat dat hij wakker is.')} <a href={home} target="_blank" rel="noopener noreferrer">{t('Open je server')}</a></span></div></li>}
    <li><div className="tight"><b>{t('Voeg de connector toe in Claude')}</b><span className="sub">{t('Kies Add en dan Add custom connector. Geef de naam Puls en plak dit adres:')} <a href="https://claude.ai/customize/connectors" target="_blank" rel="noopener noreferrer">{t('Open je connectors')}</a></span>{address ? <><code>{address}</code><CopyButton text={() => address} label={t('Adres kopiëren')} /></> : <small>{t('Het adres van je server vind je in de handleiding op GitHub.')}</small>}</div></li>
    <li><div className="tight"><b>{t('Meld je aan en plak je sleutel')}</b><span className="sub">{t('Claude opent een pagina van je eigen server. Plak de sleutel alleen daar, nooit in een gesprek.')}</span></div></li>
  </ol>
}
