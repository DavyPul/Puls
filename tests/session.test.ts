import test from 'node:test'
import assert from 'node:assert/strict'
import { remote, SiteSessionExpired } from '../app/store'

test('Expired sessions offer sign-in without following redirects with the key', async (t) => {
  const responses = [
    new Response(null, { status: 401 }),
    new Response(null, { status: 307, headers: { Location: '/signin-with-chatgpt' } }),
    new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } }),
    { type: 'opaqueredirect', status: 0 } as Response,
  ]
  const net = t.mock.method(globalThis, 'fetch', async (path: string, init: RequestInit) => {
    assert.equal(path, '/api/garmin')
    assert.equal(init.credentials, 'same-origin')
    assert.equal(init.redirect, 'manual')
    return responses.shift()
  })
  for (let i = 0; i < 4; i++) {
    await assert.rejects(() => remote('simulated-test', '2026-12-19', 7), SiteSessionExpired)
  }
  assert.equal(net.mock.callCount(), 4)
})

test('Garmin denial does not trigger a ChatGPT sign-in prompt', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ message: 'Garmin heeft de toegang geweigerd.' }, { status: 403 }),
  )
  await assert.rejects(() => remote('simulated-test', '2026-12-19', 7), /Garmin heeft de toegang geweigerd/)
})
