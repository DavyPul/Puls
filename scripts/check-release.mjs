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
  ['docs/screenshots/activities.jpg', '57207e0d0cb85f795fbd77c3ae9d1655de38faccf3ca78fa22bd84382c57327d'],
  ['docs/screenshots/compare.jpg', '5ae60e86498230c00caa93df9b583172b9c9bc92f953efde6fb2b80b7b4aa0bc'],
  ['docs/screenshots/connect-garmin.jpg', 'bea1defcef86e1378b5c14f45d7be48aaeee1c3018c2a6641aa3e1291c2db860'],
  ['docs/screenshots/energy.jpg', '8ded98284948cfb0e12b7ccd17a4aca9ca2678868078ace209fb569f6ad9ef66'],
  ['docs/screenshots/first-run.jpg', 'c713619f0ef0bb51c9bc6399362e45d6cbffd0f115d0dc38a67479b74b2466ee'],
  ['docs/screenshots/goals.jpg', '3820493f4e0df90e1736b1124dd0545ce047a88b2d5c54c3327e5e4364406e99'],
  ['docs/screenshots/monitor.jpg', 'b934f2401b9f4426a69d686a0ea838c14a00afc54f885fedf8d3d0c09c3398fc'],
  ['docs/screenshots/patterns.jpg', '56cfedee5a9494607fa3991f436422f59d228a3900950a1c9adaab6a2641242c'],
  ['docs/screenshots/recovery.jpg', 'ddbe3c8af6e016fed3e63b485b9f6a2b84cfa51f65dfdc936dc68bc643594726'],
  ['docs/screenshots/route.jpg', 'e48709ccd6460c8bdf17d410006ef0878b0e4659c5f4396a63dbbe0efa41585b'],
  ['docs/screenshots/settings.jpg', '0fbcb9b3802a67d06f491372e3665df7ea9d64281bde113230b76518e98de151'],
  ['docs/screenshots/sleep.jpg', '7f50ddd751afa467e982f289b5769fe9010ecf21700cf0ea544d92e56bb16bef'],
  ['docs/screenshots/steps-minute.jpg', 'b0043f21d51282531f010227b0b2294125fd66058569424f1ea873df7a284663'],
  ['docs/screenshots/steps.jpg', '92ccd576aedac0f493985c6e0cd593b936e77e43eb3d4c22b66d1eb372cf8341'],
  ['docs/screenshots/today.jpg', '37fb9401e1ca4f07b0c89e1d7ee24c013615507944e9e5cfb093d676c2b36a6a'],
  ['docs/screenshots/training-trends.jpg', '48cfcb6772a21e9a878c85acbdb68f40a5abf4cdafd0c89463419e52c0d1c5c6'],
  ['docs/screenshots/weekly-report.jpg', '957be74abdc5e684311a63fe9bbe57ea8c67daf36ab1f6bf7c5b9ab0f51c9749'],
  ['docs/screenshots/weigh-in.jpg', '211ba07d44156b513b0dd280dd8a7149a768e9d289390597ea6bd5ca4d94a11d'],
  ['docs/screenshots/workout-charts.jpg', '98452f96a57dd127f2164cbb1810768a696e0379de98e66dd109ef0330f633e5'],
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
assert.deepEqual(names,['puls_account','puls_activities','puls_days','puls_garmin_history','puls_garmin_job','puls_preferences','puls_tracks'])
for (const name of names) {
  assert.equal(db.prepare('SELECT count(*) AS n FROM '+name).get().n,0)
  console.log(name, '0 rows')
}
db.close()
console.log('Passed staged-file checks for',files.length,'files. Review the diff and history manually too.')
