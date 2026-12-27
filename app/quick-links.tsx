/** @jsxImportSource ./i18n */
import {
  Activity, BatteryCharging, BedDouble, Bike, BicepsFlexed, BookOpen, ChartNoAxesCombined, CircleUser,
  Database, Dumbbell, Fingerprint, Footprints, HeartHandshake, HeartPulse, House, MessageCircle,
  RefreshCw, ScanHeart, Sparkles, Target, Thermometer, Timer, Zap, type LucideIcon
} from 'lucide-react'
import { useApp, type HealthTab } from './context'
import { ThemeSelector } from './theme'
import { InstallButton } from './install'
import { label } from './core'

const health:Record<HealthTab,[string,LucideIcon,string]> = {
  Coach:['Herstel',HeartPulse,'var(--mint)'], Energie:['Energie',Zap,'var(--mint)'],
  Slaap:['Slaap',BedDouble,'var(--violet)'], Monitor:['Monitor',ScanHeart,'var(--rose)'],
  Temperatuur:['Temperatuur',Thermometer,'var(--orange)'], Training:['Training',Timer,'var(--blue)'],
  Fitness:['Fitness',Dumbbell,'var(--violet)'],Gevoel:['Gevoel',BicepsFlexed,'var(--blue)'],
  Leeftijd:['Fitnessleeftijd',Fingerprint,'var(--mint)'],Gewoontes:['Gewoontes',HeartHandshake,'var(--rose)']
}
export function HealthLinks({items}:{items: HealthTab[]}) {
  const {go}=useApp()
  return <div className="healthLinks">
    {items.map(item=>{
      const [name,Icon,color]=health[item]
      return <button className="box" key={item} onClick={()=>go('Herstel',item)}>
        <Icon size={21} color={color}/>{name}
      </button>
    })}
  </div>
}
export function OverviewMenu() {
  const {open,go,choose,today,date,installation,connected,demo}=useApp()
  const main=[
    ['Vandaag',House,()=>{choose(today);go('Vandaag')}],
    ['Body Battery',BatteryCharging,()=>go('Herstel','Energie')],
    ['Activiteiten',Activity,()=>go('Activiteiten')],
    ['Slaap',BedDouble,()=>go('Herstel','Slaap')],
    ['Herstel',HeartPulse,()=>go('Herstel')],
    ['Monitor',ScanHeart,()=>go('Herstel','Monitor')],
    ['Trends',ChartNoAxesCombined,()=>go('Trends')],
    ['Doelen',Target,()=>go('Doelen')],
    ['Temperatuur',Thermometer,()=>go('Herstel','Temperatuur')],
    ['Training',Timer,()=>go('Herstel','Training')],
    ['Fitnessleeftijd',Fingerprint,()=>go('Herstel','Leeftijd')],
    ['Fitness',Dumbbell,()=>go('Herstel','Fitness')],
    ['Vraag Puls',MessageCircle,()=>{go('Herstel');requestAnimationFrame(()=>document.getElementById('puls-vraag')?.scrollIntoView())}],
    ['Bronnen',BookOpen,()=>open('sources')],
  ] as const
  return <>
    <h2 id="modalHeading">Overzicht</h2>
    <ThemeSelector/>
    <div className="stack">
      <div className="menuItems menuTools">
        <button onClick={()=>open('settings')}><CircleUser/>Mijn profiel</button>
        <button onClick={()=>open('connect')}><RefreshCw/>{demo||!connected?'Koppelen':'Garmin'}</button>
        <button onClick={()=>open('cloud')}><Database/>Opslag</button>
      </div>
      <div className="row wrap"><h3>Schermen</h3><button className="link" onClick={()=>open('calendar')}>{label(date,'full')}</button></div>
      {([['Sport en beweging',[0,2,9,11,6,7]],['Gezondheid en herstel',[1,3,4,5,8,10]],['Inzicht',[12,13]]] as const).map(([title,ids])=><section key={title} className="measurementGroup">
        <h3>{title}</h3><div className="menuItems">
        {ids.map(index=>{const [name,Icon,action]=main[index];return <button key={name} onClick={action}><Icon/>{name}</button>})}
        </div></section>)}
      <RecentSports/>
      {!installation.installed&&<InstallButton/>}
    </div>
  </>
}
export function RecentSports({current}:{current?:string}) {
  const {data,date,open}=useApp()
  const sports=[['Hardlopen','Lopen',Footprints,'var(--orange)'],['Fietsen','Fietsen',Bike,'var(--blue)'],['Kracht','Fitness',Dumbbell,'var(--violet)']] as const
  const recent=sports.map(([sport,name,Icon,color])=>({name,Icon,color,session:data.acts.find(a=>a.sport===sport&&a.date<=date)}))
  if (!recent.some(r=>r.session&&r.session.id!==current))return null
  return <section className="recentSports">
    <h3>Laatste training per sport</h3>
    <div className="healthLinks">
      {recent.map(({name,Icon,color,session})=>session&&<button className="box" key={name} disabled={current===session.id}
        onClick={()=>open('activity',undefined,session.id)}><Icon size={21} color={color}/>{name}<small>{label(session.date)}</small></button>)}
    </div>
  </section>
}
