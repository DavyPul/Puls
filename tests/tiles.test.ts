import test from 'node:test'
import assert from 'node:assert/strict'
import { decode, fit, needed, project } from '../ui/tiles'
import { village } from './support/tile'

test('a map tile gives its streets, water, woods and names', () => {
  const tile = decode(village())
  assert.equal(tile.extent, 4096)
  // Green lies at the bottom, main roads on top. Buildings are left out.
  assert.deepEqual(tile.layers.map(l => l.kind), ['green', 'water', 'stream', 'path', 'rail', 'street', 'road', 'main'])
  assert.deepEqual(tile.layers.filter(l => l.fill).map(l => l.kind), ['green', 'water'])
  assert.deepEqual(tile.labels, [{ x: 2000, y: 2000, name: 'Testdorp 1', rank: 5 }])
  const lake = tile.layers.find(l => l.kind === 'water')!.lines[0]
  // A filled shape returns to where it began.
  assert.deepEqual(lake.slice(0, 4), [2900, 900, 3300, 800])
  assert.deepEqual(lake.slice(-2), lake.slice(0, 2))
  assert.equal(tile.layers.find(l => l.kind === 'street')!.lines.length, 10)
})
test('a damaged tile stops with an error and never hangs', () => {
  const good = village(), begin = Date.now()
  assert.deepEqual(decode(new Uint8Array()).layers, [])
  let failed = 0
  for (let cut = 1; cut < good.length; cut += 97) try { decode(good.subarray(0, cut)) } catch (e) { assert.equal((e as Error).message, 'tile'); failed++ }
  let seed = 5
  for (let i = 0; i < 300; i++) {
    const bytes = good.slice()
    for (let k = 0; k < 12; k++) { seed = (seed * 16807) % 2147483647; bytes[seed % bytes.length] = seed % 251 }
    try { decode(bytes) } catch (e) { assert.equal((e as Error).message, 'tile'); failed++ }
  }
  assert.ok(failed > 20)
  assert.ok(Date.now() - begin < 8000)
})
test('the map asks only for the tiles it shows', () => {
  const route = [project(5.18, 50.81), project(5.24, 50.84)], view = fit(route, 340, 230)
  assert.ok(view.zoom > 11 && view.zoom < 15)
  const keys = needed(view, 340, 230)
  assert.ok(keys.length >= 1 && keys.length <= 9)
  for (const key of keys) assert.match(key, /^1[1-4]\/\d+\/\d+$/)
  // The edges of the world and a single point stay valid.
  assert.ok(needed({ x: 0, y: 0, zoom: 1 }, 800, 800).every(k => !k.includes('-')))
  assert.equal(fit([project(5, 50)], 300, 200).zoom, 16.5)
  assert.ok(Number.isFinite(project(180, 90).y))
})
