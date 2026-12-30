// Run the actual compiled API endpoint against an isolated test service in workerd.
// No external requests or user credentials are used.
import { readFileSync, mkdtempSync, globSync, rmSync, copyFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { strict as assert } from 'node:assert'

const config = JSON.parse(readFileSync('dist/server/wrangler.json', 'utf8'))
// The daily client is a shared chunk because the job also calls Garmin.
const routes = globSync('dist/server/_next/static/route-*.js').filter((path) =>
  readFileSync(path, 'utf8').includes('x-puls-session'),
)
assert.equal(routes.length, 1, 'Expected one compiled Garmin route')
const storage = globSync('dist/server/_next/static/route-*.js').filter((path) =>
  readFileSync(path, 'utf8').includes('puls_account'),
)
assert.equal(storage.length, 1, 'Expected one compiled storage route')
const temp = mkdtempSync(join(tmpdir(), 'cadans-test-'))
try {
  const modules = new Set()
  function stage(path, name) {
    if (modules.has(name)) return
    modules.add(name)
    copyFileSync(path, join(temp, name))
    const source = readFileSync(path, 'utf8')
    for (const [, file] of source.matchAll(/(?:from|import)\s*["']\.\/([a-zA-Z0-9._-]+\.js)["']/g))
      stage(join(dirname(path), file), file)
  }
  stage(routes[0], 'route.js')
  stage(storage[0], 'cloud.js')
  for (const file of ['fixture.js', 'check.js']) copyFileSync(join('tests/worker', file), join(temp, file))
  const date = JSON.stringify(config.compatibility_date)
  const flags = JSON.stringify(config.compatibility_flags)
  writeFileSync(
    join(temp, 'config.capnp'),
    `using Workerd = import "/workerd/workerd.capnp";
const config :Workerd.Config = (
  services = [
   (name = "cadans", worker = (
      compatibilityDate = ${date}, compatibilityFlags = ${flags},
      bindings = [(name = "PULS_SEAL", text = "${Buffer.alloc(32,7).toString('base64')}")],
      modules = [
        (name = "check.js", esModule = embed "check.js"),
        ${[...modules].map(file => '(name = "' + file + '", esModule = embed "' + file + '")').join(',\n        ')}
      ],
      globalOutbound = "garmin-fixture"
    )),
    (name = "garmin-fixture", worker = (
      compatibilityDate = ${date},
      modules = [(name = "fixture.js", esModule = embed "fixture.js")],
      globalOutbound = "garmin-fixture"
    ))
  ]
);`,
  )
  execFileSync('node_modules/.bin/workerd', ['test', join(temp, 'config.capnp')], { stdio: 'inherit' })
} finally {
  rmSync(temp, { recursive: true, force: true })
}
