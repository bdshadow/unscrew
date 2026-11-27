import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
export const GENERATOR = path.join(PLUGIN, 'skills', 'this', 'reference', 'make-workflow.py')
export const REVIEWER_PLUGINS = ['unscrew-opinionated-reviewers', 'unscrew-planning'].map((name) => path.join(PLUGIN, '..', name))

// Runs a Python `body` with the generator's globals in `gen` and `args` in sys.argv[2:]; returns its stdout.
export const inGenerator = (body, args = [], options = {}) =>
  execFileSync('python3', ['-c', `import json, runpy, sys\ngen = runpy.run_path(sys.argv[1])\n${body}`, GENERATOR, ...args], {
    encoding: 'utf8',
    ...options,
  })

const SCAN = `
from types import SimpleNamespace
opts = SimpleNamespace(plugin_root=sys.argv[2:], user_root=None, project_root=None)
print(json.dumps(gen["scan_roots"](opts)))
`

export const scanRoots = (pluginRoots) => JSON.parse(inGenerator(SCAN, pluginRoots))
