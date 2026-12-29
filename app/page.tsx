import { headers } from 'next/headers'
import { env } from 'cloudflare:workers'
import { chatGPTSignInPath } from './chatgpt-auth'
import Site from './site'
export const dynamic = 'force-dynamic'
export default async function Page() {
  const h = await headers()
  const email = h.get('oai-authenticated-user-email')?.trim().toLowerCase()
  const subject = h.get('oai-authenticated-user-id')?.trim()
  // Non-owners must never open the local vault or cached health data.
  if (!import.meta.env.DEV) {
    if (!email && !subject) return <main className="puls" data-mode="dark"><div className="screen"><div className="head"><h1>Puls</h1>
      <a className="btn main" href={chatGPTSignInPath('/')} target="_top">Aanmelden met ChatGPT</a></div></div></main>
    const owner = env.PULS_OWNER?.trim().toLowerCase()
    const authorized = email ? email === owner : subject && await env.DB?.prepare('SELECT 1 FROM puls_account WHERE singleton=1 AND subject=?').bind(subject).first()
    if (!authorized) return <main className="puls" data-mode="dark"><div className="screen"><div className="head"><h1>Puls</h1><p className="lead">Open de persoonlijke deellink van de activiteit.</p></div></div></main>
  }
  return <Site />
}
