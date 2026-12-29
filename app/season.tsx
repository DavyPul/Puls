import {useSyncExternalStore} from 'react'
export const seasons=['Lente','Zomer','Herfst','Winter'] as const
const choices=['Automatisch','Origineel',...seasons] as const
const key='puls.background'
let current:string|undefined
function choice(){
  if(current)return current
  try{
    const v=localStorage.getItem(key)
    if(v&&choices.some(x=>x===v))return v
  }catch{}
  return 'Automatisch'
}
const subscribers=new Set<()=>void>()
function watch(refresh:()=>void){
  subscribers.add(refresh)
  const sync=(e:StorageEvent)=>{if(e.key===key){current=undefined;refresh()}}
  window.addEventListener('storage',sync)
  return ()=>{subscribers.delete(refresh);window.removeEventListener('storage',sync)}
}
export function useScene(){return useSyncExternalStore(watch,choice,()=>'Automatisch')}
export function seasonFor(day:string,selection='Automatisch'){
  const month=Number(day.slice(5,7))
  const automatic=month>=1&&month<=12?Math.floor(((month+9)%12)/3):-1
  const selected=seasons.findIndex(s=>s===selection)
  return selection==='Origineel'?-1:selected>=0?selected:automatic
}
export function SeasonChoice(){
  const value=useScene()
  return <label className="control labScene">Achtergrond van Vandaag
    <select value={value} onChange={e=>{
      current=e.target.value
      try{localStorage.setItem(key,current)}catch{}
      subscribers.forEach(fn=>fn())
    }}>{choices.map(name=><option key={name}>{name}</option>)}</select>
    <small>Automatisch volgt de seizoenen. Licht toont daglicht, donker toont de avond. Kies Origineel voor de vertrouwde piste.</small>
  </label>
}
