import type { Day } from './core'
import type { EventMesg, SleepLevelMesg } from '@garmin/fitsdk'

export const sleepStages = ['awake', 'rem', 'light', 'deep'] as const
export type SleepStage = typeof sleepStages[number]
export type SleepInterval = { start: number; end: number; stage: SleepStage | 'unknown' }
export type SleepTimeline = {
  source: 'fit' | 'garmin'
  segments: SleepInterval[]
  offsetMinutes?: number
  partialStart?: boolean
}

export const minuteMs = 60_000
export const maxNightMs = 25 * 60 * minuteMs
export const maxSegments = 2000

// Use absolute times for the horizontal scale, even when the clocks change in Belgium.
const brussels = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Brussels', year:'numeric', month:'2-digit', day:'2-digit',
  hourCycle:'h23', hour:'2-digit', minute:'2-digit', second:'2-digit'
})
export function localStamp(ms: number, offsetMinutes?: number) {
  return offsetMinutes == null
    ? brussels.format(ms)
    : new Date(ms + offsetMinutes * minuteMs).toISOString()
}
export function localMinute(ms: number, offsetMinutes?: number) {
  const time = localStamp(ms, offsetMinutes)
  return +time.slice(11,13) * 60 + +time.slice(14,16)
}
export function validInstant(ms: number) {
  return Number.isSafeInteger(ms) && ms >= 1e12 && ms < 1e13
}

// Only time-stamped intervals can enter a night. Fill holes explicitly and reject
// contradictory overlaps instead of assigning the same time to two stages.
export function normalizeNight(parts: SleepInterval[], from?: number, to?: number) {
  if (parts.length > maxSegments * 2) return
  const sorted = parts.filter(p => validInstant(p.start) && validInstant(p.end) && p.start < p.end)
    .sort((a,b) => a.start-b.start || a.end-b.end)
  if (!sorted.length) return
  const start = from ?? sorted[0].start
  const end = to ?? Math.max(...sorted.map(p=>p.end))
  if (!validInstant(start) || !validInstant(end) || end <= start || end - start > maxNightMs) return
  const result: SleepInterval[] = []
  let edge = start
  function append(until: number, stage: SleepInterval['stage']) {
    if (until <= edge) return
    const last = result.at(-1)
    if (last?.stage === stage) last.end = until
    else result.push({start:edge, end:until, stage})
    edge = until
  }
  for (const part of sorted) {
    if (part.end <= start || part.start >= end) continue
    const left = Math.max(start, part.start)
    if (left < edge && result.at(-1)?.stage !== part.stage) return
    append(left, 'unknown')
    append(Math.min(end, part.end), part.stage)
  }
  append(end, 'unknown')
  if (result.length > maxSegments || !result.some(p => p.stage !== 'unknown')) return
  return result
}

export function hasSleepSummary(d: Day) {
  return d.sleep!=null || d.sleepStart!=null || d.sleepEnd!=null || d.awakeCount!=null ||
    d.score!=null || sleepStages.some(k=>d[k]!=null)
}

export function stageMinutes(segments: SleepInterval[]) {
  const totals: Record<SleepInterval['stage'],number> = { awake:0, rem:0, light:0, deep:0, unknown:0 }
  for (const p of segments) totals[p.stage] += (p.end - p.start) / minuteMs
  return totals
}

// A recorded window can include awake time at its edges. Refine that
// boundary only if a manual or separate clock does not already disagree.
export function nightTimes(day: Day) {
  let {sleepStart,sleepEnd} = day
  if (day.sleepTimeline) {
    const {segments,offsetMinutes,partialStart} = day.sleepTimeline
    const first = segments.find(p=>p.stage!=='awake')
    const last = segments.findLast(p=>p.stage!=='awake')
    if (!partialStart && first && first.stage!=='unknown' &&
        (sleepStart==null || sleepStart===localMinute(segments[0].start,offsetMinutes)))
      sleepStart = localMinute(first.start,offsetMinutes)
    if (last && last.stage!=='unknown' &&
        (sleepEnd==null || sleepEnd===localMinute(segments.at(-1)!.end,offsetMinutes)))
      sleepEnd = localMinute(last.end,offsetMinutes)
  }
  return {sleepStart,sleepEnd}
}

