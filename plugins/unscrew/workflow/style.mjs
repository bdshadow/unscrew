#!/usr/bin/env node
// Formatting gate: prettier for the JS and the markdown, ruff for the Python.
//
// Nothing is installed for this. `npx prettier@<pin>` and a `ruff` on PATH are used if they can be
// reached, and the check SKIPS LOUDLY if they cannot, so a contributor with no network still runs the
// rest of the suite. CI installs both, so the gate is real there.
//
//   node style.mjs          # check
//   node style.mjs --fix    # rewrite
//   node style.mjs --strict # a tool that cannot be reached is a failure, not a skip (CI uses this)
//   node style.mjs --tools  # print the pins (the CI workflow reads them from here)

import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const PRETTIER_PIN = 'prettier@3.6.2'
const RUFF_PIN = 'ruff==0.14.14'

const FIX_COMMAND = 'node workflow/style.mjs --fix'

const WORKFLOW = path.dirname(fileURLToPath(import.meta.url))
const PLUGIN = path.join(WORKFLOW, '..')

// Prettier expands its own globs; ruff does not, so it is handed directories and finds the .py itself.
// meta.js is named rather than globbed: the generated script sits beside it and must stay out of the set,
// since --fix would rewrite the one file that may never be edited by hand.
const JS = ['meta.js', '*.mjs', 'src/**/*.js', 'test/**/*.mjs']
const PY = ['skills/this/reference', 'workflow/test']
const MD = ['**/*.md']

// ruff wraps every path it prints in escape codes, and honours neither NO_COLOR nor a pipe for them.
const stripAnsi = (s) => (s || '').replace(/\x1b\[[0-9;]*m/g, '').trim()

// Node's own warnings arrive on stderr ahead of the tool's, and reporting one as the cause sends the
// reader after a colour setting instead of the real failure.
const NODE_NOISE = /^\((node:\d+\)|Use `node)/
const firstProblem = (err) => (err || '').split('\n').find((line) => line.trim() && !NODE_NOISE.test(line)) || ''

function run(cmd, argv, cwd) {
  const r = spawnSync(cmd, argv, { cwd, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } })
  return { code: r.status, out: stripAnsi(r.stdout), err: stripAnsi(r.stderr), spawnFailed: !!r.error }
}

function reportGate(label, { ok, unavailable, files, why, fixCommand, fixHint, what = 'file(s) need formatting' }, { strict }) {
  if (unavailable) {
    if (strict) {
      console.error(`STYLE  ${label} could not run (${why}) — refusing to pass a formatting gate that never ran.`)
      return false
    }
    console.warn(`WARNING: ${label} not available (${why}) — skipped. CI runs it; run it yourself before pushing.`)
    return true
  }
  if (ok) {
    console.log(`ok     ${label}`)
    return true
  }
  console.error(`STYLE  ${label} — ${files.length} ${what}:`)
  for (const f of files) console.error(`         ${f}`)
  console.error(fixCommand ? `\nRun:   ${fixCommand}` : `\nFix:   ${fixHint}`)
  return false
}

function runPrettier({ write }, globs, cwd) {
  const argv = ['--yes', PRETTIER_PIN, write ? '--write' : '--list-different', ...globs]
  const r = run('npx', argv, cwd)
  if (r.spawnFailed) return { unavailable: true, why: 'npx not found' }
  const files = r.out.split('\n').filter(Boolean)
  // A tool that could not be fetched exits non-zero with nothing on stdout, which is exactly what
  // "no files differ" looks like — so unavailability is decided on stdout, not the exit code.
  if (r.code !== 0 && !files.length) return { unavailable: true, why: firstProblem(r.err) || `npx exited ${r.code}` }
  return { ok: write || !files.length, files, fixCommand: FIX_COMMAND }
}

function runRuff({ write }) {
  const argv = ['format', ...(write ? [] : ['--check']), ...PY]
  const r = run('ruff', argv, PLUGIN)
  if (r.spawnFailed) return { unavailable: true, why: `no ruff on PATH — pip install ${RUFF_PIN}` }
  // "Would reformat: <path>" per file; anything else on a non-zero exit is a tool problem, not a violation.
  const files = r.out
    .split('\n')
    .filter((l) => l.startsWith('Would reformat:'))
    .map((l) => l.replace('Would reformat:', '').trim())
  if (r.code !== 0 && !files.length) return { unavailable: true, why: firstProblem(r.err) || `ruff exited ${r.code}` }
  return { ok: write || !files.length, files, fixCommand: FIX_COMMAND }
}

function maxLineWidth() {
  return JSON.parse(fs.readFileSync(path.join(PLUGIN, '.prettierrc.json'), 'utf8')).printWidth
}

function sourceFiles() {
  const roots = [
    { dir: path.join(WORKFLOW, 'src'), recurse: true },
    { dir: path.join(WORKFLOW, 'test'), recurse: true },
    { dir: WORKFLOW, recurse: false },
    { dir: path.join(PLUGIN, 'skills', 'this', 'reference'), recurse: true },
  ]
  const files = new Set()
  const walk = (dir, recurse) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name === '__pycache__') continue
      const p = path.join(dir, e.name)
      if (e.isDirectory()) {
        if (recurse) walk(p, recurse)
      } else if (/\.(js|mjs|py)$/.test(e.name) && e.name !== 'unscrew.js') files.add(p)
    }
  }
  for (const { dir, recurse } of roots) walk(dir, recurse)
  return [...files].sort()
}

function checkLineWidth() {
  const max = maxLineWidth()
  const bad = []
  for (const file of sourceFiles()) {
    fs.readFileSync(file, 'utf8')
      .split('\n')
      .forEach((line, i) => {
        if (line.length > max) bad.push(`${path.relative(PLUGIN, file)}:${i + 1} (${line.length} > ${max})`)
      })
  }
  return {
    ok: !bad.length,
    files: bad,
    what: `line(s) over ${max}`,
    fixHint:
      'split them by hand — a string literal breaks into concatenated parts, a comment just wraps. In meta.js, ' +
      'shorten the text instead: the runtime refuses a meta value built from anything but one literal.',
  }
}

export function checkStyle({ fix = false, strict = false } = {}) {
  const results = [
    reportGate('prettier (js)', runPrettier({ write: fix }, JS, WORKFLOW), { strict }),
    reportGate('prettier (markdown)', runPrettier({ write: fix }, MD, PLUGIN), { strict }),
    reportGate('ruff (python)', runRuff({ write: fix }), { strict }),
    reportGate('line width', checkLineWidth(), { strict }),
  ]
  return results.every(Boolean)
}

// realpathSync, not a bare compare: style-test.sh runs a copy from mktemp, whose path goes through a
// symlinked prefix (/var -> /private/var on macOS). Without it that copy never recognises itself as
// the entry point, does nothing, and exits 0 — every case in the shell suite then passes on silence.
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--tools')) {
    console.log(`${PRETTIER_PIN} ${RUFF_PIN}`)
    process.exit(0)
  }
  process.exit(checkStyle({ fix: process.argv.includes('--fix'), strict: process.argv.includes('--strict') }) ? 0 : 1)
}
