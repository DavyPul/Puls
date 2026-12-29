// A stand-in for Claude around the page: serves the built page with a fake
// window.claude whose connector is the real Puls connector, talking to a fake
// Garmin. Run: npx tsx tests/e2e/harness.ts, then open the printed address.
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { join, extname, normalize } from 'node:path'
import { connector } from '../../connector/server'
import { FakeDatabase } from '../support/database'
import { fakeGarmin } from '../support/garmin'
import { village } from '../support/tile'
import { shift } from '../../app/core'

const port = Number(process.env.PORT) || 4600, root = join(process.cwd(), 'out/claude'), today = new Date().toLocaleDateString('sv')
const days = Number(process.env.DAYS) || 400, garmin = fakeGarmin({ today, from: shift(today, -days), minutes: Number(process.env.MINUTES) || 960, illness: process.env.ILL ? shift(today, -1) : undefined })
const real = globalThis.fetch
globalThis.fetch = ((input: string | URL, init?: RequestInit) => {
  const url = String(input)
  if (url.startsWith('https://personal.connectapi.garmin.com')) return garmin.fetch(url, init)
  if (url.includes('open-meteo.com')) { const start = Math.floor(Date.parse(new URL(url).searchParams.get('start_date')! + 'T00:00:00Z') / 1000), n = 48; return Promise.resolve(Response.json({ hourly: { time: Array.from({ length: n }, (_, i) => start + i * 3600), temperature_2m: Array(n).fill(8), wind_speed_10m: Array(n).fill(18), wind_direction_10m: Array(n).fill(230), rain: Array(n).fill(0.1), sunshine_duration: Array(n).fill(1200) } })) }
  if (url.startsWith('https://tiles.openfreemap.org/')) { const [x, y] = url.match(/(\d+)\/(\d+)\.pbf/)!.slice(1).map(Number); return Promise.resolve(new Response(village((x * 3 + y) % 7))) }
  return real(input, init)
}) as typeof fetch
const seal = 'local-test-only-'.repeat(4)
let app = connector({ PULS_SEAL: seal, PUBLIC_URL: 'http://127.0.0.1:' + port })
const store = new FakeDatabase(), database = store.open(), state = { asleep: Number(process.env.ASLEEP) || 0, down: process.env.DOWN ?? '' }
const mock = `<script>(()=>{
const post=(u,b)=>fetch(u,{method:'POST',body:JSON.stringify(b)}).then(r=>r.json()).then(r=>{if(r.error)throw r.error;return r.value});
const snap=s=>({id:s.id,exists:s.exists,data:()=>s.data,metadata:{fromCache:false,hasPendingWrites:false}});
const doc=p=>({path:p,get:()=>post('/__db',{op:'get',p}).then(snap),set:d=>post('/__db',{op:'set',p,d}),delete:()=>post('/__db',{op:'delete',p}),acquire:o=>post('/__db',{op:'acquire',p,o}),
 onSnapshot(n){let last='';const t=setInterval(()=>post('/__db',{op:'get',p}).then(s=>{const k=JSON.stringify(s);if(k!==last){last=k;n(snap(s))}}).catch(()=>{}),1500);return()=>clearInterval(t)}});
const col=p=>({limit:n=>({get:()=>post('/__db',{op:'list',p,n}).then(l=>({docs:l.map(snap)}))}),doc:i=>doc(p+'/'+i)});
const parts={mcp:{callTool:(server,tool,input)=>post('/__mcp',{server,tool,input})},db:{doc,collection:col},user:{id:async()=>'me'},
 downloads:{save:async({filename,data})=>{window.__saved=[...(window.__saved||[]),{filename,size:data.size,text:data.type.includes('json')?await data.text():''}];return{status:'saved'}}},
 sample:async(prompt,{onText,signal})=>{window.__prompt=prompt;const text='Je herstel is goed en je belasting ligt rond je gewone week. Een rustige loop van 40 minuten past vandaag. Ga op tijd slapen, je kwam deze week wat slaap tekort.';for(let i=20;i<text.length;i+=20){await new Promise(r=>setTimeout(r,60));if(signal.aborted)throw{code:'cancelled'};onText({text:text.slice(0,i)})}return{text}}};
const off=new URLSearchParams(location.search).get('without')||'';
window.claude={use:async n=>off.split(',').includes(n)?null:parts[n]||null};
if(off.includes('indexeddb'))Object.defineProperty(window,'indexedDB',{value:{open(){throw Error('blocked')}}});
})()</script>`
const types: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.webp': 'image/webp' }
// The same limits a page in Claude gets: nothing from outside, no eval.
const policy = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'"
createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1:' + port), chunks: Buffer[] = []
  for await (const c of req) chunks.push(c)
  const body = Buffer.concat(chunks).toString(), send = (value: unknown) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(value ?? {})) }
  try {
    if (url.pathname === '/__state') { Object.assign(state, JSON.parse(body || '{}')); if (JSON.parse(body || '{}').restart) app = connector({ PULS_SEAL: seal }); return send({ value: { calls: garmin.calls.length, docs: store.docs.size } }) }
    if (url.pathname === '/__mcp') {
      const { tool, input } = JSON.parse(body)
      if (state.asleep-- > 0) return send({ error: { code: 'server_unavailable', retryable: true } })
      if (state.down) return send({ error: { code: state.down } })
      const r = await app(new Request('http://127.0.0.1/mcp', { method: 'POST', headers: { 'x-api-key': garmin.key }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: input } }) }))
      if (r.status === 401) return send({ error: { code: 'needs_reauth' } })
      const { result, error } = await r.json() as { result?: { isError?: boolean; content: { text: string }[] }; error?: unknown }
      return send(error ? { error: { code: 'bad_request', message: JSON.stringify(error) } } : result!.isError ? { error: { code: 'tool_error', result } } : { value: { payload: JSON.parse(result!.content[0].text) } })
    }
    if (url.pathname === '/__db') {
      const { op, p, d, o, n } = JSON.parse(body), plain = (s: { exists: boolean; data(): unknown }, id: string) => ({ id, exists: s.exists, data: s.data() })
      try {
        if (op === 'list') return send({ value: (await database.collection(p).limit(n).get()).docs.map(x => ({ id: x.id, exists: true })) })
        const doc = database.doc(p)
        return send({ value: op === 'get' ? plain(await doc.get(), p.split('/').at(-1)) : op === 'set' ? (await doc.set(d), {}) : op === 'delete' ? (await doc.delete(), {}) : await doc.acquire(o) })
      } catch (e) { return send({ error: { code: (e as { code?: string }).code ?? 'invalid_argument', message: String(e) } }) }
    }
    const path = normalize(url.pathname === '/' ? '/index.html' : url.pathname), file = readFileSync(join(root, path)), kind = types[extname(path)] ?? 'application/octet-stream'
    res.writeHead(200, { 'content-type': kind, 'cache-control': 'no-store', ...(kind.startsWith('text/html') ? { 'content-security-policy': policy } : {}) })
    res.end(path === '/index.html' ? file.toString().replace('<head>', '<head>' + mock) : file)
  } catch { res.writeHead(404); res.end() }
}).listen(port, () => console.log('Puls test page on http://127.0.0.1:' + port))
