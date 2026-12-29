/** @jsxImportSource ./i18n */
import {useEffect,useEffectEvent,useRef,useState} from 'react'
import {RefreshCw} from 'lucide-react'

// Keep browser pull-to-reload available outside Puls and in non-touch browsers.
export function PullRefresh({blocked,run}:{blocked:boolean;run:()=>void}){
  return blocked?null:<TouchRefresh run={run}/>
}
function TouchRefresh({run}:{run:()=>void}){
  const [offset,set]=useState(0)
  const refresh=useEffectEvent(run)
  const bar=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    let start:Touch|undefined, amount=0
    const reset=()=>{amount=0;start=undefined;set(0)}
    const begin=(e:TouchEvent)=>{
      if(window.scrollY>0 || e.touches.length!==1 ||
        (e.target as Element).closest('input,textarea,select,dialog,.plot,.mapGrid,.routeBox,iframe'))return
      start=e.touches[0]
    }
    const move=(e:TouchEvent)=>{
      if(!start)return
      const t=e.touches[0],dy=t.clientY-start.clientY
      if(e.touches.length!==1||dy<0||window.scrollY>0||Math.abs(t.clientX-start.clientX)>dy)return reset()
      if(e.cancelable)e.preventDefault()
      amount=Math.min(100,dy*.68)
      set(amount)
    }
    const end=()=>{if(amount>=66)refresh();reset()}
    document.addEventListener('touchstart',begin,{passive:true})
    document.addEventListener('touchmove',move,{passive:false})
    document.addEventListener('touchend',end)
    document.addEventListener('touchcancel',reset)
    return ()=>{
      document.removeEventListener('touchstart',begin)
      document.removeEventListener('touchmove',move)
      document.removeEventListener('touchend',end)
      document.removeEventListener('touchcancel',reset)
    }
  },[])
  return offset>2?<div ref={bar} className="pullPill" style={{top:offset}}><RefreshCw size={17} style={{transform:'rotate('+offset*3+'deg)'}}/>{offset>=66?'Laat los om te syncen':'Trek omlaag'}</div>:null
}
