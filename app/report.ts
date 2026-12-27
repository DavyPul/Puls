import {ui} from './i18n/strings'
import { actsFor,avg,daysFor,dur,metricLabels,number,shift,show,sum,values,type Data,type Key } from './core'
import { fitnessAge } from './guidance'
import { strengthSession } from './health'

// A4, standard PDF fonts. No remote conversion, identifiers, notes, activity titles or routes.
// All stream text is ASCII. Non-ASCII WinAnsi glyphs are emitted as octal escapes.
const literal=(v:string)=>v.replaceAll('₂','2').replaceAll('−','–').replaceAll('–','-').replaceAll('’',"'")
  .replace(/[^\x20-\x7e]|[()\\]/g,c=>c.charCodeAt(0)>255?'?':'\\'+c.charCodeAt(0).toString(8).padStart(3,'0'))
const decimal=(v:number)=>Math.round(v*100)/100
const ink='.055 .14 .19',teal='.01 .39 .33',soft='.28 .36 .42',tint='.93 .97 .965',white='1 1 1'
const pretty=(date:string)=>date.split('-').reverse().join('/')
export function healthPdf(data:Data,date:string,n:30|180,demo=false){
  const days=daysFor(data,date,n),prior=daysFor(data,shift(date,-n),n)
  const acts=actsFor(data,days[0].date,date)
  const title=pretty(days[0].date)+'  -  '+pretty(date)
  let stream=''
  function text(s:string,x:number,top:number,size=11,bold=false,color=ink){
    stream+='BT /'+(bold?'F2':'F1')+' '+size+' Tf '+color+' rg '+x+' '+(842-top)+' Td ('+literal(ui(s))+') Tj ET\n'
  }
  function rect(x:number,top:number,w:number,h:number,fill:string){
    stream+=fill+' rg '+x+' '+(842-top-h)+' '+w+' '+h+' re f\n'
  }
  function heading(page:number,titleLine:string){
    stream=''
    rect(0,0,595,113,ink)
    text('P U L S     /     '+(demo?'FICTIEF VOORBEELD':'PERSOONLIJK RAPPORT'),40,35,10,true,'.4 .93 .77')
    text(titleLine,40,70,24,true,white)
    text(title+'     ·     '+n+' dagen',40,94,11,false,white)
    rect(40,789,515,1,tint)
    text('Puls   ·   Privé     /     Sport en welzijn, geen medische beoordeling',40,812,10,false,soft)
    text(page+' / 2',530,812,10,true,teal)
  }
  heading(1,'Gezondheid en sport')
  text('Dagwaarden',40,150,17,true)
  text('Gemiddelden over beschikbare metingen. Eerder = de '+n+' voorgaande dagen.',40,171,10,false,soft)
  const keys:Key[]=['sleep','score','hrv','rest','breath','ox','temp','stress','steps','vo2General','vo2','active']
  for(const [i,t] of ['Meting','Eenheid','Nu','Eerder','Dagen nu'].entries())text(t,[46,208,296,386,480][i],202,10,true,teal)
  keys.forEach((k,i)=>{
    const y=212+24*i,vs=values(days.map(d=>d[k]))
    const row=[metricLabels[k][0],k==='sleep'?'uur/min':k==='steps'?'stappen':metricLabels[k][1],show(k,avg(vs)),show(k,avg(prior.map(d=>d[k]))),vs.length+' / '+n]
    if(i%2===0)rect(40,y,515,24,tint)
    row.forEach((v,j)=>text(v,[46,208,296,386,480][j],y+16,10.5,j===2,j===1?soft:ink))
  })
  text('Registraties in deze periode',40,535,16,true)
  const km=values(acts.map(a=>a.km))
  const latest=days.findLast(d=>fitnessAge(d)!=null)
  const stats=[
    ['Sporttijd',acts.length?dur(sum(acts.map(a=>a.sec))):'–'],
    ['Sessies',number(acts.length)],
    ['Krachtdagen',number(new Set(acts.filter(strengthSession).map(a=>a.date)).size)],
    ['Afstand',km.length?number(sum(km),1)+' km':'–'],
    ['Bij opstaan',number(avg(days.map(d=>d.wakeBattery)))+' / 100'],
    ['Fitnessleeftijd',latest?number(fitnessAge(latest),1)+' jaar':'–']
  ]
  stats.forEach(([key,value],i)=>{
    const x=40+i%3*175,y=551+Math.floor(i/3)*60
    rect(x,y,165,52,tint);text(key,x+10,y+17,10,false,soft);text(value,x+10,y+38,15,true,teal)
  })
  text('De gegevens lezen',40,698,13,true)
  text('Bij opstaan is de gemiddelde Body Battery. Huidtemperatuur is de afwijking van de',40,718,10.5,false,soft)
  text('Garmin-referentie. Fitnessleeftijd is de laatste schatting in de periode, geen biologische leeftijd.',40,734,10.5,false,soft)
  text('Ontbrekende metingen zijn weggelaten. Verschillen in dekking beperken de vergelijking.',40,750,10.5,false,soft)
  text('Afstand is beschikbaar bij '+km.length+' van de '+acts.length+' sessies. Een streepje betekent geen waarde.',40,766,10.5,false,soft)
  const first=stream
  heading(2,'Verloop van je metingen')
  text('Elke stip is een dagwaarde. Onderbrekingen zijn dagen zonder meting. Elke grafiek heeft een eigen schaal.',40,139,10,false,soft)
  const charts:Key[]=['sleep','hrv','rest','stress','temp']
  charts.forEach((k,index)=>{
    const y=166+index*122
    const list=days.map(d=>d[k]),numbers=values(list)
    text(metricLabels[k][0]+(k==='sleep'?'':'   '+metricLabels[k][1]),40,y,13,true)
    text(numbers.length+' meetdagen',453,y,10,false,soft)
    if(!numbers.length){text('Geen metingen in deze periode.',40,y+45,11,false,soft);return}
    const hi=Math.max(...numbers),lo=Math.min(...numbers)
    const format=(v:number)=>show(k,v)
    const x=(i:number)=>96+458*i/(n-1)
    const point=(v:number)=>y+18+(hi===lo?.5:(hi-v)/(hi-lo))*58
    const coord=(i:number,v:number)=>decimal(x(i))+' '+decimal(842-point(v))
    for(const h of [18,47,76])rect(96,y+h,458,1,'.86 .9 .91')
    if(hi===lo)text(format(hi),40,y+51,9,false,soft)
    else {text(format(hi),40,y+21,9,false,soft);text(format(lo),40,y+79,9,false,soft)}
    list.forEach((v,i)=>{
      if(v==null||!Number.isFinite(v))return
      if(i>0&&list[i-1]!=null)stream+=teal+' RG 1.3 w '+coord(i-1,list[i-1]!)+' m '+coord(i,v)+' l S\n'
      rect(decimal(x(i)-1.2),decimal(point(v)-1.2),2.4,2.4,teal)
    })
    text(pretty(days[0].date),96,y+95,9,false,soft)
    text(pretty(date),507,y+95,9,false,soft)
  })
  const objects=[
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 2 /Kids [3 0 R 4 0 R] >>',
    ...[7,8].map(i=>'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents '+i+' 0 R >>'),
    ...['Helvetica','Helvetica-Bold'].map(font=>'<< /Type /Font /Subtype /Type1 /BaseFont /'+font+' /Encoding /WinAnsiEncoding >>'),
    ...[first,stream].map(s=>'<< /Length '+s.length+' >>\nstream\n'+s+'endstream')
  ]
  let file='%PDF-1.4\n'
  const offsets:number[]=[]
  objects.forEach((body,i)=>{offsets.push(file.length);file+=(i+1)+' 0 obj\n'+body+'\nendobj\n'})
  const start=file.length
  file+='xref\n0 9\n0000000000 65535 f \n'+offsets.map(i=>String(i).padStart(10,'0')+' 00000 n \n').join('')+
    'trailer\n<< /Size 9 /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n'
  return file
}

export function downloadReport(data:Data,date:string,n:30|180,demo:boolean){
  const url=URL.createObjectURL(new Blob([healthPdf(data,date,n,demo)],{type:'application/pdf'}))
  const a=document.createElement('a')
  a.href=url
  a.download='Puls-'+(demo?'voorbeeld-':'')+n+'-dagen-'+date+'.pdf'
  document.body.appendChild(a);a.click();a.remove()
  window.setTimeout(()=>URL.revokeObjectURL(url),60000)
}
