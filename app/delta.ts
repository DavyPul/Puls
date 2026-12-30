import {deferred,combine,iso,shift,type Activity,type Data,type Day} from './core'
import {hasSleepSummary} from './sleep-timeline'
import {incompleteBattery,type BatteryReport} from './body-battery'
export const parts=['summary','heart','energy','oxygen','night','hrv','age','activities','water','weight','ox'] as const
export type Part=typeof parts[number]
export function selectParts(day:Day|undefined,live:boolean,final=false):Part[] {
  const update=live||final
  return parts.filter(key=>{
    switch(key){
      case 'activities':return update||!day
      case 'summary':return update||day?.steps==null||day?.rest==null
      // The selected historical day shares the existing 24-hour retry guard.
      case 'energy':return update||incompleteBattery(day)
      case 'heart':return update||!day?.pulse
      case 'night':return !day?.sleepTimeline || !day.sleep || day.sleepTimeline.partialStart
      case 'hrv':return !day?.hrv||!day.hrvReadings
      case 'age':return !day?.fitnessAge
      case 'oxygen':return update||(!day?.vo2&&!day?.vo2General)
      case 'ox':return update||day?.dayOx==null
      case 'weight':return update||day?.weightKg==null
      case 'water':return update||day?.water==null
    }
  })
}
// Auto-detected activities can be accepted days after recording. Include
// the entire previous seven days as well as today's partial local day.
export const recentActivityStart = (end:string) => shift(end,-7)

// Recheck summaries even for dates already marked complete. Preserve enriched
// activities (tracks, personal edits, etc.) when the same Garmin ID reappears.
// Today's activity may still be changing, so keep its normal update behavior.
export function mergeLive(original:Data, patch:Data, today:string):Data {
  const known = new Set(original.acts.map(a=>a.garminId).filter(Boolean))
  const acts = patch.acts.filter(a=>a.date===today || !a.garminId || !known.has(a.garminId))
  return combine(original,{days:patch.days,acts})
}

export type Ledger={steps?:Record<string,number>;through?:string;closed?:string;checked?:Record<string,number>;sleep?:Record<string,number>;battery?:Record<string,BatteryReport|null>}
export function gap(data:Data,ledger:Ledger,last:string,today:string,selected:string,night:boolean,now:number,energyView=false) {
  const days=new Map(data.days.map(d=>[d.date,d]))
  const day=days.get(selected)
  const due=(stamp=0)=>now-stamp>=86400000
  // Older releases may have marked a sparse day as checked. Request the
  // detailed timeline once when the user opens that historical energy chart.
  if(energyView && selected<today && (day?.batteryReadings?.length || day?.energy) &&
     ledger.battery?.[selected]===undefined && incompleteBattery(day))
    return {date:selected,parts:['energy'] as Part[],kind:'battery' as const}
  // Only fetch missing detail for the visible week, one night per background pass.
  // Don't re-query all seven summaries when a provider only sends daily totals.
  if(night && selected<=today)for(let i=0;i<7;i++){
    const date=shift(selected,-i),record=days.get(date)
    const previous=ledger.sleep?.[date]
    if(record?.sleepTimeline && !record.sleepTimeline.partialStart)continue
    if(i>0 && (!record || !hasSleepSummary(record) || previous))continue
    if(due(previous))return {date,parts:['night'] as Part[],kind:'night' as const}
  }
  const missing=(date:string,record?:Day,final=false)=>selectParts(record,false,final)
    .filter(part=>part!=='night'||due(ledger.sleep?.[date]))
    .filter(part=>part!=='energy'||final||due(ledger.battery?.[date]?.checked))
  // Close the last partial day once, then fill any calendar days skipped between visits.
  const cursor=ledger.through??(last && Number.isFinite(Date.parse(last))?iso(new Date(last)):today)
  if(cursor<today && ledger.closed!==cursor)
    return {date:cursor,parts:missing(cursor,days.get(cursor),true),kind:'close' as const}
  const selectedParts=missing(selected,day)
  if(selected<today && selectedParts.length && due(ledger.checked?.[selected]))
    return {date:selected,parts:selectedParts,kind:'day' as const}
  for(let i=1;i<=84;i++){
    const date=shift(today,-i),d=days.get(date)
    // Loading just the seven step totals must not suppress the other daily checks.
    const stepsOnly = ledger.steps?.[date] != null && d && Object.keys(d).every(k=>k==='date'||k==='steps')
    if(!ledger.checked?.[date] && (!d || stepsOnly || (d.steps==null && d.rest==null && d.sleep==null && d.battery==null)))
      return {date,parts:missing(date,d,true),kind:'day' as const}
  }
}
export function hasTrack(a:Activity){
  if(a[deferred]&&!a.points)return true
  let found=0
  for(const p of a.points??[])if(p.x!=null && p.y!=null && Math.abs(p.x)<=180 && Math.abs(p.y)<=90 && (p.x||p.y) && ++found>1)return true
  return false
}
export function needsDetails(a:Activity,now:number) {
  return !!a.garminId && a.detailState!=='done' && a.detailState!=='no-gps' && !hasTrack(a) &&
    (!a.retryAt || a.retryAt<=now) && !a.fitSets?.length
}
export function nextDetail(acts:Activity[],selected:string|undefined,now:number) {
  const active=selected && acts.find(a=>a.id===selected)
  if(active && needsDetails(active,now))return active
  return acts.find(a=>needsDetails(a,now))
}
