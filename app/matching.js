import {metres} from './route-data'
import {detectClimbs} from './cycling-analysis'
import {roads} from './roads.js'
import {tileKeys} from './openmap.js'

export const normal=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'')
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v))
export function plane(p){
  const k=111195*Math.cos(p.y*Math.PI/180)
  return q=>({x:(q.x-p.x)*k,y:(q.y-p.y)*111195})
}
const len=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
function segments(path){
  const parts=[]
  let pos=0
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],d=len(a,b)
    if(d<.3)continue
    parts.push({a,b,d,pos,dx:(b.x-a.x)/d,dy:(b.y-a.y)/d})
    pos+=d
  }
  return {parts,total:pos}
}
// Orthogonal distance, progression along the reference, and agreement in
// heading. The map's own drawing direction is arbitrary for ordinary roads.
function closest(p,edge,ref,bidir,limit=22){
  let best
  for(const s of ref.parts){
    if(Math.abs(s.a.x-p.x)>s.d+limit||Math.abs(s.a.y-p.y)>s.d+limit)continue
    const dot=s.dx*edge.dx+s.dy*edge.dy
    if((bidir?Math.abs(dot):dot)<.65)continue
    const x=p.x-s.a.x,y=p.y-s.a.y,t=clamp(x*s.dx+y*s.dy,0,s.d)
    const gap=Math.hypot(x-s.dx*t,y-s.dy*t)
    if(gap<=limit&&(!best||gap<best.gap))best={gap,at:s.pos+t}
  }
  return best
}
function model(c){
  if(!c.profile?.length||!(c.gain>0&&c.distance>=245))return
  const to=plane(c.profile[0]),trace=segments(c.profile.map(to))
  if(trace.parts.length<6||trace.total<220)return
  return {to,trace}
}
const middle=s=>({x:(s.a.x+s.b.x)/2,y:(s.a.y+s.b.y)/2})
export function matchTrail(c,reference){
  const m=model(c)
  if(!m||!reference?.length)return
  const ref=segments(reference.map(m.to))
  if(!ref.total)return
  const hits=[]
  let overlap=0
  for(const s of m.trace.parts){
    const hit=closest(middle(s),s,ref,false,22)
    if(!hit)continue
    overlap+=s.d
    hits.push(hit)
  }
  if(hits.length<6||overlap<Math.min(190,ref.total*.68))return
  const typical=hits.map(x=>x.gap).sort((a,b)=>a-b)[Math.floor(hits.length*.5)]
  const advance=hits.at(-1).at-hits[0].at
  const fraction=overlap/Math.min(m.trace.total,ref.total)
  if(typical>14||fraction<.66||advance<overlap*.66)return
  // Allow the detector to isolate only a steep portion of a longer climb,
  // or to include extra uphill approach on either side of the known road.
  if(overlap<ref.total*.35&&overlap<360||overlap<m.trace.total*.32&&overlap<450)return
  return {overlap,typical,fraction}
}
export function localName(c){
  for(const r of roads){
    const match=matchTrail(c,r.path)
    if(match)return {name:r.name,source:'reference',road:r.road,place:r.place}
  }
}
function scoreRoads(m,roads){
  const parts=m.trace.parts
  const nearest=parts.map(()=>new Map())
  const xs=parts.map(s=>s.a.x),ys=parts.map(s=>s.a.y)
  const minX=Math.min(...xs)-55,maxX=Math.max(...xs)+55,minY=Math.min(...ys)-55,maxY=Math.max(...ys)+55
  for(const road of roads){
    const path=road.path.map(m.to)
    if(path.every(p=>p.x<minX)||path.every(p=>p.x>maxX)||path.every(p=>p.y<minY)||path.every(p=>p.y>maxY))continue
    const ref=segments(path)
    for(let i=0;i<parts.length;i++){
      const s=parts[i],hit=closest(middle(s),s,ref,true,20)
      if(!hit)continue
      nearest[i].set(road.name,Math.min(hit.gap,nearest[i].get(road.name)??Infinity))
    }
  }
  const scores=new Map(),first=new Map()
  for(let i=0;i<parts.length;i++){
    const list=[...nearest[i]].sort((a,b)=>a[1]-b[1])
    if(!list.length||list[0][1]>15||list[1]&&list[1][1]-list[0][1]<4)continue
    const [name,gap]=list[0]
    if(!first.has(name))first.set(name,i)
    scores.set(name,(scores.get(name)||0)+parts[i].d*(gap<=8?1:.75))
  }
  return [...scores].map(([name,d])=>({name,share:d/m.trace.total,first:first.get(name)})).sort((a,b)=>b.share-a.share)
}
// Only use place-specific aliases in the corresponding geographic area.
const aliases=[
  [50.81,3.54,.12,.27,{'eikenberg':'Eikenberg','berendries':'Berendries','wolvenberg':'Wolvenberg','kanarieberg':'Kanarieberg','molenberg':'Molenberg','holleweg':'Holleweg'}],
  [50.52,5.70,.037,.060,{'ruedufondjamin':'Côte de La Redoute','fondjamin':'Côte de La Redoute'}],
  [50.55,5.57,.045,.055,{'ruedelarocheauxfaucons':'Côte de la Roche-aux-Faucons'}],
  [50.51,5.25,.04,.05,{'chemindeschapelles':'Mur de Huy'}],
  [50.86,5.88,.08,.13,{'cauberg':'Cauberg','keutenberg':'Keutenberg','eyserbosweg':'Eyserbosweg','gulperberg':'Gulperberg','daalhemmerweg':'Daalhemmerweg','bemelerberg':'Bemelerberg'}]
]
function alias(c,name){
  const p=c.profile.at(-1)
  for(const [lat,lon,dy,dx,names] of aliases){
    if(Math.abs(p.y-lat)<dy&&Math.abs(p.x-lon)<dx&&Object.hasOwn(names,normal(name)))return names[normal(name)]
  }
}
export function nearby(c,tiles){
  const roads=[],peaks=[],places=[]
  let missing=0
  for(const k of tileKeys(c.profile)){
    const tile=tiles.get(k)
    if(tile){roads.push(...tile.roads);peaks.push(...tile.peaks);places.push(...(tile.places||[]))}else missing++
  }
  return {roads,peaks,places,missing}
}
export function lookup(c,area){
  const known=localName(c)
  const m=model(c)
  if(!m)return
  if(!area||area.missing)return known
  const ranks=scoreRoads(m,area.roads)
  const road=ranks[0]?.share>=.52&&ranks[0].share-(ranks[1]?.share||0)>=.16?ranks[0].name:undefined
  if(known)return {...known,mappedRoad:road,verified:!!ranks.find(x=>x.share>=.2&&normal(known.road).includes(normal(x.name)))}
  const named=road&&alias(c,road)
  if(named)return {name:named,source:'alias',road}
  const end=c.profile.at(-1)
  const near=area.peaks.map(p=>({...p,dist:metres(p,end)})).filter(p=>p.dist<85).sort((a,b)=>a.dist-b.dist)
  const top=near[0],other=near.find(p=>p.name!==top?.name)
  if(top&&(!other||other.dist-top.dist>25)){
    const same=road&&normal(road).replace(/(straat|weg|strasse|road)$/,'')===normal(top.name)
    if(same||top.kind==='saddle'&&top.dist<32)return {name:top.name,source:'landmark',road}
    if(top.dist<50&&!road)return {name:top.name,source:'near',metres:Math.round(top.dist)}
  }
  if(road)return {name:road,source:'road',road}
  // Only unambiguous matches contribute, in order of first encounter. A pair of equally
  // close parallel streets never receives a vote in scoreRoads.
  const pair=ranks.slice(0,2).sort((a,b)=>a.first-b.first)
  if(pair.length===2&&pair.every(r=>r.share>=.2)&&pair[0].share+pair[1].share>=.7){
    return {name:pair.map(r=>r.name).join(' → '),source:'pair'}
  }
  const places=(area.places||[]).map(p=>({...p,dist:metres(p,end)})).filter(p=>p.dist<750).sort((a,b)=>a.dist-b.dist)
  const place=places[0],alt=places.find(p=>p.name!==place?.name)
  if(place&&place.dist<600&&(!alt||alt.dist-place.dist>100))return {name:place.name,source:'place',metres:Math.round(place.dist)}
}
// Synthetic times and altitude to exercise the actual detector over the
// public road shapes. No artificial links between physically separate hills.
export function examples(){
  return roads.map((r,j)=>{
    const points=[]
    const legs=r.path.slice(1).map((p,i)=>metres(r.path[i],p)),length=legs.reduce((s,n)=>s+n,0)
    const gain=[43,61,42,91,46][j]
    let d=0
    for(let i=0;i<legs.length;i++){
      const a=r.path[i],b=r.path[i+1],n=Math.ceil(legs[i]/12)
      for(let k=i?1:0;k<=n;k++){
        const f=k/n,t=d+f*legs[i],q=t/length
        points.push({x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f,sec:t/(3+j*.23),speed:(3+j*.23)*3.6,
          alt:32+gain*(q-.04*Math.sin(q*2*Math.PI)),hr:135+24*q,power:232+35*Math.sin(q*3.1),rpm:75-6*q})
      }
      d+=legs[i]
    }
    return detectClimbs(points).climbs[0]
  })
}
