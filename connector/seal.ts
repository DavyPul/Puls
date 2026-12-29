// The server keeps no database. Everything it must remember between two
// requests travels sealed (AES-256-GCM) inside a token that only this server
// can open. Each purpose has its own key, so a code never works as a token.
const text = new TextEncoder()
const toUrl = (b: Uint8Array) => {
  let s = ''
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192))
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const fromUrl = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
export type Purpose = 'client' | 'request' | 'code' | 'access' | 'refresh' | 'ticket'
export type Sealed<T> = T & { exp: number; id: string }

export async function digest(value: string) {
  return toUrl(new Uint8Array(await crypto.subtle.digest('SHA-256', text.encode(value))))
}
export function sealer(secret: string) {
  const keys = new Map<Purpose, Promise<CryptoKey>>()
  const keyFor = (purpose: Purpose) => {
    let key = keys.get(purpose)
    if (!key) {
      key = crypto.subtle.digest('SHA-256', text.encode('puls-connector/1/' + purpose + '/' + secret))
        .then(raw => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']))
      keys.set(purpose, key)
    }
    return key
  }
  return {
    async seal<T extends object>(purpose: Purpose, data: T, seconds: number) {
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const body: Sealed<T> = { ...data, exp: Math.floor(Date.now() / 1000) + seconds, id: toUrl(crypto.getRandomValues(new Uint8Array(12))) }
      const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFor(purpose), text.encode(JSON.stringify(body))))
      const out = new Uint8Array(12 + sealed.length)
      out.set(iv)
      out.set(sealed, 12)
      return toUrl(out)
    },
    async open<T extends object>(purpose: Purpose, token: unknown): Promise<Sealed<T> | undefined> {
      if (typeof token !== 'string' || token.length < 40 || token.length > 14000 || !/^[\w-]+$/.test(token)) return
      try {
        const raw = fromUrl(token)
        const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12) }, await keyFor(purpose), raw.subarray(12))
        const data = JSON.parse(new TextDecoder().decode(plain)) as Sealed<T>
        return Number.isFinite(data.exp) && data.exp * 1000 > Date.now() ? data : undefined
      } catch { /* Altered, foreign or expired tokens all look the same to the caller. */ }
    },
  }
}
export type Sealer = ReturnType<typeof sealer>
