import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { ok } from '../harness/assert.mjs'
import { REVIEWER_PLUGINS, scanRoots } from '../harness/make-workflow.mjs'
import { loadDeclaration } from '../harness/run-workflow.mjs'

export const name = 'roster fixture: what every review kind resolves to'

const FIXTURE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'roster-fixture.json')

export default async function () {
  const resolveRoster = await loadDeclaration('resolveRoster')
  const fixture = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'))
  const roots = scanRoots(REVIEWER_PLUGINS)
  const planningOnly = scanRoots(REVIEWER_PLUGINS.filter((root) => root.endsWith('unscrew-planning')))
  let checked = 0
  for (const [entry, expected] of Object.entries(fixture)) {
    // `a+b` is kind `a` with `include: ['b']`; `a@planning-only` resolves with the planning plugin alone.
    const [kind, ...include] = entry.split('@')[0].split('+')
    const actual = resolveRoster(entry.endsWith('@planning-only') ? planningOnly : roots, { kind, include })
      .items.map((item) => item.name)
      .sort()
    ok(expected.length > 0, `${entry} is frozen with reviewers`)
    ok(JSON.stringify(actual) === JSON.stringify(expected), `${entry} drifted: expected ${expected}, got ${actual}`)
    checked++
  }
  ok(checked > 0, 'the fixture holds entries')
}
