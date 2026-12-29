import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'

const files = readdirSync('tests').filter(f => f.endsWith('.test.ts') || f.endsWith('.test.mjs')).sort()
if (!files.length) throw Error('Missing test files')
const result = spawnSync(process.execPath, ['--import', 'tsx', '--test', ...files.map(f => 'tests/' + f)], {
  stdio: 'inherit', env: { ...process.env, TZ: 'Europe/Brussels' }
})
if (result.error) throw result.error
process.exitCode = result.status ?? 1
