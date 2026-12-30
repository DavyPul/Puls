import {exposed} from './sharing'
import type {Activity} from './core'
import {z} from 'zod'
import {codec,validated} from './cloud-records'
import {sameVersion, type Entry, type Summary, type Version} from './cloud-model'
import {jobControl,jobTick} from './garmin-job'

type Config = Pick<Cloudflare.Env,'DB'|'PULS_OWNER'|'PULS_SEAL'>
type Account = Summary & {subject:string}
type Sealed = { id:string; content:string|null }
const enc=new TextEncoder()
const tables=['puls_activities','puls_days','puls_preferences'] as const
const tableFor=(key:string)=>key.startsWith('a:')?tables[0]:key.startsWith('d:')?tables[1]:tables[2]
const validKey=z.string().max(190).regex(/^(?:d:\d{4}-\d{2}-\d{2}|a:g\d{1,30}|a:l[^\u0000-\u001f]{1,180}|p:(?:profile|last))$/)
const revision=z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)
const version={generation:z.string().uuid(),revision}
const requestShape=z.discriminatedUnion('action',[
  z.object({action:z.literal('job'),generation:z.string().uuid(),operation:z.discriminatedUnion('type',[
    z.object({type:z.literal('status')}).strict(),
    z.object({type:z.literal('start'),key:z.string().regex(/^[!-~]{8,4096}$/)}).strict(),
    z.object({type:z.literal('stop')}).strict(),
    z.object({type:z.literal('run')}).strict(),
  ])}).strict(),
  z.object({action:z.literal('track'),id:validKey,generation:z.string().uuid(),fields:z.number().int().min(0).max(31).optional()}).strict(),
  z.object({action:z.literal('status')}).strict(),
  z.object({action:z.literal('activate')}).strict(),
  z.object({action:z.literal('read'),...version,since:revision,cursor:validKey.optional()}).strict(),
  z.object({action:z.literal('write'),...version,
    changes:z.array(z.object({key:validKey,value:z.unknown()}).strict()).min(1).max(160)}).strict(),
  z.object({action:z.literal('remove'),...version,confirm:z.literal('remove-online-copy')}).strict(),
])
function response(status:number,data:unknown) {
  return Response.json(data,{status,headers:{'Cache-Control':'private, no-store, max-age=0',
    'Pragma':'no-cache','X-Content-Type-Options':'nosniff'}})
}
const refuse=(status:number,code:string)=>response(status,{code})
const conflict=()=>refuse(409,'changed')
function summary(a:Account|null) {
  if(!a) return null
  const {generation,revision,updated,days,acts}=a
  return {generation,revision,updated,days,acts}
}
const accountSql=`SELECT subject,generation,revision,updated,
  (SELECT count(*) FROM puls_days WHERE content IS NOT NULL) AS days,
  (SELECT count(*) FROM puls_activities WHERE content IS NOT NULL) AS acts
  FROM puls_account WHERE singleton=1`
const gate='EXISTS(SELECT 1 FROM puls_account WHERE singleton=1 AND generation=? AND revision=?)'
function consistent(db:D1Database,v:Version,sql:string,...params:(number|string)[]){
  return db.prepare(sql).bind(...params,v.generation,v.revision)
}
async function readPage(db:D1Database,account:Account,secret:string,since:number,cursor='') {
  if(since>account.revision) return conflict()
  const list=db.prepare(tables.map(t=>
    'SELECT record_id AS id,length(content) AS bytes FROM '+t+' WHERE revision>?1 AND record_id>?2'
  ).join(' UNION ALL ')+' ORDER BY id LIMIT 161').bind(since,cursor)
  const {results}=await list.all<{id:string;bytes:number|null}>()
  let bytes=0
  const ids:string[]=[]
  for(const item of results) {
    if(ids.length>=160 || (ids.length && bytes+(item.bytes??0)>1400000)) break
    ids.push(item.id)
    bytes+=item.bytes??0
  }
  const records=db.prepare(tables.map(t=>
    'SELECT record_id AS id,content FROM '+t+' WHERE record_id IN (SELECT value FROM json_each(?1))'
  ).join(' UNION ALL ')).bind(JSON.stringify(ids))
  const [check,data]=await db.batch([db.prepare(accountSql),records])
  const latest=check.results[0] as Account|undefined
  if(!latest||!sameVersion(account,latest)||ids.length!==data.results.length) return conflict()
  const crypt=await codec(secret,account.generation)
  const changes=await Promise.all((data.results as Sealed[]).map(row=>crypt.open(row)))
  return response(200,{status:summary(account),changes,cursor:ids.length<results.length?ids.at(-1):undefined})
}

