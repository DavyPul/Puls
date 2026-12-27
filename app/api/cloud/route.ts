import {env} from 'cloudflare:workers'
import {cloudRequest} from '../../cloud-server'

export async function POST(request:Request) {
  return cloudRequest(request,env)
}
