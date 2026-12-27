import test from 'node:test'
import assert from 'node:assert/strict'
import { calendarData, intensity } from '../app/activity-calendar'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { AppContext, type Context } from '../app/context'
import { ActivityMap } from '../app/activity-map'
import { dt, dur, shift, type Activity } from '../app/core'
import { matches, splitSessions } from '../app/sports'

const today = '2026-12-23'
function session(id: string, sec: number, patch: Partial<Activity> = {}): Activity {
  return { id, sec, date: today, name: id, clock: '18:30', sport: 'Hardlopen', ...patch }
}

test('Rolling calendar covers exactly 365 local dates through the selected day', () => {
  const oldest = shift(today, -364)
  const data = calendarData([
    session('today', 1800),
    session('before', 120, { date: shift(oldest, -1) }),
    session('first', 1200, { date: oldest }),
    session('future', 600, { date: shift(today, 1) }),
  ], today)
  assert.equal(data.days.length, 365)
  assert.equal(data.weeks, 53)
  assert.equal(data.days[0].date, oldest)
  assert.equal(data.offset, 2)
  assert.equal(data.days.at(-1)?.date, today)
  assert.equal(data.active, 2)
  assert.equal(data.total, 3000)
  assert.equal(intensity(data.days[1], 'time'), 0)
  assert.equal(intensity(data.days[1], 'count'), 0)
})

test('Calendar years keep leap day, DST dates, Mondays and partial weeks in their correct slots', () => {
  for (const year of ['2012', '2024', '2025', '2026']) {
    const data = calendarData([], today, year)
    assert.equal(data.start, year + '-01-01')
    assert.equal(data.end, year === '2026' ? today : year + '-12-31')
    assert.equal(data.ticks.length, 12)
    assert.equal(new Set(data.days.map((d) => d.date)).size, data.days.length)
    for (const [i, day] of data.days.entries()) {
      if (i) assert.equal(day.date, shift(data.days[i - 1].date, 1))
      assert.equal((i + data.offset) % 7, (dt(day.date).getDay() + 6) % 7)
    }
    assert.equal(data.active, 0)
    if (year === '2012') assert.equal(data.weeks, 54)
    if (year === '2024') {
      assert.equal(data.days.length, 366)
      assert.equal(data.days[59].date, '2024-02-29')
      assert.equal(data.offset, 0)
    }
    if (year === '2025') assert.equal(data.days.length, 365)
  }
  const first = calendarData([], '2026-01-01', '2026')
  assert.equal(first.days.length, 1)
  assert.equal(first.weeks, 1)
  assert.equal(first.offset, 3)
})

test('A day combines sports and keeps all details, without adding multisport legs twice', () => {
  const run = session('loop', 750)
  const multi = session('duatlon', 3000, { sport: 'Overig', garminId: '01234' })
  const bike = session('fiets', 1700, { sport: 'Fietsen', parentId: '01234' })
  const { sessions, legs } = splitSessions([run, multi, bike])
  const data = calendarData(sessions, today)
  const day = data.days.at(-1)!
  assert.equal(data.active, 1)
  assert.equal(data.total, 3750)
  assert.equal(day.seconds, data.total)
  assert.deepEqual(day.sessions, [run, multi])
  assert.equal(intensity(day, 'time'), 3)
  assert.equal(intensity(day, 'count'), 2)
  assert.equal(calendarData(legs, today).total, 1700)
  assert.equal(calendarData(sessions.filter((a) => matches(a, 'Hardlopen')), today).total, 750)
})

test('Consistent daily colour thresholds use seconds and cap the number of sessions at four', () => {
  for (const [seconds, level] of [[1,1], [1799,1], [1800,2], [3599,2], [3600,3], [7199,3], [7200,4], [15000,4]]) {
    assert.equal(intensity(calendarData([session('a', seconds)], today).days.at(-1)!, 'time'), level)
  }
  for (let i=0; i<=6; i++) {
    const sessions = Array.from({length:i}, (_, k) => session('s' + k, 1200))
    assert.equal(intensity(calendarData(sessions, today).days.at(-1)!, 'count'), Math.min(i, 4))
  }
})

test('Unknown durations are distinguished from an empty day and never hide other sessions', () => {
  const sessions = [session('a', 0), session('b', NaN)]
  const data = calendarData(sessions, today)
  assert.equal(data.total, 0)
  assert.equal(data.missing, 2)
  assert.equal(data.active, 1)
  assert.equal(intensity(data.days.at(-1)!, 'time'), 'unknown')
  assert.equal(intensity(data.days.at(-1)!, 'count'), 2)
  const combined = calendarData(sessions.concat(session('c', 1800)), today).days.at(-1)!
  assert.equal(combined.missing, 2)
  assert.equal(combined.seconds, 1800)
  assert.equal(intensity(combined, 'time'), 2)
  assert.equal(intensity(combined, 'count'), 3)
})

test('The visible total and day labels use the activity list rounding, with one keyboard tab stop', () => {
  const seconds = 8812
  const html = renderToStaticMarkup(
    createElement(AppContext.Provider, { value: { date: today, today } as Context },
      createElement(ActivityMap, {
        sessions: [session('ride', seconds)], years: ['2027', '2026'], selection: 'Fietsen',
      }),
    ),
  )
  assert.ok(html.includes('1 activiteit · ' + dur(seconds)))
  assert.ok(html.includes('<span>' + dur(seconds) + '</span>'))
  assert.match(html, /1 actieve dag/)
  assert.match(html, /Fietsen/)
  assert.equal((html.match(/class="mapCell"/g) || []).length, 365)
  assert.equal((html.match(/tabindex="0"/gi) || []).length, 1)
  assert.equal((html.match(/aria-current="date"/g) || []).length, 1)
  assert.ok(!html.includes('2027'))
})
