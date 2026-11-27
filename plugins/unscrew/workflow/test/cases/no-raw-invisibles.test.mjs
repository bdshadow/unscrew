// Invisible characters are written as escapes wherever the language has them, this file included: a
// guard that tripped itself would need an exemption, and the exemption is what would rot.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ok, suite } from '../harness/assert.mjs'

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const REPO = path.join(PLUGIN, '..', '..')
const SCAN = [PLUGIN, path.join(REPO, 'tests', 'plugins')]
const SKIP = new Set(['__pycache__', 'node_modules', '.git'])
const TEXT = /\.(js|mjs|py|md|json|sh|txt|ya?ml)$/

const RISKY = /[\x00-\x09\x0b-\x1f\x7f\u0085\u00A0\u1680\u2000-\u200F\u2028-\u202F\u205F\u2060-\u206F\u3000\uFEFF\uFFF9-\uFFFB]/

function walk(dir, out = []) {
  let entries
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return out
  }
  for (const entry of entries) {
    if (SKIP.has(entry.name)) continue
    const p = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(p, out)
    else if (TEXT.test(entry.name)) out.push(p)
  }
  return out
}

const codePoint = (ch) => `U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`

export const name = 'no raw invisible characters in shipped files'

export default suite({
  'every shipped text file writes invisible characters as escapes rather than raw bytes': () => {
    const files = [...new Set(SCAN.flatMap((dir) => walk(dir)))]
    ok(files.length > 20, `expected to walk the plugin tree, got ${files.length} file(s)`)
    const bad = []
    for (const file of files) {
      fs.readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          const m = RISKY.exec(line)
          if (m) bad.push(`${path.relative(REPO, file)}:${i + 1} contains ${codePoint(m[0])}`)
        })
    }
    ok(
      !bad.length,
      bad.length ? `raw invisible character(s):\n  ${bad.join('\n  ')}` : 'no raw invisible characters in any shipped file'
    )
  },
})
