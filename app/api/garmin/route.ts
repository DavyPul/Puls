import { sync } from '../../sync'

export async function POST(request: Request) {
  const seal=request.headers.has('x-puls-session')?(await import('cloudflare:workers')).env.PULS_SEAL:undefined
  return sync(request,seal)
}
