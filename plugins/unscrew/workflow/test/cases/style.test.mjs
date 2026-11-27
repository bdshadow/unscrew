// The lenient half of the gate; style.mjs documents what "lenient" buys and what CI runs instead.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ok, suite } from '../harness/assert.mjs'
import { checkStyle } from '../../style.mjs'

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

export const name = 'formatting'

export default suite({
  'every js, markdown and python file is formatted': () => {
    ok(checkStyle(), 'every js, markdown and python file is formatted per .prettierrc.json and ruff.toml')
  },

  'the two formatters are configured to the same line width': () => {
    // checkLineWidth polices .py against prettier's printWidth while ruff wraps them by its own
    // line-length, so the two disagreeing means one gate rewrites what the other rejects.
    const printWidth = JSON.parse(fs.readFileSync(path.join(PLUGIN, '.prettierrc.json'), 'utf8')).printWidth
    const ruff = /^\s*line-length\s*=\s*(\d+)/m.exec(fs.readFileSync(path.join(PLUGIN, 'ruff.toml'), 'utf8'))
    ok(!!ruff, 'ruff.toml declares a line-length')
    ok(Number(ruff[1]) === printWidth, `ruff line-length (${ruff[1]}) and prettier printWidth (${printWidth}) must agree`)
  },
})
