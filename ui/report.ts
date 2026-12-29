import { shift } from '../app/core'
import { strengthSession } from '../app/health'
import type { Book } from '../health/book'
import { dayLoad, loadOf } from '../health/load'
import { measured, normal, type Vital } from '../health/normal'
import { mean, real, total } from '../health/stats'
import { recovery } from '../health/verdict'
import { fullDate, num, shortDate, span, t } from './text'
import { vitalName, vitalUnit, vitalValue } from './verdict'

// A two-page A4 overview, made on the device with standard PDF fonts. No
// notes, activity names, places or routes, so it is safe to hand to a doctor
// or a coach.
const literal = (s: string) => s.replace(/₂/g, '2').replace(/[−–]/g, '-').replace(/[’‘]/g, "'").replace(/…/g, '...').replace(/[^\x20-\x7e]|[()\\]/g, c => (c.charCodeAt(0) > 255 ? '?' : '\\' + c.charCodeAt(0).toString(8).padStart(3, '0')))
const ink = '.05 .1 .18', accent = '.05 .56 .47', soft = '.26 .32 .42', tint = '.94 .96 .98', white = '1 1 1', round = (v: number) => Math.round(v * 100) / 100
export function pdf(book: Book, date: string, days: 30 | 180, demo = false): Blob {
  const list = book.span(date, days), prior = book.span(shift(date, -days), days), acts = book.sessions(list[0].date, date)
  let out = ''
  const text = (s: string, x: number, top: number, size = 10.5, bold = false, color = ink) => { out += `BT /${bold ? 'F2' : 'F1'} ${size} Tf ${color} rg ${round(x)} ${round(842 - top)} Td (${literal(s)}) Tj ET\n` }
  const box = (x: number, top: number, w: number, h: number, color: string) => { out += `${color} rg ${round(x)} ${round(842 - top - h)} ${round(w)} ${round(h)} re f\n` }
  const page = (title: string, n: number) => {
    out = ''
    box(0, 0, 595, 104, ink)
    text('PULS' + (demo ? '  ·  ' + t('Voorbeeld, verzonnen gegevens') : ''), 40, 34, 10, true, '.37 .89 .78')
    text(title, 40, 64, 22, true, white)
    text(fullDate(list[0].date) + ' - ' + fullDate(date), 40, 86, 11, false, white)
    text(t('Persoonlijk overzicht, geen medisch document.'), 40, 816, 9, false, soft)
    text(n + ' / 2', 535, 816, 9, true, soft)
  }
  page(t('Gezondheid en training'), 1)
  const columns = [40, 210, 300, 390, 490], keys: Vital[] = ['sleep', 'score', 'hrv', 'rest', 'breath', 'ox', 'temp', 'stress', 'wakeBattery', 'steps', 'active', 'vo2General', 'weightKg']
  ;[t('Meting'), t('Nu'), t('Ervoor'), t('Jouw normaal'), t('Dagen')].forEach((s, i) => text(s, columns[i], 136, 10, true, accent))
  keys.forEach((k, i) => {
    const y = 146 + i * 25, now = real(list.map(d => measured(d, k))), band = normal(book, date, k)
    if (i % 2 === 0) box(34, y, 527, 25, tint)
    ;[vitalName(k) + (vitalUnit(k) ? ' (' + vitalUnit(k) + ')' : ''), vitalValue(k, mean(now)), vitalValue(k, mean(prior.map(d => measured(d, k)))), band ? vitalValue(k, band.low) + ' - ' + vitalValue(k, band.high) : '-', now.length + ' / ' + days].forEach((s, j) => text(s, columns[j], y + 16.5, 10.5, j === 1, j === 0 ? ink : soft))
  })
  const scores = real(list.map(d => recovery(book, d.date).score)), tiles: [string, string][] = [
    [t('Herstel, gemiddeld'), num(mean(scores)) + ' / 100'], [t('Nachten onder 55'), num(scores.filter(s => s < 55).length)], [t('Trainingen'), num(acts.length)],
    [t('Tijd in beweging'), span(total(acts.map(a => a.sec)) / 60)], [t('Belasting per week'), num((total(list.map(d => dayLoad(book, d.date).value)) / days) * 7)], [t('Dagen kracht'), num(new Set(acts.filter(strengthSession).map(a => a.date)).size)]]
  text(t('In deze periode'), 40, 506, 15, true)
  tiles.forEach(([k, v], i) => { const x = 40 + (i % 3) * 175, y = 520 + Math.floor(i / 3) * 62; box(x, y, 165, 52, tint); text(k, x + 10, y + 18, 9.5, false, soft); text(v, x + 10, y + 40, 16, true, accent) })
  const heavy = acts.slice().sort((a, b) => loadOf(book, b).value - loadOf(book, a).value).slice(0, 4)
  if (heavy.length) { text(t('Zwaarste dagen') + ': ' + heavy.map(a => shortDate(a.date) + ' (' + num(loadOf(book, a).value) + ')').join(', '), 40, 672, 10.5, false, soft) }
  ;[t('Normaal is de middelste waarde van de laatste 28 dagen, met een persoonlijke marge.'), t('Huidtemperatuur is het verschil met de eigen nachtwaarde, geen koorts.'), t('Gemeten door Garmin. Ontbrekende dagen tellen niet mee.')].forEach((s, i) => text(s, 40, 704 + i * 16, 10, false, soft))
  const first = out
  page(t('Verloop'), 2)
  ;(['sleep', 'hrv', 'rest', 'breath', 'stress'] as Vital[]).forEach((k, index) => {
    const y = 132 + index * 134, values = list.map(d => measured(d, k)), xs = real(values), band = normal(book, date, k)
    text(vitalName(k) + (vitalUnit(k) ? ' (' + vitalUnit(k) + ')' : ''), 40, y, 12, true)
    if (xs.length < 2) { text(t('Te weinig metingen.'), 40, y + 40, 10.5, false, soft); return }
    const low = Math.min(...xs, band?.low ?? Infinity), high = Math.max(...xs, band?.high ?? -Infinity), at = (i: number) => 92 + (463 * i) / (days - 1), up = (v: number) => y + 14 + (1 - (v - low) / Math.max(1e-6, high - low)) * 82
    if (band) box(92, up(band.high), 463, Math.max(1, up(band.low) - up(band.high)), '.89 .92 .96')
    text(vitalValue(k, high), 40, y + 20, 9, false, soft)
    text(vitalValue(k, low), 40, y + 98, 9, false, soft)
    values.forEach((v, i) => {
      if (v == null) return
      const before = values[i - 1]
      if (before != null) out += `${accent} RG 1.2 w ${round(at(i - 1))} ${round(842 - up(before))} m ${round(at(i))} ${round(842 - up(v))} l S\n`
      box(at(i) - 1.1, up(v) - 1.1, 2.2, 2.2, accent)
    })
    text(shortDate(list[0].date), 92, y + 110, 9, false, soft)
    text(shortDate(date), 528, y + 110, 9, false, soft)
  })
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Count 2 /Kids [3 0 R 4 0 R] >>',
    ...[7, 8].map(i => `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents ${i} 0 R >>`),
    ...['Helvetica', 'Helvetica-Bold'].map(f => `<< /Type /Font /Subtype /Type1 /BaseFont /${f} /Encoding /WinAnsiEncoding >>`), ...[first, out].map(s => `<< /Length ${s.length} >>\nstream\n${s}endstream`)]
  let file = '%PDF-1.4\n'
  const offsets = objects.map((body, i) => { const n = file.length; file += i + 1 + ' 0 obj\n' + body + '\nendobj\n'; return n }), start = file.length
  file += 'xref\n0 9\n0000000000 65535 f \n' + offsets.map(i => String(i).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size 9 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`
  return new Blob([file], { type: 'application/pdf' })
}
