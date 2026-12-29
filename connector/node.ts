import { createServer } from 'node:http'
import { connector } from './server'

// Render, a Raspberry Pi or any other machine with Node 22 or newer.
const env = process.env
const handle = connector({ ...env, PUBLIC_URL: env.PUBLIC_URL || env.RENDER_EXTERNAL_URL })
const port = Number(env.PORT) || 8787
const server = createServer(async (req, res) => {
  try {
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > 200000) { res.writeHead(413).end(); return }
      chunks.push(chunk)
    }
    const headers = new Headers()
    for (const [k, v] of Object.entries(req.headers)) if (v != null) headers.set(k, Array.isArray(v) ? v.join(', ') : v)
    const method = req.method ?? 'GET'
    const answer = await handle(new Request('http://' + (req.headers.host ?? 'localhost') + (req.url ?? '/'), { method, headers, body: method === 'GET' || method === 'HEAD' ? undefined : Buffer.concat(chunks) }))
    res.writeHead(answer.status, Object.fromEntries(answer.headers))
    res.end(method === 'HEAD' ? undefined : Buffer.from(await answer.arrayBuffer()))
  } catch {
    // Never print a request: it can hold a key.
    console.warn('Puls connector request failed')
    if (!res.headersSent) res.writeHead(500)
    res.end()
  }
})
server.requestTimeout = 60000
server.listen(port, () => console.log('Puls connector on port ' + port))
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => server.close(() => process.exit(0)))
