import {defined,type Activity} from './core'
import {gps} from './route-data'
export const options=[
  [1,'Afstand en duur'],[2,'Dag en starttijd'],[4,'Volledig gps-spoor'],[8,'Hartslag'],[16,'Vermogen en hoogte']
] as const
// Explicit projection, including the individual samples. Never include a title,
// serial number, note, account data, raw records or unique activity identifiers.
export function exposed(a:Activity,fields:number){
  const summary=!!(fields&1),date=!!(fields&2),track=!!(fields&4),hr=!!(fields&8),power=!!(fields&16)
  return defined({
    sport:a.sport,km:summary?a.km:undefined,sec:summary?a.sec:undefined,
    date:date?a.date:undefined,clock:date?a.clock:undefined,
    hr:hr?a.hr:undefined,maxHr:hr?a.maxHr:undefined,
    power:power?a.power:undefined,climb:power?a.climb:undefined,
    points:track?a.points?.filter(gps).map((p,i)=>defined({x:p.x,y:p.y,
      sec:summary?p.sec:undefined,gap:p.gap,hr:hr?p.hr:undefined})):undefined
  })
}
export type Shared=ReturnType<typeof exposed>
