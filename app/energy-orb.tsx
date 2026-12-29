/** @jsxImportSource ./i18n */
import { fromSummary, batteryPoint } from './body-battery'
import { overviewLabel } from './battery-source'
import {useScene,seasonFor} from './season'
import { useId } from 'react'
import { useApp } from './context'
import { readTime } from './health'
import {clockTime} from './device'
import { level } from './insights'
import { number, type Activity, type Day } from './core'
import { batteryView } from './overview'

// The race lights follow the curves of the lanes in the stadium artwork.
export function Stadium(){
  const {today}=useApp()
  const scene=seasonFor(today,useScene())
  return <div className="stadium" data-scene={scene} aria-hidden="true">
    {scene>=0&&<div className="seasonArt" key={scene} style={{'--day':'url(/day-'+scene+'.webp)','--evening':'url(/evening-'+scene+'.webp)'} as React.CSSProperties}/>}
    <svg viewBox="0 0 1254 1254" preserveAspectRatio="none" fill="none">
      <g className="laneLight">
        <path pathLength="100" d="M-25 907Q1322 782 729 766" />
        <path pathLength="100" d="M-25 836Q1144 770 676 764" />
      </g>
      <g className="laneLight rightLight">
        <path pathLength="100" d="M287 1286C819 1023 1453 770 804 764"/>
        <path pathLength="100" d="M1284 832Q1110 774 867 763"/>
      </g>
    </svg>
  </div>
}

// A fine engraved pattern inside the glass. Its motion is independent of the
// measured arc, which only moves when the actual Body Battery value changes.
function ribbon(phase:number){
  return Array.from({length:181},(_,j)=>{
    const a=2*Math.PI*j/180
    const radius=111+5*Math.sin(3*a+phase)+2.5*Math.cos(5*a+phase*.6)
    return (j?'L':'M')+(radius*Math.cos(a)).toFixed(2)+' '+(radius*Math.sin(a)).toFixed(2)
  }).join('')+'Z'
}
const engraving=Array.from({length:8},(_,i)=>ribbon(i*.33))

