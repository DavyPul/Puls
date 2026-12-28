/** @jsxImportSource ./i18n */
import {BatterySource} from './battery-source'
import {locale} from './locale'
import {RefreshCw} from 'lucide-react'
import {useApp} from './context'

export function SyncStatus(){
  const {day,today,demo,last,connected,open,busy,request,syncIssue,pending}=useApp()
  const label=busy?'Synchroniseren…':demo||!connected?'Garmin koppelen':'Garmin Connect'
  const stamp=demo?'Demo':pending?'Route ophalen…':last?'Sync '+new Date(last).toLocaleString(locale,
    {day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'Nog geen sync'
  return <section className="syncWrap">
    <button className="syncStrip" disabled={!!busy} onClick={()=>demo||!connected?open('connect'):void request()}>
      <b>{label}</b>
      <small>{stamp}</small>
      <RefreshCw size={17} className={busy?'rotate':''}/>
    </button>
    {!demo&&day&&day.date===today&&!syncIssue&&<BatterySource day={day} compact last={last}/>}
    {!demo&&syncIssue&&<button className="syncIssue" onClick={()=>open('connect')}>{syncIssue}</button>}
  </section>
}
