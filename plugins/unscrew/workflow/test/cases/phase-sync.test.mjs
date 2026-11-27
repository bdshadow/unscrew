// Structural check: phase titles emitted by phase()/agent({phase}) in src must match meta.phases (meta.js).
// Same drift class as envelope-sync / review-kind-spec-sync.

import { ok } from '../harness/assert.mjs'
import { readMeta, readSources } from '../../build.mjs'

export const name = 'phase titles sync'

export default async function () {
  const emitted = new Set()
  for (const { body } of readSources()) {
    for (const m of body.matchAll(/phase(?:\(|:\s*)'([^']+)'/g)) emitted.add(m[1])
  }
  // A loose floor (below the live count) just proves the regex matched; real drift is caught by the missing/unemitted checks.
  ok(emitted.size >= 3, `found the emitted phase titles (${[...emitted].sort().join(', ')})`)

  const declared = new Set([...readMeta().body.matchAll(/title:\s*'([^']+)'/g)].map((m) => m[1]))
  const missing = [...emitted].filter((p) => !declared.has(p))
  const unemitted = [...declared].filter((p) => !emitted.has(p))
  ok(missing.length === 0, `every emitted phase is a meta.phases title (missing: ${missing.join(', ') || 'none'})`)
  ok(unemitted.length === 0, `every meta.phases title is actually emitted (unemitted: ${unemitted.join(', ') || 'none'})`)
}
