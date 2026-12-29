import { deferred, combine, shift, type Activity, type Data, type Day } from './core'
export const parts=['summary','heart','energy','oxygen','night','hrv','age','activities','water','weight','ox'] as const
export type Part=typeof parts[number]
export function selectParts(day:Day|undefined,live:boolean,final=false):Part[] {
  const update=live||final
  return parts.filter(key=>{
    switch(key){
      case 'activities':return update||!day
      case 'summary':return update||day?.steps==null||day?.rest==null
      case 'energy':return update||!day?.energy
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

export type Ledger={linked?:boolean;recentAt?:number;steps?:Record<string,number>;through?:string;closed?:string;checked?:Record<string,number>;sleep?:Record<string,number>}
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
