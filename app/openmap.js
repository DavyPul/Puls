// OpenMapTiles vector tiles. Read named roads, summits, passes and settlements only.
// Mapbox Vector Tile 2.1 protobuf, with bounded reads for remote data.
const side=2**14,rad=Math.PI/180
const decode=new TextDecoder('utf-8',{fatal:true})
function requireValid(value){if(!value)throw Error('Kaartgegevens zijn onleesbaar.')}
function reader(bytes){
  let pos=0
  function uint(){
    let n=0,factor=1
    for(let i=0;i<10&&pos<bytes.length;i++){
      const b=bytes[pos++]
      n+=(b&127)*factor
      if(b<128)return n
      factor*=128
    }
    throw Error('Onvolledig kaartveld.')
  }
  function visit(fn){
    while(pos<bytes.length){
      const tag=uint(),wire=tag%8,key=Math.floor(tag/8)
      requireValid(key>0)
      if(wire===0)fn(key,uint(),wire)
      else{
        requireValid(wire===1||wire===5||wire===2)
        const n=wire===1?8:wire===5?4:uint()
        requireValid(n<=bytes.length-pos)
        if(wire===2)fn(key,bytes.subarray(pos,pos+n),wire)
        pos+=n
      }
    }
  }
  return {uint,visit,more:()=>pos<bytes.length}
}
export function tileXY(p){
  const y=Math.min(85.0511287,Math.max(-85.0511287,p.y))
  return {x:(p.x+180)/360*side,y:(1-Math.asinh(Math.tan(y*rad))/Math.PI)/2*side}
}
export function toPoint(x,y){
  return {x:x/side*360-180,y:Math.atan(Math.sinh(Math.PI*(1-2*y/side)))/rad}
}
export function tileKeys(profile){
  const keys=new Set()
  for(const p of profile){
    if(!Number.isFinite(p.x)||Math.abs(p.x)>=180||!Number.isFinite(p.y)||Math.abs(p.y)>85)continue
    const t=tileXY(p)
    keys.add(Math.floor(t.x)+'/'+Math.floor(t.y))
  }
  return [...keys].sort()
}
function paths(buffer,x,y,extent,type){
  const stream=reader(buffer),lines=[]
  let dx=0,dy=0,line
  const zz=v=>v%2?-(v+1)/2:v/2
  while(stream.more()){
    const n=stream.uint(),cmd=n%8,count=Math.floor(n/8)
    requireValid((cmd===1||cmd===2)&&count>0&&count<=100000)
    for(let j=0;j<count;j++){
      dx+=zz(stream.uint());dy+=zz(stream.uint())
      requireValid(Math.abs(dx)<extent*8&&Math.abs(dy)<extent*8)
      if(cmd===1||!line){line=[];lines.push(line)}
      line.push(toPoint(x+dx/extent,y+dy/extent))
    }
  }
  return lines.filter(p=>p.length>=(type===1?1:2))
}
function layer(bytes,x,y,out){
  let name,extent=4096
  const keys=[],values=[],features=[]
  reader(bytes).visit((k,v,w)=>{
    if(k===1&&w===2)name=decode.decode(v)
    else if(k===5&&w===0)extent=v
  })
  if(!['transportation_name','mountain_peak','place'].includes(name))return
  requireValid(extent>=16&&extent<1000000)
  reader(bytes).visit((k,v,w)=>{
    if(w!==2)return
    if(k===2)features.push(v)
    if(k===3)keys.push(decode.decode(v))
    if(k===4){
      let value
      reader(v).visit((a,b,t)=>{if(a===1&&t===2)value=decode.decode(b)})
      values.push(value)
    }
  })
  requireValid(features.length<50000)
  for(const f of features){
    let type,geo
    const tags=Object.create(null)
    reader(f).visit((k,v,w)=>{
      if(k===3&&w===0)type=v
      if(k===4&&w===2)geo=v
      if(k===2&&w===2){
        const index=reader(v)
        while(index.more()){
          const key=keys[index.uint()],value=values[index.uint()]
          if(key&&value)tags[key]=value
        }
      }
    })
    const label=(tags.name||tags['name:nl']||tags['name:en']||'').trim().slice(0,125)
    if(!geo||!label)continue
    if(name==='transportation_name'){
      if(type!==2||['rail','ferry','aerialway','transit','motorway','motorway_link','pier'].includes(tags.class))continue
      for(const path of paths(geo,x,y,extent,type))out.roads.push({name:label,path})
    }else if(name==='place'&&type===1&&['town','village','hamlet','city'].includes(tags.class)){
      for(const [p] of paths(geo,x,y,extent,type))out.places.push({name:label,...p})
    }else if(name==='mountain_peak'&&type===1&&['peak','saddle'].includes(tags.class)){
      for(const [p] of paths(geo,x,y,extent,type))out.peaks.push({name:label,...p,kind:tags.class})
    }
  }
}
export function decodeTile(bytes,key){
  const [x,y]=key.split('/').map(Number),out={roads:[],peaks:[],places:[]}
  requireValid(bytes.length>0&&bytes.length<=5000000)
  reader(bytes).visit((k,v,w)=>{if(k===3&&w===2)layer(v,x,y,out)})
  return out
}
export function urlFor(key){
  requireValid(/^\d{1,5}\/\d{1,5}$/.test(key)&&key.split('/').every(n=>+n<side))
  return 'https://tiles.openfreemap.org/planet/latest/14/'+key+'.pbf'
}
async function download(key,signal){
  const res=await fetch(urlFor(key),{mode:'cors',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal})
  if(res.status===204)return {roads:[],peaks:[],places:[]}
  if(!res.ok||!res.body)throw Error('Kaartdienst niet bereikbaar.')
  const blocks=[],input=res.body.getReader()
  let n=0
  for(;;){
    const {value,done}=await input.read()
    if(done)break
    n+=value.length
    if(n>5000000){await input.cancel();throw Error('Te veel kaartgegevens.')}
    blocks.push(value)
  }
  const bytes=new Uint8Array(await new Blob(blocks).arrayBuffer())
  return decodeTile(bytes,key)
}
// Small in-memory cache, never put activity ids or traces in a network request.
export function makeTiles(fetchTile=download){
  const cache=new Map()
  /** @param {(done:number,total:number)=>void} [progress] */
  async function get(keys,signal,progress){
    const unique=[...new Set(keys)].sort(),ok=new Map(),failed=[]
    let index=0
    async function worker(){
      while(index<unique.length){
        signal.throwIfAborted()
        const key=unique[index++]
        try{
          let tile=cache.get(key)
          if(!tile){
            tile=await fetchTile(key,AbortSignal.any([signal,AbortSignal.timeout(10500)]))
            signal.throwIfAborted()
            cache.set(key,tile)
            if(cache.size>72)cache.delete(cache.keys().next().value)
          }
          ok.set(key,tile)
        }catch{
          signal.throwIfAborted()
          failed.push(key)
          if(failed.length>=3&&!ok.size)index=unique.length
        }
        progress?.(ok.size+failed.length,unique.length)
      }
    }
    await Promise.all([worker(),worker()])
    return {ok,missing:unique.length-ok.size}
  }
  return {get,clear:()=>cache.clear()}
}
