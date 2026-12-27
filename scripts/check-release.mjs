// Audit the Git index. Run after staging and before a push. Never echo matching bytes.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import assert from 'node:assert/strict'
const git = (...args) => execFileSync('git', args, { maxBuffer: 8_000_000 })
const files = git('ls-files', '--stage', '-z').toString().split('\0').filter(Boolean)
const images = new Map([
  ['docs/screenshots/today.jpg', '8d60d7adf78d856348965162681a3541df512aa88266bafb8130ee7d33d188b2'],
  ['docs/screenshots/sleep.jpg', '4760208e9329162ea456554528fb1eea2f49b8ff174bd4614da7c8e468a10d6d'],
  ['docs/screenshots/training-trends.jpg', '42bb707c6a24fffef204a9a65aa6589c32a1d97d03721e3713790381071d09ef'],
  ['docs/screenshots/activities.jpg', '6083b8b164784cbc99d45c395fa3536d18e5ca6272bb6cb541b0942289d6573f'],
  ['docs/screenshots/recovery.jpg', 'd25c6aeb0649c82e47176758037dcd1fd2782876451aeb8e0f38cfd312663c06'],
  ['docs/screenshots/monitor.jpg', '82e213166010339acedb3dbdf2677e8d9511b30e47fb63891a5579a7803db190'],
  ['public/cadans-192.png', '7d43659f9618837209421818b297199b2c9220c83c8a369e884aab683e90b10d'],
  ['public/cadans-512.png', 'c72e7c2bf916998d6abfa59f16a57bc8af7129dc50a2ebd054ed721e126c8127'],
  ['public/morning-watch.webp', '8b189b440705820de1a3e0428e43f6e68ac5ad657f463f3443a28611e3906226'],
  ['public/puls-track.webp', '92758f5f63a1b178aa0d277cc80177c1fdf848c55d5575f41cc6d3e4a7175534'],
  ['public/puls-vallei.webp', 'd0068e07a09fcf6f8957e130600029784c7f75bccc6df2c42e2e5f5dc65af615'],
  ['public/ridge.webp', 'eb574bc86f2ef7ea1cd0fa672e0bdbf28bad4d4ffb7eb7de0e98a54e352fb694'],
])
const db = new DatabaseSync(':memory:')
const errors = []
const sql = []
let manifest = false
for (const item of files) {
  const match = /^(100644|100755) ([0-9a-f]{40,64}) 0\t([^\n\t]+)$/.exec(item)
  if (!match) throw Error('Unsupported index entry or unresolved conflict')
  const [, , id, path] = match
  const body = git('cat-file','blob',id)
  const reject = rule => errors.push(path+' ('+rule+')')
  if (images.has(path)) {
    if (createHash('sha256').update(body).digest('hex') !== images.get(path)) reject('review new image and metadata')
    continue
  }
  if (body.includes(0) || /(^|\/)(\.env|\.dev\.vars|\.wrangler|\.sites-runtime|\.git|node_modules|dist|backups?|exports?|secrets?)(\.|\/|$)|\.(db|sqlite\d*|fit|gpx|tcx|log|har|zip|gz|csv|pdf|key|pem|p12|dump|bak|jpe?g|png|webp)$/i.test(path)) reject('private or generated file')
  const text = body.toString('utf8')
  if (path === '.openai/hosting.json') {
    manifest = true
    assert.deepEqual(JSON.parse(text), { d1:'DB', r2:null }, 'Remove deployment identifiers before publishing')
  } else if (path.startsWith('.openai/')) reject('deployment metadata')
  if (path.endsWith('.json') && !/^(package(-lock)?|components|tsconfig)\.json$|^drizzle\/meta\/(\d+_snapshot|_journal)\.json$|^\.openai\/hosting\.json$/.test(path)) reject('review JSON for exports')
  if (/appgprj_[a-z\d]+|libfile_[a-z\d]+|https?:\/\/[^\s/]+\.chatgpt(-team)?\.site|-----BEGIN [A-Z ]*PRIVATE KEY-----|github_pat_[\w]{12,}|gh[pousr]_[\w]{15,}|\bsk-[\w-]{25,}/i.test(text)) reject('private identifier or credential')
  if (/\b(?:PULS_OWNER|PULS_SEAL|GARMIN_KEY|GARMIN_TOKEN)\s*[:=]\s*['"][^'"]{4,}|\b(?:Bearer|ApiKey)\s+[\w+/=-]{24,}|[?&](?:access_token|token|key)=[a-z\d_-]{8,}/i.test(text)) reject('literal secret')
  if ([...text.matchAll(/[\w.+-]+@([\w.-]+\.[a-z]{2,})\b/gi)].some(m=>!m[1].endsWith('.test'))) reject('review email')
  if (path.endsWith('.sql')) {
    if (!/^drizzle\/\d+_[\w]+\.sql$/.test(path) || /\b(insert|replace|update|delete|attach)\b/i.test(text)) reject('unexpected SQL or data')
    else sql.push(text)
  }
}
assert.ok(manifest && sql.length, 'Missing generic manifest or migrations')
if (errors.length) throw Error(errors.join('\n'))
for (const migration of sql) db.exec(migration)
const names = db.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").all().map(row=>row.name)
assert.deepEqual(names,['puls_account','puls_activities','puls_days','puls_preferences','puls_tracks'])
for (const name of names) {
  assert.equal(db.prepare('SELECT count(*) AS n FROM '+name).get().n,0)
  console.log(name, '0 rows')
}
db.close()
console.log('Passed staged-file checks for',files.length,'files. Review the diff and history manually too.')
