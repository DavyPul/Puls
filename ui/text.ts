import { useSyncExternalStore } from 'react'
import { lang, locale, setLanguage as store, type Language } from '../app/locale'

// Dutch is the source language: every sentence in the screens is written in
// Dutch. The other languages come from words.ts, which only loads when needed.
export type Vars = Record<string, string | number>
let words: Record<string, [en: string, de: string, fr: string]> = {}, version = 0
const order = { en: 0, de: 1, fr: 2 } as const
export function t(source: string, vars?: Vars): string {
  let text = lang === 'nl' ? source : words[source]?.[order[lang]] ?? source
  // "one|many": the count decides.
  if (vars && 'n' in vars && text.includes('|')) text = text.split('|')[Number(vars.n) === 1 ? 0 : 1]
  if (!vars) return text
  return text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in vars ? String(vars[key]) : whole))
}
const listeners = new Set<() => void>()
const changed = () => { version++; for (const fn of listeners) fn() }
export async function loadWords() {
  if (lang === 'nl' || Object.keys(words).length) return
  words = (await import('./words')).words
  changed()
}
export function setLanguage(next: Language) {
  if (store(next)) { changed(); void loadWords() }
}
export function useLanguage() {
  useSyncExternalStore(fn => { listeners.add(fn); return () => { listeners.delete(fn) } }, () => version, () => 0)
  return lang
}

export const num = (v: number | undefined, digits = 0) => (v == null || !Number.isFinite(v) ? '–'
  : v.toLocaleString(lang === 'nl' ? 'nl-BE' : locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace('-', '−'))
export const signed = (v: number, digits = 0) => (Math.abs(v) < 0.5 * 10 ** -digits ? num(0, digits) : (v > 0 ? '+' : '') + num(v, digits))
// 462 minutes becomes "7 u 42", 19 becomes "19 min".
export function span(minutes: number | undefined) {
  if (minutes == null || !Number.isFinite(minutes)) return '–'
  const all = Math.round(Math.abs(minutes)), h = Math.floor(all / 60), m = all % 60
  return h ? h + ' ' + t('u') + (m ? ' ' + String(m).padStart(2, '0') : '') : m + ' min'
}
export const at = (minutes: number | undefined) => {
  if (minutes == null) return '–'
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440
  return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0')
}
// A race or lap time: 5:21, 43:56 or 1:30:00.
export function timed(sec: number | undefined) {
  if (sec == null || !Number.isFinite(sec)) return '–'
  const s = Math.round(sec), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0')
}
const noon = (d: string) => new Date(d + 'T12:00:00')
export const weekday = (d: string) => noon(d).toLocaleDateString(locale, { weekday: 'short' }).replace('.', '').slice(0, lang === 'nl' ? 2 : 3)
export const shortDate = (d: string) => noon(d).toLocaleDateString(locale, { day: 'numeric', month: 'short' }).replace('.', '')
export const dayDate = (d: string) => noon(d).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '')
export const longDate = (d: string) => { const s = noon(d).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' }); return s[0].toUpperCase() + s.slice(1) }
export const fullDate = (d: string) => noon(d).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })
export const month = (d: string, style: 'long' | 'short' = 'long') => noon(d).toLocaleDateString(locale, style === 'long' ? { month: 'long', year: 'numeric' } : { month: 'short' }).replace('.', '')
export const hour = (ms: number) => new Date(ms).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })
