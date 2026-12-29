import test from 'node:test'
import assert from 'node:assert/strict'
import { initial, range, shift, type Activity, type Data, type Day } from '../app/core'
import { open } from '../health/book'
import { bandOf, hrvTrend, normal, reading } from '../health/normal'
import { apart, clock, ewma, line, median, permutation, quantile, random, spread, survivors } from '../health/stats'
import { activeWeek, balance, condition, dayLoad, heavy, intensity, loadOf, plan, usualWeek } from '../health/load'
import { bedtime, debt, regularity, weekendShift } from '../health/sleep'
import { recovery, strain, verdict } from '../health/verdict'
import { bests, outlook, paces, raceTime, riegel, threshold, vdot } from '../health/running'
import { trend, weight } from '../health/trends'
import { findings, progress } from '../health/habits'
import { charged, costs, current, forecast } from '../health/energy'
import { strengthSession } from '../app/health'

const today = '2026-06-16'
const wave = [0, 1, -1, 2, -2, 1, 0, -1, 2, -2, 0, 1, -1, 0]
const night = (date: string, i: number, extra: Partial<Day> = {}): Day => ({
  date, sleep: 460 + 6 * wave[i % 14], hrv: 60 + wave[i % 14], rest: 48 + wave[(i + 3) % 14] * 0.5, breath: 14 + wave[(i + 5) % 14] * 0.1,
  temp: wave[(i + 7) % 14] * 0.05, sleepStart: 1380, sleepEnd: 420, awake: 20, sleepNeed: 465, wakeBattery: 88 + wave[i % 14], drained: 60, ...extra,
})
const history = (days: number, end = shift(today, -1)) => range(end, days).map((d, i) => night(d, i))
const act = (date: string, over: Partial<Activity> = {}): Activity => ({
  id: 'a' + date + (over.clock ?? '') + (over.sport ?? ''), date, clock: '10:00', sport: 'Hardlopen', name: 'Loop', sec: 3000, km: 9, load: 80, ...over })
const book = (data: Partial<Data>, pref = initial) => open({ days: data.days ?? [], acts: (data.acts ?? []).slice().sort((a, b) => (b.date + b.clock).localeCompare(a.date + a.clock)) }, pref)
const near = (a: number | undefined, b: number, margin: number) => assert.ok(a != null && Math.abs(a - b) <= margin, a + ' is not within ' + margin + ' of ' + b)

test('statistics skip missing values, handle midnight and are reproducible', () => {
  assert.equal(median([3, undefined, 1, 2, null]), 2)
  assert.equal(quantile([1, 2, 3, 4], 0.5), 2.5)
  assert.equal(quantile([], 0.5), undefined)
  near(spread([1, 2, 3, 4, 100]), 1.4826, 1e-9)
  const c = clock([1430, 10, 1420, 20])!
  near(apart(c.center, 0), 0, 0.5)
  assert.equal(clock([0, 720]), undefined)
  assert.equal(apart(10, 1430), 20)
  near(ewma(Array(400).fill(50), 42).at(-1), 50, 0.01)
  near(line([[0, 1], [1, 3], [2, 5], [3, 7]])!.slope, 2, 1e-9)
  const a = random(5), b = random(5)
  assert.deepEqual([a(), a(), a()], [b(), b(), b()])
  assert.ok(permutation([10, 11, 12, 13, 14, 15, 16], [1, 2, 3, 4, 5, 6, 7]) < 0.01)
  assert.ok(permutation([1, 4, 2, 6, 3, 5], [3, 5, 1, 6, 2, 4]) > 0.5)
  assert.deepEqual(survivors([0.001, 0.8, 0.02, 0.5]), [true, false, true, false])
})

test('normal is the median of the 28 days before, never the day itself', () => {
  const days = history(40)
  const b = book({ days: [...days, night(today, 0, { rest: 90 })] })
  const band = normal(b, today, 'rest')!
  assert.equal(band.n, 28)
  assert.equal(band.early, false)
  near(band.mid, 48, 0.6)
  assert.equal(reading(b, today, 'rest').side, 'worse')
  assert.equal(reading(b, today, 'hrv').side, 'usual')
  assert.equal(reading(b, shift(today, 5), 'rest').side, 'unknown')
})
test('fewer than 14 nights give a wider, provisional band and under 7 none', () => {
  assert.equal(bandOf([50, 50, 50, 50, 50, 50], 'rest'), undefined)
  const early = bandOf(Array(9).fill(50), 'rest')!, full = bandOf(Array(20).fill(50), 'rest')!
  assert.equal(early.early, true)
  assert.ok(early.high > full.high)
  // A perfectly flat series still tolerates ordinary measurement noise.
  near(full.high, 51.8, 1e-6)
  const hrv = bandOf([50, 55, 60, 65, 70, 60, 58, 62, 61, 59, 63, 57, 60, 60], 'hrv')!
  near(hrv.low * hrv.high, hrv.mid ** 2, 0.01)
})
test('a manual thermometer value never counts as a skin temperature deviation', () => {
  const b = book({ days: [...history(30), night(today, 0, { temp: 1.4, tempManual: true })] })
  assert.equal(reading(b, today, 'temp').value, undefined)
})

