import fs from 'node:fs'
import path from 'node:path'

import { ok } from '../harness/assert.mjs'
import { REVIEWER_PLUGINS, scanRoots } from '../harness/make-workflow.mjs'
import { loadDeclaration } from '../harness/run-workflow.mjs'

export const name = 'review kind spec sync'

const KIND_DIRS = REVIEWER_PLUGINS.map((root) => path.join(root, 'review-kinds'))

export default async function () {
  const parseKind = await loadDeclaration('parseKind')
  const resolveRoster = await loadDeclaration('resolveRoster')
  const roots = scanRoots(REVIEWER_PLUGINS)

  const kinds = KIND_DIRS.flatMap((dir) =>
    fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => path.join(dir, f))
  )
  ok(kinds.length > 0, 'there are review-kinds to check')

  const missing = []
  const malformed = []
  let checked = 0
  for (const file of kinds) {
    const parsed = parseKind(fs.readFileSync(file, 'utf8'))
    if (parsed.error) malformed.push(`${file}: ${parsed.error}`)
    if (!parsed.description) malformed.push(`${file}: no non-empty "description"`)
    if (!parsed.reviewers.length) malformed.push(`${file}: no non-empty "reviewers"`)
    checked += parsed.reviewers.length
    const { unknownNames } = resolveRoster(roots, { kind: path.basename(file, '.json') })
    missing.push(...unknownNames.map((unknown) => `${file}: ${unknown}`))
  }
  ok(checked > 0, 'the kinds actually yielded reviewer names to check')
  ok(
    malformed.length === 0,
    `every shipped kind parses and carries the required fields (faults: ${malformed.join('; ') || 'none'})`
  )
  ok(missing.length === 0, `every listed name is a reviewer or a category (unresolved: ${missing.join(', ') || 'none'})`)
}
