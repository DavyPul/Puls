import type { Shared } from '../app/sharing'

// Private links to one activity, only on a Site with its own database.
export async function shareApi(body: Record<string, unknown>, view = false) {
  const res = await fetch('/api/cloud', { method: 'POST', cache: 'no-store', redirect: 'error', credentials: 'same-origin',
    headers: { 'X-Puls': 'database', 'Content-Type': 'application/json', ...(view ? { 'X-Track': 'view' } : {}) }, body: JSON.stringify(body) })
  if (!res.ok) throw Error('share')
  return res.json() as Promise<{ fields: number; link?: string; track?: Shared }>
}
