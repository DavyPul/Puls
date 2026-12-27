import { sync } from '../../sync'

export async function POST(request: Request) {
  return sync(request)
}
