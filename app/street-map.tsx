/** @jsxImportSource ./i18n */
'use client'
import {useEffect,useEffectEvent,useRef,useState,type ReactNode} from 'react'
import {Scan,Plus,Minus,RefreshCw} from 'lucide-react'
import type {Marker,Map as LeafletMap} from 'leaflet'
import {nearestFix,routeColors,streetGeometry,type RouteModel,type LatLon} from './route-data'

type Props={
  model:RouteModel
  index:number
  fraction:number
  gap:boolean
  select:(index:number)=>void
  children:ReactNode
}
type View={
  map:LeafletMap
  cursor:Marker
  locations:LatLon[]
  fit:()=>void
}
type Status='loading'|'ready'|'incomplete'|'noTiles'|'failed'
const tileSource='https://tile.openstreetmap.org/{z}/{x}/{y}.png'

function interpolate(locations:LatLon[],i:number,fraction:number):LatLon {
  const a=locations[i]??locations[0],b=locations[i+1]
  if(!b||!fraction)return a
  return [a[0]+(b[0]-a[0])*fraction,a[1]+(b[1]-a[1])*fraction]
}

export function StreetMap({model,index,fraction,gap,select,children}:Props){
  const container=useRef<HTMLDivElement>(null)
  const view=useRef<View|null>(null)
  const [status,setStatus]=useState<Status>('loading')
  const [attempt,retry]=useState(0)
  const choose=useEffectEvent(select)
  const current=useEffectEvent(()=>({index,fraction,gap}))
  useEffect(()=>{
    const node=container.current
    if(!node)return
    let cancelled=false
    let observer:ResizeObserver|undefined,map:LeafletMap|undefined
    const warn=window.setTimeout(()=>{if(!cancelled)setStatus(s=>s==='loading'?'noTiles':s)},12000)
    setStatus('loading')
    async function draw(element:HTMLDivElement) {
      // Bundle the library with Puls. Only the visible basemap tiles use the network.
      const mod=await import('leaflet')
      if(cancelled)return
      const L=mod.default??mod
      const {locations,paths}=streetGeometry(model)
      const m=L.map(element,{
        zoomControl:false,attributionControl:false,preferCanvas:true,
        minZoom:1,maxZoom:19,scrollWheelZoom:false,boxZoom:false,
        zoomAnimation:!window.matchMedia('(prefers-reduced-motion: reduce)').matches
      })
      map=m
      const bounds=L.latLngBounds(locations)
      const fit=()=>m.fitBounds(bounds,{paddingTopLeft:[32,30],paddingBottomRight:[50,36],maxZoom:17,animate:false})
      fit()
      const layer=L.tileLayer(tileSource,{
        maxZoom:19,referrerPolicy:'strict-origin-when-cross-origin',
        updateWhenIdle:true,updateWhenZooming:false,keepBuffer:1
      })
      let failed=false
      layer.on('loading',()=>{failed=false})
      layer.on('tileerror',event=>{
        failed=true
        event.tile.style.visibility='hidden'
      })
      layer.on('load',()=>{
        if(cancelled)return
        window.clearTimeout(warn)
        const any=element.querySelector('.leaflet-tile-loaded')
        setStatus(!failed?'ready':any?'incomplete':'noTiles')
      })
      layer.addTo(m)
      // Dark casing keeps yellow, green and grey sections legible on streets and trails.
      const stroke={interactive:false,opacity:1,lineCap:'round' as const,lineJoin:'round' as const,smoothFactor:0.35}
      L.polyline(paths.flat(),{...stroke,weight:7,color:'#183044',opacity:.8}).addTo(m)
      paths.forEach((lines,zone)=>{
        if(lines.length)L.polyline(lines,{...stroke,color:routeColors[zone],weight:4.5}).addTo(m)
      })
      const marker=(at:LatLon,fillColor:string,radius:number)=>
        L.circleMarker(at,{radius,weight:2.5,color:'#fff',fillColor,fillOpacity:1,interactive:false}).addTo(m)
      marker(locations[0],'#008858',9)
      marker(locations.at(-1)!,'#d72c49',8)
      // A separate DOM marker moves without repainting all the route lines on every frame.
      const here=current()
      const cursor=L.marker(interpolate(locations,here.index,here.fraction),{
        icon:L.divIcon({className:'routeCursor',html:'<i></i>',iconSize:[26,26],iconAnchor:[13,13]}),
        interactive:false,keyboard:false,opacity:here.gap?0:1
      }).addTo(m)
      view.current={map:m,cursor,locations,fit}
      m.on('click',e=>{
        const i=nearestFix(locations,e.latlng.lat,e.latlng.lng)
        if(i>=0)choose(i)
      })
      if(typeof ResizeObserver!=='undefined'){
        observer=new ResizeObserver(()=>{
          if(!cancelled && element.clientWidth && element.clientHeight){
            const size=m.getSize()
            if(element.clientWidth===size.x&&element.clientHeight===size.y)return
            m.invalidateSize({pan:false,animate:false})
            fit()
          }
        })
        observer.observe(element)
      }
    }
    void draw(node).catch(()=>{
      if(cancelled)return
      window.clearTimeout(warn)
      observer?.disconnect()
      map?.remove()
      map=undefined
      view.current=null
      setStatus('failed')
    })
    return ()=>{
      cancelled=true
      window.clearTimeout(warn)
      observer?.disconnect()
      view.current=null
      map?.remove()
    }
  },[model,attempt])

  useEffect(()=>{
    const v=view.current
    if(!v || !v.locations[index])return
    const point=interpolate(v.locations,index,fraction)
    if(v.cursor.options.opacity!==(gap?0:1))v.cursor.setOpacity(gap?0:1)
    if(gap)return
    const icon=v.cursor.getElement()?.firstElementChild as HTMLElement|undefined
    const a=v.locations[index],b=v.locations[index+1]
    if(icon&&b&&(b[0]!==a[0]||b[1]!==a[1]))icon.style.transform='rotate('+Math.atan2((b[1]-a[1])*Math.cos(a[0]*Math.PI/180),b[0]-a[0])+'rad)'
    v.cursor.setLatLng(point)
    if(!v.map.getBounds().pad(-.04).contains(point))v.map.panTo(point,{animate:false})
  },[index,fraction,gap])

  const fallback=status==='failed'
  const warning=fallback||status==='noTiles'||status==='incomplete'
  return <>
    <div className="routeBox">
      <div className="streetMap" ref={container} hidden={fallback} role="region" aria-label="Route op OpenStreetMap"/>
      {fallback?children:<>
        <div className="mapTools" role="group" aria-label="Kaartbediening">
          <button type="button" aria-label="Inzoomen" title="Inzoomen" onClick={()=>view.current?.map.zoomIn()}><Plus size={19}/></button>
          <button type="button" aria-label="Uitzoomen" title="Uitzoomen" onClick={()=>view.current?.map.zoomOut()}><Minus size={19}/></button>
          <button type="button" aria-label="Hele route tonen" title="Hele route tonen" onClick={()=>view.current?.fit()}><Scan size={18}/></button>
        </div>
        <a className="mapCredit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>
      </>}
    </div>
    {warning&&<div className="mapNotice" role="status">
      <span>{status==='incomplete'?'Een deel van de kaart ontbreekt.':'Kaart niet geladen. Je gps-spoor blijft zichtbaar.'}</span>
      <button type="button" className="link" onClick={()=>retry(n=>n+1)}><RefreshCw size={15}/>Opnieuw laden</button>
    </div>}
  </>
}
