#!/usr/bin/env node
// Behavioural regression suite: node plugins/unscrew/workflow/verify.mjs
//
// Runs every case in test/cases against the compiled script, and refuses to start until that script
// matches the sources — otherwise a stale build passes a test of code nobody ships.

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { failureCount, ok } from './test/harness/assert.mjs'
import { matchesSources } from './test/harness/run-workflow.mjs'
import { schemaViolations } from './test/harness/schema-check.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))

ok(matchesSources, 'compiled script matches src/')
if (failureCount()) {
  console.error('\nThe committed script does not match the sources. Run `node plugins/unscrew/workflow/build.mjs`.')
  process.exit(1)
}

const caseDir = path.join(HERE, 'test', 'cases')
const found = fs
  .readdirSync(caseDir)
  .filter((f) => f.endsWith('.test.mjs'))
  .sort()
if (!found.length) {
  console.error(`\nNo cases found in ${caseDir} — the suite would report all green having tested nothing.`)
  process.exit(1)
}

const STRUCTURAL = 'sources.test.mjs'
const caseFiles = [...found.filter((f) => f === STRUCTURAL), ...found.filter((f) => f !== STRUCTURAL)]

for (const file of caseFiles) {
  const mod = await import(path.join(caseDir, file))
  const label = mod.name || file
  console.log(`\n---- ${label} ----`)
  try {
    await mod.default()
  } catch (err) {
    ok(false, `${label} threw: ${err && err.message ? err.message : String(err)}`)
  }
}

console.log('')
ok(
  schemaViolations.size === 0,
  `every stub response stays inside its declared schema` +
    `${schemaViolations.size ? ` (stray: ${[...schemaViolations].join(', ')})` : ''}`
)

// Discovered, like the .mjs cases: a suite dropped into test/ runs without being enrolled by hand.
const INTERPRETER = { '.py': 'python3', '.sh': 'sh' }
const outOfProcess = fs
  .readdirSync(path.join(HERE, 'test'))
  .filter((f) => /\.test\.(py|sh)$/.test(f))
  .sort()
if (!outOfProcess.length) {
  console.error(`\nNo python or shell suites found in ${path.join(HERE, 'test')} — they enrol by being there.`)
  process.exit(1)
}
for (const file of outOfProcess) {
  const interpreter = INTERPRETER[path.extname(file)]
  try {
    execFileSync(interpreter, [path.join(HERE, 'test', file)], { stdio: 'pipe' })
    ok(true, file)
  } catch (err) {
    if (err.code === 'ENOENT')
      console.warn(`\nWARNING: ${interpreter} not found — skipped ${file} (the tool itself requires ${interpreter} to run).`)
    else ok(false, `${file} failed:\n${err.stdout || ''}${err.stderr || ''}${err.stdout || err.stderr ? '' : err.message}`)
  }
}

console.log(`\n${failureCount() ? `${failureCount()} FAILURE(S)` : 'all green'}`)
process.exit(failureCount() ? 1 : 0)
