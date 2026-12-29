import { connector, type Env } from './server'

// The same connector as a Cloudflare Worker, for anyone who prefers that.
let handle: ReturnType<typeof connector> | undefined
const worker = { fetch: (request: Request, env: Env) => (handle ??= connector(env))(request) }
export default worker