async function execute(request:Request,config:Config) {
  const h=request.headers
  // Dispatch authenticates a service request at the owner-private Site boundary.
  // The caller can only wake an already authorised job, never read user data,
  // provide parameters, arm the job or change the destination.
  if(h.get('x-puls')==='garmin-tick'){
    // The proxy can leave empty identity and cookie headers on service calls.
    // Reject actual visitor identities and browser requests.
    if(request.method!=='POST'||h.get('origin')?.trim()||h.get('sec-fetch-site'))return refuse(403,'origin')
    if(h.get('oai-authenticated-user-id')?.trim()||h.get('oai-authenticated-user-email')?.trim())
      return refuse(403,'visitor')
    if(h.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json'||
      Number(h.get('content-length'))>2||await request.text()!=='{}')return refuse(400,'format')
    if(!config.DB||!config.PULS_SEAL||!config.PULS_OWNER)return refuse(503,'setup')
    return response(200,await jobTick(config.DB,config.PULS_SEAL))
  }
  if(h.get('origin')!==new URL(request.url).origin || h.get('x-puls')!=='database' ||
    h.get('content-type')?.split(';')[0]!=='application/json') return refuse(403,'origin')
  const mail=h.get('oai-authenticated-user-email')?.trim().toLowerCase()
  const subject=h.get('oai-authenticated-user-id')?.trim() || ''
  if(!subject&&!mail) return refuse(401,'login')
  const {DB:db,PULS_OWNER:owner,PULS_SEAL:secret}=config
  if(!db||!owner||!secret) return refuse(503,'setup')
  // The only non-owner operation requires both a signed-in Site visitor and the active link.
  if(h.get('x-track')==='view'){
    if(Number(h.get('content-length'))>256)return refuse(413,'limit')
    const body=await request.text()
    if(enc.encode(body).length>256)return refuse(413,'limit')
    const {link}=z.object({link:z.string().uuid()}).strict().parse(JSON.parse(body))
    const row=await db.prepare(`SELECT t.record_id AS id,a.content,t.fields,c.generation
      FROM puls_tracks t JOIN puls_activities a ON a.record_id=t.record_id
      JOIN puls_account c ON c.singleton=1 WHERE t.link=? AND a.content IS NOT NULL`).bind(link).first<Sealed & {fields:number;generation:string}>()
    if(!row||!row.fields)return refuse(404,'private')
    const record=await (await codec(secret,row.generation)).open(row)
    return response(200,{track:exposed(record.value as Activity,row.fields)})
  }
  // Owner-only operations. Pin the verified host identity, including email-only mobile sessions.
  if(mail&&mail!==owner.trim().toLowerCase()) return refuse(403,'owner')
  const account=await db.prepare(accountSql).first<Account>()
  if((account?.subject&&subject&&account.subject!==subject) || (!mail && (!account?.subject || account.subject!==subject)))
    return refuse(403,'owner')
  if(Number(h.get('content-length'))>1150000) return refuse(413,'limit')
  const raw=await request.text()
  if(enc.encode(raw).length>1150000) return refuse(413,'limit')
  const parse=requestShape.safeParse(JSON.parse(raw))
  if(!parse.success) return refuse(400,'format')
  const op=parse.data
  if(account && !account.subject && subject && mail)
    await db.prepare("UPDATE puls_account SET subject=? WHERE singleton=1 AND subject='' AND generation=?")
      .bind(subject,account.generation).run()
  if(op.action==='status') return response(200,{status:summary(account)})
  if(op.action==='activate') {
    if(account) return response(200,{status:summary(account)})
    if(!mail) return refuse(403,'owner')
    await codec(secret,'check')
    const created=await db.prepare('INSERT OR IGNORE INTO puls_account (singleton,subject,generation,revision,updated) VALUES (1,?,?,0,?)')
      .bind(subject,crypto.randomUUID(),new Date().toISOString()).run()
    if(!created.meta.changes) return conflict()
    return response(200,{status:summary(await db.prepare(accountSql).first<Account>())})
  }
  if(!account || account.generation!==op.generation) return refuse(410,'removed')
  if(op.action==='job') {
    const job=await jobControl(db,secret,account.generation,op.operation)
    return response(200,{status:summary(await db.prepare(accountSql).first<Account>()),job})
  }
  if(op.action==='track'){
    if(!op.id.startsWith('a:'))return refuse(400,'format')
    if(op.fields===0){
      await consistent(db,account,'DELETE FROM puls_tracks WHERE record_id=? AND '+gate,op.id).run()
    }else if(op.fields!=null){
      const result=await consistent(db,account,`INSERT INTO puls_tracks(record_id,link,fields)
        SELECT record_id,?,? FROM puls_activities WHERE record_id=? AND content IS NOT NULL AND ${gate}
        ON CONFLICT(record_id) DO UPDATE SET link=excluded.link,fields=excluded.fields`,
        crypto.randomUUID(),op.fields,op.id).run()
      if(!result.meta.changes)return conflict()
    }
    const row=await db.prepare('SELECT fields,link FROM puls_tracks WHERE record_id=?').bind(op.id).first()
    if(op.fields===0 && row)return conflict()
    return response(200,row??{fields:0})
  }
  if(account.revision!==op.revision) return conflict()
  if(op.action==='read') return readPage(db,account,secret,op.since,op.cursor)
  // Each statement rechecks the expected version inside the same atomic batch.
  if(op.action==='remove') {
    const result=await db.batch([
      consistent(db,account,'DELETE FROM puls_garmin_job WHERE '+gate),
      consistent(db,account,'DELETE FROM puls_garmin_history WHERE '+gate),
      consistent(db,account,'DELETE FROM puls_tracks WHERE '+gate),
      ...tables.map(t=>consistent(db,account,'DELETE FROM '+t+' WHERE '+gate)),
      consistent(db,account,'DELETE FROM puls_account WHERE singleton=1 AND generation=? AND revision=?')
    ])
    return result.at(-1)!.meta.changes===1?response(200,{status:null}):conflict()
  }
  const ids=new Set<string>()
  const rows:{id:string;value:Entry|null}[]=[]
  try {
    for(const c of op.changes) {
      if(ids.has(c.key)) return refuse(400,'duplicate')
      ids.add(c.key)
      rows.push({id:c.key,value:validated(c.key,c.value)})
    }
  } catch {return refuse(400,'format')}
  const crypt=await codec(secret,account.generation)
  const encrypted=await Promise.all(rows.map(async row=>({id:row.id,content:await crypt.seal(row.id,row.value)})))
  const queries:D1PreparedStatement[]=[]
  const removed=rows.filter(r=>r.id.startsWith('a:') && r.value===null).map(r=>r.id)
  if(removed.length)queries.push(consistent(db,account,'DELETE FROM puls_tracks WHERE record_id IN (SELECT value FROM json_each(?)) AND '+gate,JSON.stringify(removed)))
  const rev=account.revision+1
  for(const table of tables) {
    const part=encrypted.filter(r=>tableFor(r.id)===table)
    if(!part.length) continue
    queries.push(consistent(db,account,`INSERT INTO ${table} (record_id,revision,content)
      SELECT json_extract(value,'$.id'),?,json_extract(value,'$.content') FROM json_each(?) WHERE ${gate}
      ON CONFLICT(record_id) DO UPDATE SET revision=excluded.revision,content=excluded.content`,rev,JSON.stringify(part)))
  }
  queries.push(consistent(db,account,'UPDATE puls_account SET revision=?,updated=? WHERE singleton=1 AND generation=? AND revision=?',rev,new Date().toISOString()))
  queries.push(db.prepare(accountSql))
  const applied=await db.batch(queries)
  if(applied.at(-2)!.meta.changes!==1) return conflict()
  return response(200,{status:summary(applied.at(-1)!.results[0] as Account)})
}
export async function cloudRequest(request:Request,config:Config) {
  try {return await execute(request,config)}
  catch(e) {
    if(e instanceof SyntaxError||e instanceof z.ZodError) return refuse(400,'format')
    return refuse(503,'unavailable')
  }
}
