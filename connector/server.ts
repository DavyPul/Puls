import { digest, sealer } from './seal'
import { garminAccess, Refused, type Reach, type Relay } from './access'
import { form, front, language, stale, type Notice } from './pages'
import { tools } from './tools'

// The Puls connector: a small MCP server that lets Claude, and the Puls page
// inside Claude, read the owner's own Garmin Connect data. Written against web
// standards only, so the same file runs on Render, Cloudflare Workers or at home.
export type Env = { PULS_SEAL?: string; PUBLIC_URL?: string; GARMIN_RELAY_URL?: string; GARMIN_RELAY_SECRET?: string; PULS_REDIRECTS?: string }
type Client = { redirects: string[] }
type Request_ = { client: string; redirect: string; challenge: string; state?: string }
type Grant = { key: string; client: string }
type Code = Grant & { redirect: string; challenge: string }

const month = 30 * 86400, year = 365 * 86400
const versions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
const base = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }
const keyShape = /^[!-~]{8,4096}$/
const reply = (data: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(data, { status, headers: { ...base, ...headers } })
const html = (body: string, status = 200) => new Response(body, { status, headers: { ...base, 'Content-Type': 'text/html; charset=utf-8', 'X-Frame-Options': 'DENY',
  // Browsers also apply form-action to the redirect that follows the form.
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://claude.ai https://claude.com http://localhost:* http://127.0.0.1:*" } })
const oauthError = (error: string, description: string, status = 400) => reply({ error, error_description: description }, status)

// Only Claude itself, or Claude Code on the owner's own computer, may receive a code.
function allowed(uri: string, extra: string[]) {
  if (extra.includes(uri)) return true
  try {
    const u = new URL(uri)
    if (u.hash || u.username) return false
    if (u.protocol === 'https:') return ['claude.ai', 'claude.com'].includes(u.host) && u.pathname === '/api/mcp/auth_callback'
    return u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)
  } catch { return false }
}
// A command-line client may use another local port than the one it registered.
function matches(registered: string[], uri: string) {
  return registered.some(r => {
    if (r === uri) return true
    const a = new URL(r), b = new URL(uri)
    return a.protocol === 'http:' && b.protocol === 'http:' && a.hostname === b.hostname && a.pathname === b.pathname
  })
}

// Besides registering, Claude can present its published identity: an address on
// its own domain. The address that receives the code stays the real check.
const homes = ['https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback', 'http://localhost/callback', 'http://127.0.0.1/callback']
function published(id: string | null): Client | undefined {
  try {
    const u = new URL(id ?? '')
    return u.protocol === 'https:' && ['claude.ai', 'claude.com'].includes(u.host) && u.pathname.length > 1 && !u.search && !u.hash && !u.username ? { redirects: homes } : undefined
  } catch { return undefined }
}

const within = <T,>(job: Promise<T>, ms: number) => new Promise<T | undefined>(ok => {
  const timer = setTimeout(() => ok(undefined), ms), end = (v?: T) => { clearTimeout(timer); ok(v) }
  job.then(end, () => end())
})

export function connector(env: Env) {
  const ready = (env.PULS_SEAL?.length ?? 0) >= 32
  const box = sealer(env.PULS_SEAL ?? '')
  const relay: Relay | undefined = env.GARMIN_RELAY_URL?.startsWith('https://') ? { url: env.GARMIN_RELAY_URL, secret: env.GARMIN_RELAY_SECRET } : undefined
  const access = garminAccess(box, relay)
  const extra = (env.PULS_REDIRECTS ?? '').split(/[\s,]+/).filter(Boolean)
  const spent = new Map<string, number>()
  const attempts = new Map<string, { n: number; until: number }>()

  function limited(request: Request) {
    const who = request.headers.get('cf-connecting-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'local', now = Date.now()
    if (attempts.size > 5000) attempts.clear()
    const a = attempts.get(who)
    if (!a || a.until < now) { attempts.set(who, { n: 1, until: now + 600000 }); return false }
    return ++a.n > 12
  }
  const origin = (request: Request) => {
    if (env.PUBLIC_URL) return env.PUBLIC_URL.replace(/\/+$/, '')
    const url = new URL(request.url), proto = request.headers.get('x-forwarded-proto')?.split(',')[0].trim()
    return (proto === 'https' ? 'https:' : url.protocol) + '//' + url.host
  }

  const known = async (id: string | null): Promise<Client | undefined> => published(id) ?? await box.open<Client>('client', id)

  async function register(request: Request) {
    const body = await request.json().catch(() => null) as { redirect_uris?: unknown; client_name?: unknown } | null
    const uris = Array.isArray(body?.redirect_uris) ? body.redirect_uris.filter((u): u is string => typeof u === 'string' && u.length < 500) : []
    if (!uris.length || uris.length > 8 || !uris.every(u => allowed(u, extra))) return oauthError('invalid_redirect_uri', 'Only Claude can connect to this server.')
    const id = await box.seal<Client>('client', { redirects: uris }, 10 * year)
    return reply({ client_id: id, client_id_issued_at: Math.floor(Date.now() / 1000), redirect_uris: uris, client_name: typeof body?.client_name === 'string' ? body.client_name.slice(0, 100) : 'Claude',
      token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }, 201)
  }
  async function begin(request: Request) {
    const q = new URL(request.url).searchParams, lang = language(request.headers.get('accept-language'))
    const redirect = q.get('redirect_uri') ?? '', challenge = q.get('code_challenge') ?? ''
    const client = await known(q.get('client_id'))
    if (!client || !allowed(redirect, extra) || !matches(client.redirects, redirect)) return html(stale(lang), 400)
    const back = (error: string) => {
      const u = new URL(redirect)
      u.searchParams.set('error', error)
      if (q.get('state')) u.searchParams.set('state', q.get('state')!)
      return new Response(null, { status: 302, headers: { ...base, Location: u.href } })
    }
    if (q.get('response_type') !== 'code') return back('unsupported_response_type')
    if (q.get('code_challenge_method') !== 'S256' || !/^[\w-]{43}$/.test(challenge)) return back('invalid_request')
    const sealed = await box.seal<Request_>('request', { client: await digest(q.get('client_id')!), redirect, challenge, state: q.get('state')?.slice(0, 2000) }, 1800)
    return html(form(lang, sealed))
  }
  async function finish(request: Request) {
    const lang = language(request.headers.get('accept-language'))
    const from = request.headers.get('origin')
    if (from && from !== 'null' && from !== origin(request)) return html(stale(lang), 403)
    const data = new URLSearchParams((await request.text()).slice(0, 20000)), sealed = data.get('request') ?? ''
    const ask = await box.open<Request_>('request', sealed)
    if (!ask) return html(stale(lang), 400)
    const key = (data.get('key') ?? '').trim()
    const again = (notice: Notice, status = 200) => html(form(lang, sealed, notice), status)
    if (!keyShape.test(key)) return again('format')
    if (limited(request)) return again('busy', 429)
    try {
      await access.token(key)
    } catch (e) {
      const status = e instanceof Refused ? e.status : 0
      if (status === 401 || status === 403) return again('refused')
      if (data.get('anyway') !== '1') return again(status === 429 ? 'busy' : 'blocked')
    }
    const code = await box.seal<Code>('code', { key, client: ask.client, redirect: ask.redirect, challenge: ask.challenge }, 300)
    const u = new URL(ask.redirect)
    u.searchParams.set('code', code)
    if (ask.state) u.searchParams.set('state', ask.state)
    u.searchParams.set('iss', origin(request))
    return new Response(null, { status: 303, headers: { ...base, Location: u.href } })
  }
  async function issue(grant: Grant) {
    return reply({ access_token: await box.seal('access', grant, month), token_type: 'Bearer', expires_in: month - 60, refresh_token: await box.seal('refresh', grant, year), scope: 'garmin offline_access' })
  }
  async function token(request: Request) {
    const data = new URLSearchParams((await request.text()).slice(0, 40000))
    const client = await known(data.get('client_id')), clientId = client && await digest(data.get('client_id')!)
    if (data.get('grant_type') === 'authorization_code') {
      const code = await box.open<Code>('code', data.get('code'))
      const now = Date.now()
      for (const [id, until] of spent) if (until < now) spent.delete(id)
      if (!code || spent.has(code.id)) return oauthError('invalid_grant', 'This code has expired or was already used.')
      spent.set(code.id, code.exp * 1000)
      const verifier = data.get('code_verifier') ?? ''
      if (!clientId || code.client !== clientId || code.redirect !== data.get('redirect_uri')) return oauthError('invalid_grant', 'This code belongs to another request.')
      if (!/^[\w.~-]{43,128}$/.test(verifier) || await digest(verifier) !== code.challenge) return oauthError('invalid_grant', 'The verifier does not match.')
      return issue({ key: code.key, client: code.client })
    }
    if (data.get('grant_type') === 'refresh_token') {
      const grant = await box.open<Grant>('refresh', data.get('refresh_token'))
      if (!grant || !clientId || grant.client !== clientId) return oauthError('invalid_grant', 'Connect again with your Garmin key.')
      try {
        await access.token(grant.key)
      } catch (e) {
        // Only a key that Garmin itself rejects ends the connection. A pause
        // or a refused data centre is temporary and must not log anyone out.
        if (e instanceof Refused && (e.status === 401 || e.status === 403)) return oauthError('invalid_grant', 'Garmin no longer accepts this key.')
      }
      return issue({ key: grant.key, client: grant.client })
    }
    return oauthError('unsupported_grant_type', 'Use authorization_code or refresh_token.')
  }

  async function identify(request: Request) {
    const auth = request.headers.get('authorization') ?? '', direct = request.headers.get('x-api-key')?.trim() ?? (/^ApiKey\s+/i.test(auth) ? auth.replace(/^ApiKey\s+/i, '').trim() : '')
    if (direct && keyShape.test(direct)) return direct
    return /^Bearer\s+/i.test(auth) ? (await box.open<Grant>('access', auth.replace(/^Bearer\s+/i, '').trim()))?.key : undefined
  }
  const unauthorized = (request: Request, invalid: boolean) => reply({ error: invalid ? 'invalid_token' : 'unauthorized' }, 401, {
    'WWW-Authenticate': 'Bearer ' + (invalid ? 'error="invalid_token", ' : '') + 'resource_metadata="' + origin(request) + '/.well-known/oauth-protected-resource/mcp", scope="garmin offline_access"',
  })
  async function mcp(request: Request) {
    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { ...base, Allow: 'POST' } })
    const key = await identify(request)
    if (!key) return unauthorized(request, !!request.headers.get('authorization'))
    if (Number(request.headers.get('content-length')) > 100000) return reply({ error: 'too_large' }, 413)
    const text = await request.text()
    let message: { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> } | undefined
    try { message = text.length <= 100000 ? JSON.parse(text) : undefined } catch { /* handled below */ }
    const failed = (code: number, text: string, id: string | number | null = null) => reply({ jsonrpc: '2.0', id, error: { code, message: text } }, id == null ? 400 : 200)
    if (!message || Array.isArray(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') return failed(-32600, 'Invalid request')
    const { id, method, params = {} } = message
    if (id == null) return new Response(null, { status: 202, headers: base })
    const result = (value: unknown) => reply({ jsonrpc: '2.0', id, result: value })
    if (method === 'initialize') return result({
      protocolVersion: versions.includes(String(params.protocolVersion)) ? params.protocolVersion : versions[0],
      capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'puls', title: 'Puls', version: '27.0.0' },
      instructions: 'Reads the user\'s own Garmin Connect data: nights, recovery, training load and activities. Read-only. Compare values with the user\'s own previous weeks, never with other people, and never give a diagnosis. Use puls_range for periods and puls_day for one day.',
    })
    if (method === 'ping') return result({})
    if (method === 'tools/list') return result({ tools: tools.map(({ name, title, description, inputSchema }) => ({ name, title, description, inputSchema, annotations: { title, readOnlyHint: true, openWorldHint: true } })) })
    if (method === 'resources/list') return result({ resources: [] })
    if (method === 'prompts/list') return result({ prompts: [] })
    if (method !== 'tools/call') return failed(-32601, 'Method not found', id)
    const tool = tools.find(t => t.name === params.name)
    if (!tool) return failed(-32602, 'Unknown tool', id)
    const input = params.arguments && typeof params.arguments === 'object' && !Array.isArray(params.arguments) ? params.arguments as Record<string, unknown> : {}
    const unknown = Object.keys(input).filter(k => !Object.hasOwn(tool.inputSchema.properties, k)), missing = (tool.inputSchema.required ?? []).filter(k => input[k] == null)
    if (unknown.length || missing.length) return failed(-32602, (unknown.length ? 'Unknown: ' + unknown.join(', ') : 'Missing: ' + missing.join(', ')).slice(0, 200), id)
    try {
      return result({ content: [{ type: 'text', text: JSON.stringify(await tool.run(input, { key, access })) }] })
    } catch (e) {
      // A rejected key ends the session, so Claude offers to connect again.
      if (e instanceof Refused && (e.status === 401 || e.status === 403)) return unauthorized(request, true)
      const info = e instanceof Refused ? { code: e.code, message: e.message, retryInSeconds: e.retry } : { code: 'SERVER', message: 'The server could not finish this request.' }
      if (!(e instanceof Refused)) console.warn('Puls connector SERVER', e instanceof Error ? e.name : '')
      return result({ isError: true, content: [{ type: 'text', text: JSON.stringify(info) }] })
    }
  }

  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url), here = origin(request), method = request.method
    if (url.pathname === '/healthz') return reply({ ok: true, ready, relay: !!relay, ...(url.searchParams.has('garmin') ? await access.reach() : {}) })
    if (url.pathname === '/' && (method === 'GET' || method === 'HEAD')) {
      const reach: Reach | undefined = ready && method === 'GET' ? await within(access.reach(), 6000) : undefined
      return html(front(language(request.headers.get('accept-language')), here + '/mcp', ready, reach?.garmin), ready ? 200 : 503)
    }
    if (!ready) return reply({ error: 'setup', error_description: 'Set PULS_SEAL to a random value of at least 32 characters.' }, 503)
    switch (url.pathname) {
      case '/.well-known/oauth-protected-resource':
      case '/.well-known/oauth-protected-resource/mcp':
        return reply({ resource: here + '/mcp', authorization_servers: [here], scopes_supported: ['garmin', 'offline_access'], bearer_methods_supported: ['header'], resource_name: 'Puls' })
      case '/.well-known/oauth-authorization-server':
      case '/.well-known/oauth-authorization-server/mcp':
        return reply({ issuer: here, authorization_endpoint: here + '/authorize', token_endpoint: here + '/token', registration_endpoint: here + '/register', response_types_supported: ['code'],
          grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'], scopes_supported: ['garmin', 'offline_access'],
          authorization_response_iss_parameter_supported: true })
      case '/register': return method === 'POST' ? register(request) : reply({ error: 'method' }, 405)
      case '/authorize': return method === 'GET' ? begin(request) : method === 'POST' ? finish(request) : reply({ error: 'method' }, 405)
      case '/token': return method === 'POST' ? token(request) : reply({ error: 'method' }, 405)
      case '/mcp': return mcp(request)
    }
    return reply({ error: 'not_found' }, 404)
  }
}
