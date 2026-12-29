import { ticketBox } from './garmin-ticket'
import { liveFormat } from './live-sync'
import { exchangeKey, fail, garmin, privacy, validInput, validSelection, type GarminInput } from './garmin-gateway'

// Sites controls access to the private site and supplies these identity headers.
// A mobile webview can have an authenticated visitor without a site-specific ID.
// Authenticate with a supplied key or a short-lived sealed credential bound to the same visitor.
// Never use the email field as an ID to select stored keys or health records.
function hasSiteVisitor(headers: Headers) {
  return Boolean(
    headers.get('oai-authenticated-user-id')?.trim() || headers.get('oai-authenticated-user-email')?.trim(),
  )
}


export async function sync(request: Request, secret?: string) {
  const h = request.headers,
    origin = h.get('origin')
  if (
    !origin ||
    origin !== new URL(request.url).origin ||
    h.get('x-cadans') !== 'sync' ||
    h.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json'
  )
    return fail(403, 'Open Puls opnieuw in je browser.')
  if (!hasSiteVisitor(h)) return fail(401, 'Je aanmelding bij Puls is verlopen.')
  const limit = h.has('x-puls-session') ? 14000 : 8500
  if (Number(h.get('content-length')) > limit) return fail(413, 'Te groot verzoek.')
  const rawBody = await request.text().catch(() => '')
  if (new TextEncoder().encode(rawBody).length > limit) return fail(413, 'Te groot verzoek.')
  let input: (Partial<GarminInput> & { ticket?: string; key?: string }) | null
  try { input = JSON.parse(rawBody) } catch { input = null }
  const key = typeof input?.key === 'string' ? input.key.trim() : ''
  if (
    (input?.ticket != null ? !!key || typeof input.ticket !== 'string' || input.ticket.length > 12000 : !/^[!-~]{8,4096}$/.test(key)) ||
    !validInput(input)
  )
    return fail(400, 'Gebruik een persoonlijke API-sleutel uit Garmin Connect.')
  const wrong = validSelection(input)
  if (wrong) return fail(400, wrong)
  const headers: Record<string, string> = { ...privacy }
  const sealed = (input as GarminInput & { ticket?: string }).ticket
  const box = await ticketBox(h, secret)
  let token: string | undefined
  if (sealed != null) {
    token = await box?.read(sealed)
    if (!token) return fail(409, 'De Garmin-sessie is verlopen. Start de synchronisatie opnieuw.')
  } else {
    const access = await exchangeKey(key)
    if (access instanceof Response) return access
    token = access.token
    const issued = await box?.issue(token, access.start, access.ttl)
    if (issued && issued.valid > 0) {
      headers['X-Puls-Ticket'] = issued.ticket
      headers['X-Puls-Valid'] = String(issued.valid)
    }
  }
  return garmin(input, token, headers, h.get('accept') === liveFormat)
}