export function withNight(day: Day, timeline: SleepTimeline): Day {
  const {segments,partialStart} = timeline
  const result: Day = { ...day, sleepTimeline:timeline }
  const {sleepStart,sleepEnd} = nightTimes(result)
  if (sleepStart!=null) result.sleepStart = sleepStart
  if (sleepEnd!=null) result.sleepEnd = sleepEnd
  const totals = stageMinutes(segments)
  if (!partialStart && !totals.unknown) {
    for (const key of sleepStages) result[key] ??= totals[key]
    result.sleep ??= totals.light + totals.deep + totals.rem
  }
  return result
}

// Garmin sleep FIT records timestamp the END of each level. An explicit start
// event anchors the first level. Without it only subsequent spans are known.
export function fitNight(levels: SleepLevelMesg[], events: EventMesg[]): Day | undefined {
  if (!levels.length || levels.length > maxSegments * 2) return
  const times = levels.map(l => Number(l.timestamp))
  if (times.some((t,i) => !validInstant(t) || (i > 0 && t < times[i-1]))) return
  const starts = events.filter(e => e.eventType === 'start' || e.eventType === 0)
    .map(e => Number(e.timestamp)).filter(t => validInstant(t) && t <= times[0])
  const first = starts.length ? starts.reduce((a,b)=>Math.max(a,b)) : undefined
  const parts: SleepInterval[] = levels.map(({sleepLevel},i) => ({
    start:i ? times[i-1] : first ?? times[0],
    end:times[i],
    stage: sleepStages.find(key => key === sleepLevel) ?? 'unknown'
  }))
  const segments = normalizeNight(parts)
  if (!segments) return
  const date = localStamp(segments.at(-1)!.end).slice(0,10)
  return withNight({date}, {
    source:'fit', segments, ...(first == null && levels[0].sleepLevel !== 'unmeasurable' ? {partialStart:true} : {})
  })
}

// A wellness ZIP may also contain workouts and other measurements. This import
// fills missing sleep fields and keeps existing diary entries and summaries.
export function nightImports(incoming: Day[], existing: Day[]) {
  const saved = new Map(existing.map(d=>[d.date,d]))
  const nights: Day[] = []
  for (const day of incoming) {
    if (!day.sleepTimeline) continue
    const night: Day = {date:day.date, sleepTimeline:day.sleepTimeline}
    const current=saved.get(day.date)
    for (const key of ['sleepStart','sleepEnd','sleep','awakeCount',...sleepStages] as const) {
      if (day[key]!=null && current?.[key]==null) night[key]=day[key]
    }
    nights.push(night)
  }
  return nights
}

// A night is labelled by the morning date. Negative minutes are on the
// preceding evening. Never place phases on a clock using durations alone.
export function nightWindow(day:Day){
  const timeline=day.sleepTimeline
  if(timeline){
    const first=timeline.segments[0].start,last=timeline.segments.at(-1)!.end
    const clock=(ms:number)=>localMinute(ms,timeline.offsetMinutes)+ms%minuteMs/minuteMs
    const start=clock(first),end=clock(last)
    const previous=localStamp(first,timeline.offsetMinutes).slice(0,10)<localStamp(last,timeline.offsetMinutes).slice(0,10)
    const from=start-(previous?1440:0)
    if(end>from) {
      // A shared wall-clock scale cannot represent a repeated or missing hour.
      const linear=Math.abs((end-from)*minuteMs-(last-first))<1
      return {from,to:end,segments:linear?timeline.segments:undefined}
    }
  }
  const {sleepStart,sleepEnd}=nightTimes(day)
  if(sleepStart==null||sleepEnd==null||sleepStart===sleepEnd)return
  return {from:sleepStart-(sleepStart>sleepEnd?1440:0),to:sleepEnd,segments:undefined}
}

export function zoomNight(timeline:SleepTimeline,focus?:number){
  const {segments}=timeline
  const first=segments[0].start,last=segments.at(-1)!.end
  const width=120*minuteMs
  const canZoom=last-first>width
  if(!canZoom||focus==null)return {start:first,end:last,canZoom}
  const start=Math.max(first,Math.min(last-width,focus-width/2))
  return {start,end:start+width,canZoom}
}
