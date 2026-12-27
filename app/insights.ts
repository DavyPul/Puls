import {
  type Data,
  type Day,
  type Activity,
  type Key,
  daysFor,
  actsFor,
  shift,
  avg,
  values,
  sum,
  dur,
  number,
  show,
  metricLabels,
} from './core'
export const dimensions = [
  ['energy', 'Energie', 'Uitgeput', 'Vol energie', 'var(--mint)'],
  ['strength', 'Kracht', 'Slap', 'Heel sterk', 'var(--blue)'],
  ['legs', 'Frisse benen', 'Zwaar', 'Fris', 'var(--violet)'],
  ['drive', 'Motivatie', 'Geen zin', 'Veel zin', 'var(--orange)'],
] as const
export type Dimension = (typeof dimensions)[number][0]
export function level(d: Day) {
  return d.battery ?? d.energy?.findLast((v) => v != null) ?? undefined
}
export function net(d: Day) {
  return d.charged != null && d.drained != null ? d.charged - d.drained : undefined
}
export function quantile(x: number[], p: number) {
  const n = (x.length - 1) * p,
    i = Math.floor(n)
  return x[i] + (x[Math.ceil(n)] - x[i]) * (n - i)
}
export function baseline(d: Day, prev: Day[], key: Key) {
  const a = values(prev.filter((x) => x.date < d.date).map((x) => x[key])).sort((x, y) => x - y)
  const v = d[key]
  if (a.length < 7 || v == null) return { n: a.length, v }
  const lo = quantile(a, 0.25),
    hi = quantile(a, 0.75),
    median = quantile(a, 0.5)
  const pos = v < lo ? 'lager' : v > hi ? 'hoger' : 'binnen'
  const bounds = [Math.min(a[0], v), Math.max(a.at(-1)!, v)]
  const place = (val: number) =>
    bounds[0] === bounds[1] ? 50 : 3 + (94 * (val - bounds[0])) / (bounds[1] - bounds[0])
  return { n: a.length, v, ref: { median, lo, hi, pos, start: place(lo), end: place(hi), marker: place(v) } }
}
export function signalList(data: Data, day: Day) {
  const prev = daysFor(data, shift(day.date, -1), 28)
  return (['sleep', 'hrv', 'rest', 'stress', 'charged', 'score'] as Key[]).map((k) => ({
    key: k,
    ...baseline(day, prev, k),
  }))
}
export function dayInsight(data: Data, day: Day, sleepGoal: number) {
  const results = signalList(data, day)
  const f = day.feeling,
    b = level(day)
  const latest = actsFor(data, shift(day.date, -6), day.date)
  const hints: string[] = []
  if (f) {
    const prev = daysFor(data, shift(day.date, -1), 28).filter((d) => d.feeling)
    const mean = avg(prev.map((d) => d.feeling?.strength))
    if (prev.length >= 3 && mean != null)
      hints.push(
        'Je geeft je kracht ' +
          f.strength +
          '/10. Je gemiddelde uit ' +
          prev.length +
          ' eerdere check-ins is ' +
          number(mean, 1) +
          '/10.',
      )
    else hints.push('Je geeft je energie ' + f.energy + '/10 en je kracht ' + f.strength + '/10.')
  }
  if (day.wakeBattery != null && b != null) {
    const diff = b - day.wakeBattery
    hints.push(
      'Je Body Battery staat ' +
        (diff === 0
          ? 'even hoog als'
          : number(Math.abs(diff)) + ' punten ' + (diff > 0 ? 'hoger' : 'lager') + ' dan') +
        ' bij het opstaan.',
    )
  }
  if (day.sleep != null) {
    const gap = Math.round(day.sleep - sleepGoal * 60)
    hints.push(
      gap === 0
        ? 'Je hebt je slaapdoel precies gehaald.'
        : 'Je sliep ' +
            dur(Math.abs(gap) * 60) +
            (gap < 0 ? ' minder' : ' meer') +
            ' dan je doel van ' +
            dur(sleepGoal * 3600) +
            '.',
    )
  }
  const signals = results.filter(
    (x) => x.ref && x.key !== 'sleep' && x.key !== 'charged' && x.key !== 'score',
  )
  for (const x of signals.filter((s) => s.ref!.pos !== 'binnen').slice(0, 2)) {
    const [name, unit] = metricLabels[x.key]
    hints.push(
      'Je ' +
        (x.key === 'hrv' ? 'HRV' : name.toLowerCase()) +
        ' ligt ' +
        x.ref!.pos +
        ' dan je gebruikelijke bereik. Je mediaan is ' +
        show(x.key, x.ref!.median) +
        ' ' +
        unit +
        '.',
    )
  }
  if (signals.length >= 2 && signals.every((s) => s.ref!.pos === 'binnen'))
    hints.push(
      'Je ' +
        new Intl.ListFormat('nl-BE').format(
          signals.map((s) => (s.key === 'hrv' ? 'HRV' : metricLabels[s.key][0].toLowerCase())),
        ) +
        ' liggen binnen je gebruikelijke bereik.',
    )
  const active = new Set(latest.map((x) => x.date)).size
  if (latest.length)
    hints.push(
      'Je sportte ' +
        dur(sum(latest.map((x) => x.sec))) +
        ' in de laatste 7 dagen, verspreid over ' +
        active +
        (active === 1 ? ' dag.' : ' dagen.'),
    )
  if (!hints.length && b != null)
    hints.push('De laatst beschikbare waarde voor je Body Battery is ' + number(b) + ' van 100.')
  return hints
}
export function weekly(data: Data, date: string) {
  const start = shift(date, -6)
  const list = actsFor(data, start, date)
  const past = actsFor(data, shift(date, -34), shift(start, -1))
  const time = (xs: Activity[]) => sum(xs.map((a) => a.sec))
  const ref =
    data.acts.some((a) => a.date <= shift(date, -34)) &&
    past.length > 0 &&
    past.every((a) => a.sec > 0) &&
    list.every((a) => a.sec > 0)
      ? time(past) / 4
      : undefined
  const total = time(list)
  const zones = Array.from({ length: 5 }, (_, i) => sum(list.map((a) => a.zones?.[i])))
  const zoneTime = sum(zones),
    hard = zones[3] + zones[4]
  const loads = values(list.map((a) => a.load))
  const byDay = daysFor(data, date, 28).map((d) => {
    const items = actsFor(data, d.date, d.date)
    return {
      date: d.date,
      sec: time(items),
      n: items.length,
      load: items.length && items.every((a) => a.load != null) ? sum(items.map((a) => a.load)) : undefined,
    }
  })
  return {
    start,
    list,
    total,
    ref,
    zones,
    zoneTime,
    hard,
    loads,
    byDay,
    active: new Set(list.map((a) => a.date)).size,
    change: ref ? Math.round(100 * (total / ref - 1)) : undefined,
  }
}
export function patterns(data: Data, date: string, dim: Dimension, sleepGoal: number) {
  const logs = daysFor(data, date, 84).filter((d) => !!d.feeling)
  const minDate = shift(date, -84)
  const days = new Map<string, number>()
  for (const a of actsFor(data, minDate, date)) days.set(a.date, (days.get(a.date) || 0) + a.sec)
  function groups(split: (d: Day) => boolean | undefined) {
    const x: number[] = [],
      y: number[] = []
    for (const d of logs) {
      const which = split(d)
      if (which !== undefined) (which ? x : y).push(d.feeling![dim])
    }
    return { x: x.length, y: y.length, a: avg(x), b: avg(y), enough: x.length >= 3 && y.length >= 3 }
  }
  const mornings = values(logs.map((d) => d.wakeBattery)).sort((a, b) => a - b)
  const middle = mornings.length ? quantile(mornings, 0.5) : undefined
  return [
    {
      title: 'Na je nachtrust',
      left: 'Slaapdoel gehaald',
      right: 'Korter geslapen',
      ...groups((d) => (d.sleep == null ? undefined : d.sleep >= sleepGoal * 60)),
    },
    ...(middle != null
      ? [
          {
            title: 'Body Battery bij het opstaan',
            left: 'Vanaf ' + number(Math.ceil(middle)) + ' punten',
            right: 'Onder ' + number(Math.ceil(middle)) + ' punten',
            ...groups((d) => (d.wakeBattery == null ? undefined : d.wakeBattery >= middle)),
          },
        ]
      : []),
    {
      title: 'De dag na het sporten',
      left: 'Na ≥ 90 min',
      right: 'Na 1–89 min',
      ...groups((d) => {
        const v = days.get(shift(d.date, -1))
        return v && v >= 60 ? v >= 5400 : undefined
      }),
    },
  ]
}