test('an ordinary night scores 75 and only sleep and resting heart rate can earn a bonus', () => {
  const days = history(30), at = (o: Partial<Day>) => recovery(book({ days: [...days, night(today, 0, { sleep: 460, hrv: 60, rest: 48, breath: 14, temp: 0, ...o })] }), today)
  near(at({}).score, 75, 2)
  assert.equal(at({}).confidence, 'high')
  near(at({ hrv: 200 }).score, 75, 2)
  assert.ok(at({ rest: 44 }).score! > 80)
  assert.ok(at({ hrv: 40, rest: 56, breath: 16 }).score! < 45)
  // Two signals are not enough for a judgement.
  assert.equal(at({ hrv: undefined, rest: undefined, breath: undefined }).score, undefined)
})
test('the first two weeks give a low-confidence verdict and say what is missing', () => {
  const b = book({ days: [...history(9), night(today, 0)] })
  const v = verdict(b, today)
  assert.equal(v.confidence, 'low')
  assert.equal(v.nights, 9)
  assert.equal(v.missing, 5)
  const none = verdict(book({ days: [...history(3), night(today, 0)] }), today)
  assert.equal(none.state, 'unknown')
  assert.equal(none.body, 'unknown')
})

test('several signals together raise the strain level, one alone does not', () => {
  const days = history(30), at = (o: Partial<Day>, y: Partial<Day> = {}) => {
    const list = [...days, night(today, 0, { hrv: 60, rest: 48, breath: 14, temp: 0, ...o })]
    Object.assign(list[list.length - 2], y)
    return strain(book({ days: list }), today)
  }
  assert.equal(at({}).level, 'none')
  assert.equal(at({ breath: 15.2 }).level, 'none')
  assert.equal(at({ rest: 51, breath: 14.8 }).level, 'raised')
  const high = at({ rest: 56, breath: 16, hrv: 45 })
  assert.equal(high.level, 'high')
  assert.equal(high.flags.length, 3)
  assert.equal(at({ rest: 51, breath: 14.8 }, { rest: 51.5, breath: 14.9 }).level, 'high')
  assert.equal(at({ rest: 51, breath: 14.8 }, { habits: { alcohol: true } }).cause, 'alcohol')
  assert.equal(strain(book({ days }), today).level, 'unknown')
})

test('the verdict adds up its reasons and one illness overrules everything', () => {
  const days = history(40)
  const acts = range(shift(today, -2), 40).filter((_, i) => i % 2 === 0).map(d => act(d))
  const run = (o: Partial<Day> = {}, extra: Activity[] = []) => verdict(book({ days: [...days, night(today, 0, { hrv: 62, rest: 46, sleep: 480, ...o })], acts: [...acts, ...extra] }), today)
  const good = run()
  assert.equal(good.state, 'go')
  assert.equal(good.body, 'fresh')
  assert.ok(good.reasons.some(r => r.code === 'fresh'))
  const after = run({}, [act(shift(today, -1), { sport: 'Fietsen', sec: 8800, load: 160, name: 'Lange rit' })])
  assert.equal(after.state, 'steady')
  assert.ok(after.reasons.some(r => r.code === 'heavy' && r.activity.name === 'Lange rit'))
  assert.equal(run({ habits: { sick: true } }).state, 'rest')
  assert.equal(run({ labCheck: 1 }).state, 'easy')
  assert.equal(run({ hrv: 44, rest: 56, breath: 16 }).state, 'rest')
  assert.ok(run({ sleep: 330 }).reasons.some(r => r.code === 'short' && r.missed === 135))
  // The order of the reasons puts what matters most first.
  const list = run({ hrv: 44, rest: 56, breath: 16, sleep: 330 }).reasons
  assert.equal(list[0].code, 'strain')
})
test('the moment follows the clock and what is already done', () => {
  const days = [...history(40), night(today, 0)]
  const acts = range(shift(today, -1), 40).filter((_, i) => i % 2 === 0).map(d => act(d))
  const at = (minutes: number, extra: Activity[] = []) => verdict(book({ days, acts: [...acts, ...extra] }), today, { today, minutes }).moment
  assert.equal(at(600), 'before')
  assert.equal(at(840, [act(today, { load: 90 })]), 'trained')
  assert.equal(at(1310), 'evening')
  assert.equal(verdict(book({ days, acts }), shift(today, -3), { today, minutes: 600 }).moment, 'past')
})

