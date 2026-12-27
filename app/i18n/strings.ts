import {createElement} from 'react'
import {Explanation,supported} from './on-device'
import {lang,alreadyLocalized,type Language} from '../locale'
import {catalog} from './catalog'
const rows=catalog.trim().split('\n').map(line=>line.split('|'))
const column:Record<Language,number>={nl:0,en:1,de:2,fr:3}
const normal=(s:string)=>s.replaceAll('\u00ad','').replace(/\s+/g,' ').trim().toLowerCase()
export function translator(target:Language){
  const strings=new Map(rows.map(row=>[normal(row[0]),row[column[target]]]))
  const escape=(s:string)=>s.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g,'\\$&')
  const sources=[...strings.keys()].filter(k=>k.length>1&&!/^[\d %]+$/.test(k)).sort((a,b)=>b.length-a.length)
  const rx=new RegExp('(?<![\\p{L}\\p{N}])(?:'+sources.map(escape).join('|')+')(?![\\p{L}\\p{N}])','giu')
  const leftovers=(s:string)=>s.replace(rx,' ').replace(/\b(Puls|Garmin|Connect|demo|HRV|CIRQA|FIT|Body Battery|OpenStreetMap|VO₂max|km|cm|kg|rpm|bpm|min|mm|ms|SpO₂|GPS|pt|FTP|PDF|kcal|Stress|Fitness|Coach|REM|Set|Sport|BMI|HIIT|watt|Pulse Ox|Mon|Tue|Wed|Thu|Fri|Sat|Sun|AM|PM|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\b/gi,' ')
  function needsTranslation(input:string){
    return !strings.has(normal(input))&&/[a-zÀ-ž]{3}/i.test(leftovers(input))
  }
  function text(input:string){
    if(target==='nl'||!input||!/[A-Za-z]/.test(input))return input
    const exact=strings.get(normal(input))
    if(exact)return input.replace(input.trim(),exact)
    // Match whole phrases only. Never change app identifiers or form values.
    if(input.length>34&&needsTranslation(input)&&!input.includes(' · '))return input
    return input.replace(rx,s=>strings.get(normal(s))??s).replace(/(\d\s*)u(?=\s|\d|\+|$)/g,'$1h')
  }
  return Object.assign(text,{needsTranslation})
}
export const ui=translator(lang)
function children(val:unknown,model:boolean):unknown{
  if(Array.isArray(val))return val.map(v=>children(v,model))
  if(typeof val!=='string'||alreadyLocalized(val))return val
  if(model&&supported()&&val.length>4&&ui.needsTranslation(val))return createElement(Explanation,{source:val,key:val})
  return ui(val)
}
export function localProps(type:unknown,props:unknown){
  if(lang==='nl'||!props||typeof props!=='object'||(typeof type!=='string'&&typeof type!=='symbol'))return props
  const p={...props} as Record<string,unknown>
  if(p.translate==='no'||type==='textarea'||type==='code')return props
  if(type==='option'&&p.value==null&&typeof p.children==='string')p.value=p.children
  if('children' in p)p.children=children(p.children,type!=='option'&&type!=='text'&&type!=='title')
  for(const key of ['aria-label','aria-valuetext','alt','title','placeholder']){
    if(typeof p[key]==='string')p[key]=ui(p[key])
  }
  return p
}
