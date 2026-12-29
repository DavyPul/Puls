import {backupSchema} from './records'
export function dateOK(s){
  return typeof s==='string'&&/^(19|20)\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s
}
const check=test=>{if(!test)throw Error('Ongeldige of onvolledige Puls-back-up. De bestaande gegevens blijven behouden.')}
const number=v=>Number.isFinite(v)&&Math.abs(v)<1e14
const safe=(k,v)=>{
  if(k==='key')return undefined // Ignore legacy identity fields, never restore credentials.
  check(!['__proto__','prototype','constructor','vault','token','password','secret'].includes(k))
  if(typeof v==='number')check(number(v))
  if(typeof v==='string')check(v.length<=4000)
  return v
}
export function validate(kind,x){
  check(x&&typeof x==='object'&&!Array.isArray(x)&&dateOK(x.date))
  const record=backupSchema.shape[kind].element.parse(x)
  if(kind==='acts')check(record.id&&record.id.isWellFormed()&&/^([01]\d|2[0-3]):[0-5]\d/.test(record.clock))
  return record
}
// Recognise the envelope actually produced by v25. Handle either array order,
// nested JSON, escaped quotes and Unicode sequences across chunk boundaries.
export async function* records(file,info={}){
  // Recognise earlier test exports and keep demo histories separate.

  check(file.size>0&&file.size<=512*1024*1024)
  const stream=file.stream().pipeThrough(new TextDecoderStream('utf-8',{fatal:true}))
  let phase='header',kind='',first='',token='',quoted=false,escaped=false,depth=0,count=0
  for await (const chunk of stream){
    for(let i=0;i<chunk.length;i++){
      const c=chunk[i]
      if(depth){
        token+=c
        check(token.length<3_000_000)
        if(quoted){
          if(escaped)escaped=false
          else if(c==='\\')escaped=true
          else if(c==='"')quoted=false
        }else if(c==='"')quoted=true
        else if(c==='{'||c==='[')check(++depth<24)
        else if(c==='}'||c===']'){
          if(--depth===0){
            check(++count<=60000)
            yield [kind,validate(kind,JSON.parse(token,safe))]
            token='';phase='after'
          }
        }
        continue
      }
      if(' \n\r\t'.includes(c)){
        if(quoted)throw Error('Ongeldige naam in back-up.')
        continue
      }
      if(phase==='header'||phase==='second'){
        token+=c
        if(c==='"')quoted=!quoted
        check(token.length<80)
        if(c==='['){
          if(phase==='header'){
            info.demo=token.startsWith('{"pulsLabDemo":1,')
            token=token.replace(/^\{"pulsLab(?:Demo)?":1,/, '{"cadans":1,')
          }
          const m=token.match(phase==='header'?/^\{"cadans":1,"data":\{"(days|acts)":\[$/:/^,"(days|acts)":\[$/)
          check(m&&m[1]!==first)
          kind=m[1];token='';phase='start'
        }
      }else if((phase==='start'||phase==='after')&&c===']'){
        if(!first){first=kind;phase='second'}else phase='close'
      }else if(phase==='start'||phase==='next'){
        check(c==='{');depth=1;token='{'
      }else if(phase==='after'){
        check(c===',');phase='next'
      }else if(phase==='close'){
        check(c==='}');phase='end'
      }else if(phase==='end'){
        check(c==='}');phase='done'
      }else check(false)
    }
  }
  check(phase==='done'&&count>0)
}
export async function* dataset(data){
  for(const kind of ['days','acts'])for(const x of data[kind])yield [kind,x]
}
export async function backup(data,track,verify){
  const blocks=[data.meta?.demo?'{"pulsLabDemo":1,"data":{"days":[':'{"cadans":1,"data":{"days":[']
  data.days.forEach((d,i)=>blocks.push((i?',':'')+JSON.stringify(d)))
  blocks.push('],"acts":[')
  let size=0
  for(let i=0;i<data.acts.length;i+=16){
    const part=await Promise.all(data.acts.slice(i,i+16).map(async a=>({...a,points:await track(a.id,a)})))
    blocks.push(new Blob([(i?',':'')+part.map(x=>JSON.stringify(x)).join(',')]))
    size+=blocks.at(-1).size
    if(size>512*1024*1024)throw Error('Deze export is groter dan 512 MiB.')
  }
  await verify()
  blocks.push(']}}')
  const blob=new Blob(blocks,{type:'application/json'})
  if(blob.size>512*1024*1024)throw Error('Deze export is groter dan 512 MiB.')
  return blob
}