test('Garmin load comes first and gaps are filled on your own scale, marked as an estimate', () => {
  const acts = range(today, 30).map(d => act(d, { hr: 145, maxHr: 185, load: 100 }))
  const b = book({ days: history(40), acts: [...acts, act(today, { id: 'x', clock: '18:00', hr: 145, load: undefined })] })
  const [first, second] = b.on(today)
  assert.deepEqual(loadOf(b, first), { value: 100, source: 'garmin' })
  const guess = loadOf(b, second)
  assert.equal(guess.source, 'heart')
  near(guess.value, 100, 1)
  assert.equal(dayLoad(b, today).estimated, true)
  assert.equal(loadOf(b, act(today, { load: undefined, sport: 'Hardlopen' })).source, 'time')
  assert.equal(loadOf(b, act(today, { load: undefined, rpe: 5 })).source, 'effort')
})
test('the legs of a triathlon count once', () => {
  const b = book({ acts: [act(today, { id: 'p', garminId: '1', load: 200, name: 'Triatlon' }), act(today, { id: 'c', clock: '11:00', garminId: '2', parentId: '1', load: 90 }),
    act(today, { id: 'o', clock: '20:00', garminId: '3', parentId: '99', load: 10 })] })
  assert.equal(dayLoad(b, today).value, 210)
})
test('the usual week needs three complete weeks and never invents empty ones', () => {
  const acts = (n: number) => range(today, n).map(d => act(d, { load: 50 }))
  assert.equal(usualWeek(book({ acts: acts(27) }), today).value, undefined)
  assert.equal(usualWeek(book({ acts: acts(28) }), today).value, 350)
  const b = book({ acts: acts(60) })
  const now = balance(b, today)
  assert.equal(now.ratio, 1)
  assert.equal(now.side, 'usual')
  assert.equal(now.streak, 30)
  const spike = book({ acts: [...acts(60), act(today, { id: 'big', clock: '18:00', load: 200 })] })
  assert.equal(balance(spike, today).side, 'high')
})
test('today fits inside your usual week and never jumps past your hardest days', () => {
  const acts = range(shift(today, -1), 56).filter((_, i) => i % 2 === 0).map(d => act(d, { load: 80, sec: 3000 }))
  const b = book({ acts })
  const go = plan(b, today, 'go')
  assert.equal(go.basis, 'week')
  assert.ok(go.high > go.low && go.high <= 92, JSON.stringify(go))
  assert.equal(go.sports[0].sport, 'Hardlopen')
  assert.ok(go.sports[0].high <= 55)
  // "Keep it short" after a heavy day and the suggested minutes say the same.
  const plain = plan(b, today, 'steady'), short = plan(b, today, 'steady', true)
  assert.ok(short.high > 0 && short.high < 80 && short.high <= plain.high, JSON.stringify([plain, short]))
  assert.equal(plan(b, today, 'rest').high, 0)
  assert.ok(plan(b, today, 'easy').high <= 40)
  assert.equal(plan(book({}), today, 'go').basis, 'none')
  const week = [...acts, ...range(shift(today, -1), 6).map(d => act(d, { id: 'x' + d, clock: '19:00', load: 120 }))]
  assert.equal(plan(book({ acts: week }), today, 'steady').full, true)
})
test('heavy means heavy for you', () => {
  const acts = range(shift(today, -1), 40).map((d, i) => act(d, { load: 40 + (i % 8) * 10, sec: 2400 }))
  const b = book({ acts: [...acts, act(today, { load: 105, sec: 3000 })] })
  assert.equal(heavy(b, today), true)
  assert.equal(heavy(book({ acts: [...acts, act(today, { load: 50, sec: 3000 })] }), today), false)
  assert.equal(heavy(book({ acts: [act(today, { sport: 'Fietsen', load: 50, sec: 7300 })] }), today), true)
})
test('fitness, intensity and weekly movement', () => {
  const acts = range(today, 120).map(d => act(d, { load: 50, zones: [600, 1500, 300, 500, 100] }))
  const c = condition(book({ acts }), today, 30)
  assert.equal(c.points.length, 30)
  assert.equal(c.early, false)
  near(c.points.at(-1)!.fatigue, 50, 0.1)
  assert.ok(c.points.at(-1)!.fitness < 50)
  const i = intensity(book({ acts }), today)
  near(i.low, 0.7, 1e-9)
  near(i.high, 0.2, 1e-9)
  const days = range(today, 7).map((date): Day => ({ date, moderate: 20, vigorous: 5, steps: 9000 }))
  const w = activeWeek(book({ days, acts: [act(today, { sport: 'Kracht', discipline: 'Krachttraining', km: undefined })] }), today, strengthSession)
  assert.equal(w.minutes, 210)
  assert.equal(w.strength, 1)
  assert.equal(activeWeek(book({}), today, strengthSession).minutes, undefined)
})

