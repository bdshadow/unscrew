// Structural check: every word wait-for-reply.sh can print as its first line must be a word the relay
// prompt tells the agent what to do with, and vice versa. Same drift class as envelope-sync / phase-sync.
// The two sides are a shell script and a JS prompt, so neither can derive the list from the other — a
// rename on either side leaves both suites green and only shows up in a live run.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ok, suite } from '../harness/assert.mjs'
import { SRC } from '../harness/run-workflow.mjs'

const WORKFLOW = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export const name = 'relay vocabulary sync'

export default suite({
  'the words the wait script prints are exactly the words the relay prompt explains': () => {
    const script = fs.readFileSync(path.join(WORKFLOW, 'relay', 'wait-for-reply.sh'), 'utf8')
    const printed = [...script.matchAll(/^\s*echo ([A-Z][A-Z-]+)\s*$/gm)].map((m) => m[1])
    ok(printed.length >= 6, `the wait script must print verdicts to check (found ${printed.length})`)

    // The prompt lists them one per line as `  WORD  — what to do`; that layout IS the agent's instruction table.
    const explained = [...SRC.matchAll(/^\s*`\s{2}([A-Z][A-Z-]+)\s+—/gm)].map((m) => m[1])
    ok(explained.length >= 6, `the relay prompt must explain each verdict (found ${explained.length})`)

    const missing = [...new Set(printed)].filter((w) => !explained.includes(w)).sort()
    const stale = [...new Set(explained)].filter((w) => !printed.includes(w)).sort()
    ok(
      !missing.length,
      `every verdict the wait script prints is explained to the relay${missing.length ? ` (missing: ${missing.join(', ')})` : ''}`
    )
    ok(
      !stale.length,
      `the relay prompt explains no verdict the script cannot print${stale.length ? ` (stale: ${stale.join(', ')})` : ''}`
    )
  },
})
