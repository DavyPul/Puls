import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h, type ComponentType, type ReactNode } from 'react'
import { renderToString } from 'react-dom/server'
import { demo, deferred, shift, type Activity, type Data, type Day } from '../app/core'
import type { Language } from '../app/locale'
import { memory, Puls, type State } from '../client/puls'
import { backupSchema } from '../app/records'
import type { Host, ProblemKind } from '../client/host'
import type { Vital } from '../health/normal'
import { sentences } from '../scripts/words.mjs'
import { App } from '../ui/app'
import { AppContext, pages, readRoute, slug, writeRoute, type App as Context } from '../ui/context'
import { Habits, ManualActivity, NightTimes, Temperature, Weight } from '../ui/input'
import { loadWords, setLanguage, span, t } from '../ui/text'
import { MetricSheet } from '../ui/trends'
import { ConnectSteps, ProblemHelp, Sources, WhyVerdict } from '../ui/why'
import { words } from '../ui/words'

// Every screen is rendered to text, without a browser, for people with a year
// of data, with nothing at all and with holes everywhere. Nothing may crash
// and no half-finished number or sentence may reach the reader.
const vitals = 'sleep hrv rest breath temp ox stress sleepStress sleepHr wakeBattery battery steps score charged drained weightKg vo2General vo2 active deep rem light awake fatPercent muscleKg bodyWater bmi floors cal totalCal restCal water sweat oxygenLow dayOx lastOx high low moderate vigorous distanceDay hrvAvg hrvLow hrvHigh'.split(' ') as Vital[]
const today = '2026-06-16', noon = new Date(today + 'T14:00:00').getTime()
const never = () => Promise.reject(Error('not used'))
const host: Host = { kind: 'claude', garmin: { ready: never, day: never, range: never, page: never, zones: never, file: never }, save: never, weather: never, tiles: async () => new Map() }
const place = (hash: string) => Object.defineProperty(globalThis, 'location', { value: { hash }, configurable: true })
const plain = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '’').replace(/&amp;/g, '&').replace(/\s+/g, ' ')
function owner(real: Data, patch: Partial<State> = {}, kind: Host['kind'] = 'claude') {
  const puls = new Puls({ ...host, kind }, memory(), 'ok', () => noon)
  puls.state = { ...puls.state, ready: true, ...patch, saved: { ...puls.state.saved, real, ...patch.saved } }
  return puls
}
const show = (puls: Puls, hash: string) => { place(hash); return renderToString(h(App, { puls })) }
function check(html: string, where: string) {
  const text = plain(html)
  assert.doesNotMatch(text, /undefined|NaN|Infinity|\[object|\{\w+\}|null/, where)
  // Values in attributes and drawings count too.
  assert.doesNotMatch(html, /(?:NaN|undefined|Infinity)/, where + ' (markup)')
  assert.equal([...html.matchAll(/<h1[ >]/g)].length, 1, where + ' needs one heading')
  for (const [, attributes, inside] of html.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)) assert.ok(plain(inside).trim() || /aria-label="[^"]+"/.test(attributes), where + ' has a button without a name')
  return text
}
const full = demo(today), someRun = full.acts.find(a => a.sport === 'Hardlopen' && a.km! > 5)!, someRide = full.acts.find(a => a.sport === 'Fietsen')!
const someStrength = full.acts.find(a => a.sport === 'Kracht')
const addresses = ['#vandaag', '#vandaag-' + shift(today, -3), '#herstel', '#herstel-' + shift(today, -40), '#energie', '#energie-' + shift(today, -1), '#training', '#training-kalender', '#training-records', '#training-kracht', '#trends', '#trends-hrv', '#meer', '#meer-profiel', '#meer-doelen', '#meer-garmin', '#meer-uiterlijk', '#meer-gegevens',
  ...[someRun, someRide, someStrength].flatMap(a => (a ? [writeRoute({ page: 'activiteit', arg: a.id })] : [])), '#activiteit-bestaat-niet']