export function Battery(){
  const {day,go}=useApp()
  const {title,caption,max,value}=batteryView(day)
  const percent=value==null?0:Math.min(100,Math.max(0,value*100/max))
  const id='energy'+useId().replace(/[^a-z0-9]/gi,'')
  const url=(key:string)=>'url(#'+id+key+')'
  const tone=value==null?'empty':percent<=25?'low':percent<=50?'middle':'ready'
  const measured=day.batteryAt&&max===100?'Meting '+clockTime(day.batteryAt):fromSummary(day)?overviewLabel():undefined
  return <button className="dial" type="button" data-tone={tone}
    aria-label={[title+(value==null?'':' '+number(value)+' van '+max),caption,measured,'Energieverloop openen'].filter(Boolean).join('. ')}
    onClick={()=>go('Herstel','Energie')}>
    <svg className="dialGlass" viewBox="-170 -170 340 340" aria-hidden="true" fill="none">
      <defs>
        <linearGradient id={id+'steel'} x1="20%" x2="70%" y1="0%" y2="100%">
          <stop stopColor="#ade1f5"/><stop offset=".18" stopColor="#1c415b"/>
          <stop offset=".53" stopColor="#0d273c"/><stop offset=".83" stopColor="#6b8fa6"/>
          <stop offset="1" stopColor="#112739"/>
        </linearGradient>
        <radialGradient id={id+'face'}>
          <stop stopColor="#06121e"/><stop offset=".56" stopColor="#081b2a"/>
          <stop offset=".86" stopColor="#0c2537"/><stop offset=".98" stopColor="#06121e"/>
          <stop offset="1" stopColor="#102737"/>
        </radialGradient>
        <linearGradient id={id+'power'} x1="65%" y1="0%" x2="30%" y2="100%">
          <stop stopColor="var(--start)"/><stop offset=".49" stopColor="var(--mid)"/>
          <stop offset="1" stopColor="var(--end)"/>
        </linearGradient>
        <linearGradient id={id+'trace'} x1="0%" y1="25%" x2="98%" y2="75%">
          <stop stopColor="var(--end)"/><stop offset=".27" stopColor="var(--mid)" stopOpacity=".12"/>
          <stop offset=".65" stopColor="var(--start)" stopOpacity=".22"/><stop offset="1" stopColor="var(--mid)"/>
        </linearGradient>
        <mask id={id+'segments'} maskUnits="userSpaceOnUse" x="-161" y="-161" width="322" height="322">
          <circle r="140" stroke="white" pathLength="100" strokeDasharray=".81 .19" strokeDashoffset="-.095" strokeWidth="18"/>
        </mask>
      </defs>
      <circle r="157" fill="#061425" fillOpacity=".89" stroke={url('steel')} strokeWidth="1.5"/>
      <circle r="153.8" stroke="#90d5ff" opacity=".23"/>
      <circle r="140" stroke="#264257" strokeWidth="15" pathLength="100" strokeDasharray=".81 .19" strokeDashoffset="-.095"/>
      <circle r="126" fill={url('face')} stroke={url('steel')} strokeWidth="1.2"/>
      <g className="energyEtching" stroke={url('trace')} strokeWidth=".7">
        {engraving.map((line,i)=><path key={i} d={line} opacity={.28+i*.063}/>)}
      </g>
      <circle r="98" stroke="#bce9ff" opacity=".12" pathLength="100" strokeDasharray=".25 .75" strokeWidth="2"/>
      {percent>0&&<>
        <g transform="rotate(-90)">
          <circle r="140" className="litArc aura" stroke={url('power')} pathLength="100"
            strokeWidth="12" strokeDasharray="100 100" strokeDashoffset={100-percent}/>
          <g mask={url('segments')}>
            <circle r="140" className="litArc" stroke={url('power')} pathLength="100"
              strokeWidth="15" strokeDasharray="100 100" strokeDashoffset={100-percent}/>
          </g>
          <circle r="129" stroke={url('power')} className="litArc" strokeWidth="1.8"
            pathLength="100" strokeDasharray="100 100" strokeDashoffset={100-percent}/>
        </g>
        <g className="dialNeedle" style={{transform:'rotate('+(3.6*percent)+'deg)'}}>
          <g transform="translate(0 -140)">
            <circle className="powerBeat" r="15" fill="var(--end)" opacity=".3"/>
            <circle r="9" stroke="#071726" strokeWidth="2" fill="var(--end)"/>
            <circle r="5.8" fill="white"/>
          </g>
        </g>
      </>}
    </svg>
    <span className="dialText">
      <span className="orbLabel">
        <svg viewBox="0 0 18 24" fill="currentColor" aria-hidden="true"><path d="M10 1h7L10 10h7L3 24l4-11H1z"/></svg>
        {title}
      </span>
      <strong>{number(value)}{max===10&&<small> / 10</small>}</strong>
      <span className="orbCaption">{measured||caption}</span>
    </span>
  </button>
}

export function energyPoints(day:Day,acts:Activity[],timed?:{t:number;v:number}[]){
  const series=day.energy??[]
  const readings=timed ?? series.flatMap((v,i)=>v==null?[]:[{t:i*10,v}])
  const point=batteryPoint(day)
  const last=readings.at(-1)
  if(!timed && point && last)last.v=point.value
  const latest=level(day)
  const moments:{name:string;value:number;when?:number}[]=[]
  if(day.wakeBattery!=null) moments.push({name:'Opstaan',value:day.wakeBattery,when:day.sleepEnd})
  const session=acts.filter(a=>a.date===day.date&&a.sec>0).sort((a,b)=>b.clock.localeCompare(a.clock))[0]
  if(session){
    const from=readTime(session.clock.slice(0,5))
    const end=from==null?undefined:from+session.sec/60
    const after=end==null?null:readings.find(r=>r.t>=end && r.t<=end+20)
    if(after && after!==readings.at(-1))moments.push({name:session.sport==='Fietsen'?'Na rit':'Na sport',when:after.t,value:after.v})
  }
  if(moments.length<2 && readings.length>1){
    const noon=readings.find(r=>r.t>=720&&r.t<=740)
    if(noon && noon!==readings.at(-1) && (day.sleepEnd??0)<noon.t)moments.push({name:'Middag',when:noon.t,value:noon.v})
  }
  if(latest!=null)moments.push({name:'Laatste',value:latest,when:!fromSummary(day)&&(day.battery==null||last?.v===latest)?last?.t:undefined})
  return {moments,readings}
}