test('sleep debt, regularity and bedtime', () => {
  const days = history(30)
  days.push(night(today, 0, { sleep: 345 }))
  const b = book({ days })
  const d = debt(b, today)
  assert.equal(d.nights, 7)
  assert.ok(d.minutes! >= 120 && d.minutes! < 180, String(d.minutes))
  const same = book({ days: range(today, 14).map(date => night(date, 0, { sleepStart: 1380, sleepEnd: 420 })) })
  assert.equal(regularity(same, today).index, 100)
  const shifted = book({ days: range(today, 14).map((date, i) => night(date, 0, i % 2 ? { sleepStart: 1380, sleepEnd: 420 } : { sleepStart: 60, sleepEnd: 540 })) })
  near(regularity(shifted, today).index, 66.7, 1)
  assert.equal(regularity(book({ days: history(4) }), shift(today, -1)).index, undefined)
  const bed = bedtime(same, today)!
  assert.equal(bed.wake, 420)
  assert.equal(bed.source, 'usual')
  // 465 minutes of need, 20 minutes awake: lights out before 22:55.
  assert.equal(bed.to, 1375 - bed.extra)
  const own = bedtime(book({ days: [...history(20), night(today, 0, { goalWake: 360 })] }), today)!
  assert.equal(own.source, 'own')
  assert.equal(own.wake, 360)
  const garmin = bedtime(book({ days: [...history(20), night(today, 0, { bedFrom: 1350, bedTo: 1380, nextNeed: 480 })] }), today)!
  assert.deepEqual([garmin.source, garmin.from, garmin.to, garmin.wake], ['garmin', 1350, 1380, 420])
  const late = book({ days: range(today, 28).map(date => {
    const off = [0, 6].includes(new Date(date + 'T12:00').getDay())
    return night(date, 0, off ? { sleepStart: 60, sleepEnd: 540 } : {})
  }) })
  assert.equal(weekendShift(late, today), 120)
})
test('the weekly HRV average is judged against the weeks before it', () => {
  const days = history(42)
  assert.equal(hrvTrend(book({ days }), shift(today, -1)).side, 'within')
  const low = days.map((d, i) => (i >= 35 ? { ...d, hrv: 52 } : d))
  assert.equal(hrvTrend(book({ days: low }), shift(today, -1)).side, 'below')
  assert.equal(hrvTrend(book({ days: days.slice(-12) }), shift(today, -1)).side, undefined)
})

test('body battery: what the night gave, what training cost and where the day ends', () => {
  const days = history(20)
  days.push(night(today, 0, { battery: 60, batteryAt: Date.parse(today + 'T14:00:00+02:00'), wakeBattery: 90,
    batteryEvents: [{ kind: 'SLEEP', at: 0, min: 470, impact: 58 }, { kind: 'ACTIVITY', at: 1, min: 50, impact: -14, activity: '77' }] }))
  const b = book({ days, acts: [act(today, { garminId: '77', batteryChange: -9 }), act(shift(today, -1), { batteryChange: -20 }), act(shift(today, -2), { batteryChange: undefined })] })
  assert.equal(charged(b, today), 58)
  assert.deepEqual(costs(b, today).map(c => c.cost), [14, 20])
  assert.equal(current(b.day(today))!.since, -30)
  const f = forecast(b, today, 840)!
  assert.ok(f.value < 60 && f.value > 5)
  assert.ok(f.low <= f.value && f.value <= f.high)
  assert.equal(forecast(book({ days: [night(today, 0, { battery: 60 })] }), today, 840), undefined)
})

