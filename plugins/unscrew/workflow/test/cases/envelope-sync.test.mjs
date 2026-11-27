// Structural check: the skill reads reference/envelope/<status>.md keyed by the envelope's `status`
// string, so every status the code emits must have a doc and vice versa. Same drift class as
// phase-sync.test.mjs. no-envelope.md documents the bare task-failure (no envelope at all), which
// carries no status literal, so it is excluded from the equality.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { ok } from '../harness/assert.mjs'
import { readSources } from '../../build.mjs'

export const name = 'envelope status docs sync'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ENVELOPE_DIR = path.join(HERE, '..', '..', '..', 'skills', 'this', 'reference', 'envelope')

export default async function () {
  const statuses = new Set()
  for (const { body } of readSources()) {
    for (const m of body.matchAll(/Envelope\.of\(run,\s*'([a-z-]+)'/g)) statuses.add(m[1])
  }
  ok(statuses.size >= 5, `found the emitted envelope statuses (${[...statuses].sort().join(', ')})`)

  const docs = new Set(
    fs
      .readdirSync(ENVELOPE_DIR)
      .filter((f) => f.endsWith('.md'))
      .map((f) => f.replace(/\.md$/, ''))
      .filter((s) => s !== 'no-envelope')
  )
  const missingDoc = [...statuses].filter((s) => !docs.has(s))
  const extraDoc = [...docs].filter((s) => !statuses.has(s))
  ok(
    missingDoc.length === 0,
    `every emitted status has a reference/envelope/<status>.md (missing: ${missingDoc.join(', ') || 'none'})`
  )
  ok(
    extraDoc.length === 0,
    `every reference/envelope/*.md besides no-envelope is an emitted status (extra: ${extraDoc.join(', ') || 'none'})`
  )
}
