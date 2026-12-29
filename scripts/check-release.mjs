// Audit the Git index. Run after staging and before a push. Never echo matching bytes.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import assert from 'node:assert/strict'
const git = (...args) => execFileSync('git', args, { maxBuffer: 8_000_000 })
const files = git('ls-files', '--stage', '-z').toString().split('\0').filter(Boolean)
const images = new Map([
  ['public/day-0.webp', '9611e7618c5194a463acdb1492cf27538cac609f0f3cd0264d1bfa370967bf47'],
  ['public/day-1.webp', '88b3a4ed57b62fccbf68211f4f3d3139e1d12fd2e2e751586970eeeb9b5257d7'],
  ['public/day-2.webp', '42744ea31967add0a5a13f1b8e199d9c004446008679369334b5c9ce119cd893'],
  ['public/day-3.webp', '12e495496fe8b95c1c37d92bfe71f965e12fbb7398122de3c3d424a15963d410'],
  ['public/evening-0.webp', 'fb38d3c6b3c98c6ff1e0997d685d064d2e283b2b1e4b2011494f1c9b99e1422d'],
  ['public/evening-1.webp', 'bce5ec60083e4ed688351e7b3f28d9c8cf568d4ceddb566d822c7feb69af5f92'],
  ['public/evening-2.webp', '75241a28df7391cb8dab07a66469dcd059bb676547ec2571d1c5b86bdc3e8051'],
  ['public/evening-3.webp', '1ebbb82b820e3e438ba5403b3492b57d46ba8b88bb712d775caa53e084fa546c'],
  ['docs/screenshots/climbs.jpg', 'f92e0d57695930a12f09bae70c5bb19b2c5b339f1624bc198a5d6c50f24ac02e'],
  ['docs/screenshots/connect.jpg', 'a07da6ef4e78e366ac9ca6e1dc77862ffb6df115211334a01c619140d0ece427'],
  ['docs/screenshots/energy.jpg', '2a1bf64f3bf7775efa499a8fe7a70811ec867024675560abc898036f96724bfd'],
  ['docs/screenshots/night-light.jpg', 'dcec36554376c5b2c9feee9b84f78ea0fb5ed37e382973b10f0a3ebd193c3cb6'],
  ['docs/screenshots/night.jpg', '667235e663f6fa2c68db0620a0e359edca518bcdba9d99e66edfc68bddadfc89'],
  ['docs/screenshots/records.jpg', '3bc564fd34b70861455914aad97e0db8a13841a56c57a4dacbf4e325ef3930d5'],
  ['docs/screenshots/ride.jpg', '8b773d41052d3b8df7ecc42beacddbacc96b40fc2494c12870a34d397652c842'],
  ['docs/screenshots/run.jpg', '97c8292a9b6477dd42b156ef071837131026502f7987227f27bfe365df852778'],
  ['docs/screenshots/settings.jpg', '4231f7c5f060a7f1dffae591d7a277a2292078d8d2cec1eb6decbb31a6fe9a64'],
  ['docs/screenshots/today-light.jpg', '6531eb02536bd433fa90e6bd2a847a6ba2b2a09ce1a546eb47ff173f6a94b2fd'],
  ['docs/screenshots/today.jpg', 'a18cfc0b36edeaaff7ea8991dc379a08e37f203a7cf8115c3281194ae185c8fe'],
  ['docs/screenshots/training.jpg', '9875ffb385bbbf9cdc1ce76920c0da7386767d2c869cb7107f3ebfc52e2f12ac'],
  ['docs/screenshots/trends.jpg', 'a15eab9eae10fdbd119b8e64aab9b48b46ccad20e20c3242b0678b738e8ad51a'],
  ['docs/screenshots/why.jpg', 'c12b5984742019638991e41b6db9cff124ac22eff02be31bd32c5dd2c38bfd42'],
  ['public/cadans-192.png', '7d43659f9618837209421818b297199b2c9220c83c8a369e884aab683e90b10d'],
  ['public/cadans-512.png', 'c72e7c2bf916998d6abfa59f16a57bc8af7129dc50a2ebd054ed721e126c8127'],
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