test('race predictions match the published tables', () => {
  near(vdot(5, 1200), 49.8, 0.15)
  near(raceTime(50, 21.0975), 5495, 25)
  near(raceTime(50, 10), 2481, 12)
  near(riegel(2400, 10, 21.0975), 5296, 2)
  const p = paces(50)
  near(p.threshold, 256, 6)
  assert.ok(p.interval < p.threshold && p.threshold < p.easy[1] && p.easy[1] < p.easy[0])
})
test('the half marathon outlook uses your own fastest stretches', () => {
  const acts = [act(shift(today, -20), { km: 12, sec: 3900, best: { 5: 1380, 10: 2880 } }), act(shift(today, -5), { km: 15, sec: 5000 }),
    act(shift(today, -200), { best: { 10: 2000 } }), act(shift(today, -3), { best: { 5: 300 } })]
  const b = book({ acts })
  assert.deepEqual(bests(b, shift(today, -119), today).map(x => [x.key, x.sec]).slice(0, 1), [['5', 1380]])
  const o = outlook(b, today, { km: 21.0975, sec: 5400 })
  assert.equal(o.basis, 'run')
  near(o.time, 1380 * (21.0975 / 5) ** 1.06, 1)
  assert.ok(o.low! < o.time! && o.time! < o.high!)
  near(o.pace, 256, 0.1)
  assert.equal(o.longest, 15)
  assert.equal(o.next, 16.5)
  const none = outlook(book({}), today, { km: 21.0975, sec: 5400 })
  assert.equal(none.basis, 'none')
  assert.equal(none.time, undefined)
  const lungs = outlook(book({ days: [{ date: today, vo2General: 50 }] }), today, { km: 21.0975, sec: 5400 })
  assert.equal(lungs.basis, 'vo2')
  near(lungs.time, 5495, 25)
})
test('threshold power prefers your own setting over an estimate', () => {
  const acts = [act(today, { sport: 'Fietsen', powerBest: { 1200: 250 } })]
  assert.deepEqual([threshold(book({ acts }), today)!.watts, threshold(book({ acts }), today)!.source], [238, 'best20'])
  assert.equal(threshold(book({ acts }, { ...initial, ftp: 260 }), today)!.watts, 260)
})

test('a trend is only clear when it exceeds the noise', () => {
  const days = range(today, 60).map((d, i) => night(d, i, { rest: (i < 30 ? 52 : 48) + wave[i % 14] * 0.5 }))
  const t = trend(book({ days }), 'rest', today, 30)
  assert.equal(t.clear, true)
  assert.equal(t.good, true)
  near(t.change, -4, 0.3)
  const flat = trend(book({ days: range(today, 60).map((d, i) => night(d, i)) }), 'rest', today, 30)
  assert.equal(flat.clear, false)
  assert.equal(trend(book({ days: days.slice(-20) }), 'rest', today, 30).change, undefined)
  // A short history starts at its first measurement, two weeks at least.
  const young = (n: number) => trend(book({ days: range(today, n).map((d, i) => night(d, i)) }), 'rest', today, 84).points
  assert.deepEqual([young(9).length, young(20).length, young(200).length], [14, 20, 84])
  assert.equal(young(20)[0].date, shift(today, -19))
  const kilos = range(today, 40).filter((_, i) => i % 3 === 0).map((date, i): Day => ({ date, weightKg: 80 - i * 0.2 }))
  const w = weight(book({ days: kilos }), today)
  near(w.perWeek, -0.47, 0.03)
  assert.equal(weight(book({ days: [{ date: today, weightKg: 80 }] }), today).perWeek, undefined)
})

test('habits: a real effect is found, coincidence is not', () => {
  const next = random(11)
  const noise = () => Math.round((next() - 0.5) * 6)
  const days: Day[] = []
  range(today, 150).forEach((date, i) => {
    const drank = i > 0 && days[i - 1].habits!.alcohol
    days.push(night(date, 0, { hrv: 60 + noise() - (drank ? 9 : 0), rest: 48 + noise() / 3 + (drank ? 3 : 0), sleep: 460 + 4 * noise(), wakeBattery: 85 + noise(),
      habits: { alcohol: i % 7 === 5 || i % 7 === 6, screen: next() > 0.5 } }))
  })
  const list = findings(book({ days }), today)
  const alcohol = list.find(f => f.question === 'alcohol' && f.outcome === 'hrv')!
  assert.equal(alcohol.strength, 'clear')
  assert.ok(alcohol.effect < -6 && alcohol.effect > -12, String(alcohol.effect))
  assert.ok(list.find(f => f.question === 'alcohol' && f.outcome === 'rest')!.effect > 1)
  assert.ok(list.filter(f => f.question === 'screen').every(f => f.strength !== 'clear'))
  assert.equal(progress(book({ days }), today).find(p => p.key === 'alcohol')!.left, 0)
  assert.equal(findings(book({ days: days.slice(-15) }), today).length, 0)
})