test('an address on the screen survives being written and read', () => {
  assert.deepEqual(readRoute(''), { page: 'vandaag' })
  assert.deepEqual(readRoute('#onzin'), { page: 'vandaag' })
  for (const page of pages) {
    assert.deepEqual(readRoute(writeRoute({ page })), { page })
    if (page !== 'activiteit') assert.deepEqual(readRoute(writeRoute({ page, date: today })), { page, date: today })
  }
  for (const id of ['garmin-123', 'a b/c?d', 'été_1']) {
    const hash = writeRoute({ page: 'activiteit', arg: id })
    // Claude only passes letters, digits and hyphens.
    assert.match(hash, /^#[A-Za-z0-9-]+$/)
    assert.equal(readRoute(hash).arg, slug(id))
  }
})
for (const language of ['nl', 'en', 'de', 'fr'] as Language[]) test('every screen is complete in ' + language, async () => {
  setLanguage(language)
  await loadWords()
  try {
    // Only sentences that really differ can show that a translation is missing.
    const index = { nl: 0, en: 0, de: 1, fr: 2 }[language], dutch = language === 'nl' ? [] : (sentences() as string[]).filter(s => s.length > 14 && !/[{|]/.test(s) && words[s][index] !== s)
    for (const [name, puls] of [['year', owner(full)], ['example', owner({ days: [], acts: [] }, { demo: full })], ['empty', owner({ days: [], acts: [] })], ['first days', owner({ days: full.days.slice(-3), acts: full.acts.filter(a => a.date > shift(today, -3)) })]] as const) {
      for (const hash of addresses) {
        const text = check(show(puls, hash), [language, name, hash].join(' '))
        const left = dutch.filter(s => text.includes(s))
        assert.deepEqual(left, [], [language, name, hash].join(' '))
      }
    }
  } finally { setLanguage('nl') }
})
test('the panels that open on top are complete', async () => {
  for (const language of ['nl', 'en', 'de', 'fr'] as Language[]) {
    setLanguage(language)
    await loadWords()
    for (const real of [full, { days: [], acts: [] }]) {
      const puls = owner(real)
      const app = { puls, state: puls.state, book: puls.book, data: puls.data, today, minutes: 840, route: { page: 'vandaag' }, date: today, mode: 'dark', go() {}, back() {}, metric() {}, why() {}, input() {} } as Context
      const panel = <P extends object>(part: ComponentType<P>, props: P) => plain(renderToString(h(AppContext.Provider, { value: app, children: h(part, props) as ReactNode })))
      const kinds: ProblemKind[] = ['connect', 'reconnect', 'choose', 'approve', 'blocked', 'asleep', 'away', 'refused', 'pause', 'offline', 'session', 'server']
      for (const text of [panel(WhyVerdict, {}), panel(Sources, {}), panel(ConnectSteps, {}), panel(Habits, { done() {} }), panel(Weight, { done() {} }), panel(Temperature, { done() {} }), panel(NightTimes, { done() {} }), panel(ManualActivity, { done() {} }),
        ...kinds.map(kind => panel(ProblemHelp, { problem: { kind, code: 'X1', until: noon + 6e5 }, onClose() {} })),
        ...vitals.map(metric => panel(MetricSheet, { metric, date: today }))]) {
        assert.ok(text.trim().length > 20, language)
        assert.doesNotMatch(text, /undefined|NaN|Infinity|\[object|\{\w+\}/, language + ': ' + text.slice(0, 200))
      }
    }
  }
  setLanguage('nl')
})
test('days and workouts with random holes never break a screen', () => {
  let seed = 7
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  const holes = <T extends object>(x: T, keep: string[], chance: number) => Object.fromEntries(Object.entries(x).filter(([k]) => keep.includes(k) || random() > chance)) as T
  for (let round = 0; round < 14; round++) {
    const chance = [0.15, 0.4, 0.7, 0.92][round % 4]
    const days = full.days.filter(() => random() > chance / 2).map(d => holes<Day>(d, ['date'], chance))
    const acts = full.acts.filter(() => random() > chance / 2).map(a => { const next = holes<Activity>(a, ['id', 'date', 'clock', 'name', 'sport', 'sec'], chance); if (random() < 0.3) { delete next.points; next[deferred] = true } return next })
    // Still data that Puls would accept from a file.
    backupSchema.parse({ days, acts: acts.map(a => ({ ...a, points: undefined })) })
    const puls = owner({ days, acts })
    for (const hash of [...addresses.slice(0, 12), ...acts.slice(-6).map(a => writeRoute({ page: 'activiteit', arg: a.id }))]) check(show(puls, hash), 'round ' + round + ' ' + hash)
  }
})
test('a day with a single measurement, zeros or extremes stays readable', () => {
  const base = { date: today, clock: '00:00', name: '' }
  const odd: Data[] = [
    { days: [{ date: today, sleep: 1 }], acts: [] },
    { days: [{ date: today, hrv: 0, rest: 0, sleep: 0, steps: 0, stress: 0, battery: 0 }], acts: [] },
    { days: [{ date: today, steps: 99999, weightKg: 25, energy: [], pulse: [null, 0, 260] }], acts: [] },
    { days: [{ date: shift(today, -400), rest: 50 }, { date: today, rest: 51 }], acts: [] },
    { days: [], acts: [{ ...base, id: 'x', sport: 'Hardlopen', sec: 0, km: 0 }] },
    { days: [], acts: [{ ...base, id: 'y', sport: 'Fietsen', sec: 60, km: 500, points: [{ sec: 0 }, { sec: 1 }] }] },
    { days: [], acts: [{ ...base, id: 'z', sport: 'Kracht', sec: 1800, km: 0, lifts: [{ name: 'Squat', reps: 0, kg: 0 }] } as Activity] },
    { days: [], acts: [{ ...base, id: 'w', sport: 'Overig', sec: 86400 * 3, hr: 260, zones: [0, 0, 0, 0, 0], laps: [{ sec: 0 }], points: [{ sec: 0, x: 0, y: 0, hr: 0, d: 0 }] }] },
  ]
  for (const real of odd) backupSchema.parse(real)
  for (const [i, real] of odd.entries()) for (const hash of [...addresses.slice(0, 12), ...real.acts.map(a => writeRoute({ page: 'activiteit', arg: a.id }))]) check(show(owner(real), hash), 'case ' + i + ' ' + hash)
})
test('the example never shows what still has to happen today', () => {
  for (const [minutes, last, sessions] of [[100, 47, 0], [600, 59, 0], [990, 98, 0], [1200, 119, 1], [1439, 137, 1]]) {
    const data = demo('2026-12-29', minutes), day = data.days.at(-1)!
    assert.equal(day.energy!.findLastIndex(v => v != null), last)
    assert.equal(day.pulse!.findLastIndex(v => v != null), last)
    assert.equal(day.battery, day.energy![last])
    assert.equal(data.acts.filter(a => a.date === '2026-12-29').length, sessions)
    backupSchema.parse(data)
  }
})
test('the start screen explains connecting in Claude and in ChatGPT', () => {
  const empty = { days: [], acts: [] }
  assert.match(plain(show(owner(empty, {}, 'claude'), '#vandaag')), /connector/i)
  assert.doesNotMatch(plain(show(owner(empty, {}, 'sites'), '#vandaag')), /connector/i)
  assert.match(plain(show(owner(empty, { problem: { kind: 'asleep' } }), '#vandaag')), /server wordt wakker/)
})
test('a number decides between one and many', () => {
  assert.equal(t('{n} reeks|{n} reeksen', { n: 1 }), '1 reeks')
  assert.equal(t('{n} reeks|{n} reeksen', { n: 0 }), '0 reeksen')
  assert.equal(span(462), '7 u 42')
  assert.equal(span(-19), '19 min')
  assert.equal(span(undefined), '–')
})
