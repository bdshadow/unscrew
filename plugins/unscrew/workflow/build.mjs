#!/usr/bin/env node
// Concatenates meta.js and src/**/*.js into the self-contained script the Workflow tool runs.
//
//   node build.mjs           build unscrew.js from src/
//   node build.mjs --check   verify the committed script matches the sources (exit 1 on drift)
//
// This only builds. What a source file is allowed to contain is asserted by the suite, in test/cases/sources.test.mjs.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const SRC_DIR = path.join(HERE, 'src')

export const OUT_FILE = path.join(HERE, 'unscrew.js')
// meta.js must be the script's first statement (the runtime requires the meta literal there), so it sits outside src/ where
// position is free.
export const META_FILE = path.join(HERE, 'meta.js')
export const ENTRYPOINT = 'main'

const HEADER = [
  '// GENERATED FILE — do not edit.',
  '//',
  '// Built from workflow/meta.js and workflow/src/ by workflow/build.mjs. Edit a source and rebuild;',
  '// an edit made here is lost at the next build, and `build.mjs --check` and verify.mjs fail on it.',
].join('\n')

const SEPARATOR_WIDTH = 112

function separator(rel) {
  const head = `// ---- ${rel} `
  return head + '-'.repeat(Math.max(4, SEPARATOR_WIDTH - head.length))
}

function jsFilesUnder(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return jsFilesUnder(full)
    return entry.name.endsWith('.js') ? [full] : []
  })
}

export function readSources() {
  return jsFilesUnder(SRC_DIR)
    .map((full) => path.relative(SRC_DIR, full))
    .sort()
    .map((rel) => ({ rel, body: fs.readFileSync(path.join(SRC_DIR, rel), 'utf8') }))
}

export function readMeta() {
  return { rel: path.basename(META_FILE), body: fs.readFileSync(META_FILE, 'utf8') }
}

export function compile(sources = readSources(), { entrypoint = true } = {}) {
  const fragment = ({ rel, body }) => `${separator(rel)}\n\n${body.replace(/\s*$/, '')}`
  const parts = [fragment(readMeta()), ...sources.map(fragment)]
  return [HEADER, ...parts, ...(entrypoint ? [`return await ${ENTRYPOINT}()`] : [])].join('\n\n') + '\n'
}

function reportDrift(body) {
  const current = fs.existsSync(OUT_FILE) ? fs.readFileSync(OUT_FILE, 'utf8') : null
  if (current === body) {
    process.stdout.write(`ok     ${OUT_FILE}\n`)
    return
  }
  process.stderr.write(`DRIFT  ${OUT_FILE}${current === null ? ' (missing)' : ' (differs from src/)'}\n`)
  process.stderr.write('\nThe committed script does not match the sources. Run `node build.mjs`.\n')
  process.exit(1)
}

function writeBuild(body) {
  fs.writeFileSync(OUT_FILE, body)
  process.stdout.write(`built  ${OUT_FILE}  (${body.split('\n').length} lines)\n`)
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const body = compile()
  if (process.argv.includes('--check')) reportDrift(body)
  else writeBuild(body)
}
