import {matchTrail} from './matching.js'
export function remembered(c,acts,id,i){
  const own=acts.find(a=>a.id===id)?.labClimbs?.[i]
  if(own&&matchTrail(c,own.path))return {source:'own',name:own.name}
  const candidates=new Set()
  for(const a of acts){
    if(!a.labClimbs)continue
    for(const entry of Object.values(a.labClimbs)){
      if(entry&&Math.abs(entry.path[0].y-c.profile[0].y)<.012&&Math.abs(entry.path[0].x-c.profile[0].x)<.02&&matchTrail(c,entry.path))candidates.add(entry.name)
    }
  }
  if(candidates.size===1)return {source:'saved',name:[...candidates][0]}
}
export function localRecord(c,name){
  const step=Math.ceil(c.profile.length/100)
  const path=c.profile.filter((p,i)=>i%step===0||i===c.profile.length-1).map(p=>({x:p.x,y:p.y}))
  return {name,path}
}
export function resultLabel(match,n,demo){
  if(match?.source==='near')return 'Bij '+match.name
  if(match?.source==='place')return 'Helling bij '+match.name
  return match?.name||(demo?'Demohelling ':'Beklimming ')+(n+1)
}
