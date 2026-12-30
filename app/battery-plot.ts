import type { Day } from './core'
import type { TimeAxis } from './visuals'
import { batteryGapMs, batteryPoint, batteryWindow } from './body-battery'
import { localMinute, minuteMs } from './sleep-timeline'
import { asTime } from './health'
import { clockTime } from './device'
import { l } from './locale'

type Reading = { t:number; v:number; at:number; approximate?:boolean }
type Plot = {
  list: (number | undefined)[]
  ticks: string[]
  readings?: Reading[]
  timeAxis?: TimeAxis
  caption: string
}

// Old backups only carry ten-minute values. Mark those as approximate until
// the original samples arrive. Never place a daily summary on the time axis.
export function batteryPlot(day:Day, fullDay=false):Plot {
  const measured = batteryPoint(day)
  const slots = day.energy ?? []
  if (!day.batteryReadings?.length) {
    const end = slots.findLastIndex(v=>v!=null)
    const list = slots.slice(0,fullDay ? slots.length : end+1).map(v=>v??undefined)
    const ticks = list.map((_,i)=>asTime(i*10))
    if (measured && end>=0) {
      list[end] = measured.value
      ticks[end] = clockTime(measured.at)
    }
    return {list,ticks,caption:l('Per 10 min','Every 10 min','Alle 10 Min.','Par 10 min')}
  }

  const {start,end} = batteryWindow(day.date)
  const readings:Reading[] = day.batteryReadings.map(p=>({t:localMinute(p.at),v:p.value,at:p.at}))
  if (measured && measured.at > readings.at(-1)!.at && measured.at < end)
    readings.push({t:localMinute(measured.at),v:measured.value,at:measured.at})
  const exactCount = readings.length
  const lastClock = asTime(readings.at(-1)!.t)
  const covered = new Set(readings.map(p=>Math.floor(p.t/10)))
  slots.forEach((v,i)=>{
    if (v==null || covered.has(i)) return
    const t = i*10
    let at = start + t*minuteMs
    // A legacy bin has no UTC offset. Skip nonexistent spring clock times.
    if (end-start!==86400000 && localMinute(at)!==t) at+=end-start-86400000
    if (at>=start && at<end && localMinute(at)===t) readings.push({t,v,at,approximate:true})
  })
  readings.sort((a,b)=>a.at-b.at)
  const until = fullDay ? end : Math.max(start+minuteMs,readings.at(-1)!.at)
  const breaks = new Set<number>()
  readings.forEach((p,i)=>{
    if (i && p.at-readings[i-1].at > batteryGapMs) breaks.add(i)
  })
  const middle = asTime(localMinute(start+(until-start)/2))
  const labels = fullDay ? ['00:00',middle,'24:00'] :
    [...new Set(['00:00',middle,asTime(readings.at(-1)!.t)])]
  const count = exactCount===1 ? l('1 meting','1 sample','1 Messwert','1 mesure') :
    exactCount+' '+l('metingen','samples','Messwerte','mesures')
  const legacy = readings.length>exactCount ? l(' · ≈ per 10 min',' · ≈ 10 min',' · ≈ 10 Min.',' · ≈ 10 min') : ''
  return {
    list: readings.map(p=>p.v),
    ticks: readings.map(p=>(p.approximate?'≈ ':'')+asTime(p.t)),
    readings,
    timeAxis: {positions:readings.map(p=>(p.at-start)/(until-start)), breaks, labels},
    caption: count+' · '+l('laatste om','last at','zuletzt um','dernière à')+' '+lastClock+legacy,
  }
}

// These are observations of Garmin Connect at the time of the request.
// Keep them on their own series. Never turn retrieval into a sensor timestamp.
export function checkPlot(day:Day,metric:'battery'|'stress'):Plot|undefined {
  const {start,end}=batteryWindow(day.date)
  const points=(day.garminChecks??[]).filter(p=>p.at>=start&&p.at<end&&p[metric]!=null)
  if(!points.length)return
  const breaks=new Set<number>()
  points.forEach((p,i)=>{if(i && p.at-points[i-1].at>batteryGapMs)breaks.add(i)})
  return {
    list:points.map(p=>p[metric]),
    ticks:points.map(p=>clockTime(p.at)),
    timeAxis:{positions:points.map(p=>(p.at-start)/(end-start)),breaks,labels:['00:00',asTime(localMinute((start+end)/2)),'24:00']},
    caption:points.length+' × Garmin Connect · '+l('opgehaald om','retrieved at','abgerufen um','relevé à')+' '+clockTime(points.at(-1)!.at)
  }
}
