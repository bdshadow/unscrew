import fs from 'node:fs'
import { OUT_FILE, compile, readSources } from '../../build.mjs'

const committed = fs.existsSync(OUT_FILE) ? fs.readFileSync(OUT_FILE, 'utf8') : null

export const matchesSources = committed === compile()

// `new Function` builds a function body, not a module, so the one export the script carries has to
// become a plain declaration.
const asRunnable = (script) => script.replace(/^export const meta/m, 'const meta')

export const SRC = committed || ''

// The Workflow runtime makes Date.now(), new Date() and Math.random() throw, so the harness has to
// as well — otherwise a source using one passes here and dies on a real run.
const banned = (what) => () => {
  throw new Error(`${what} is not available in the workflow runtime`)
}
const DateStub = new Proxy(Date, {
  apply: banned('Date()'),
  construct: (target, argv) => (argv.length ? Reflect.construct(target, argv) : banned('new Date()')()),
  get: (target, key) => (key === 'now' ? banned('Date.now()') : Reflect.get(target, key)),
})
const MathStub = new Proxy(Math, {
  get: (target, key) => (key === 'random' ? banned('Math.random()') : Reflect.get(target, key)),
})

export async function loadDeclaration(name) {
  return await runCompiledScript({}, `${compile(readSources(), { entrypoint: false })}\nreturn ${name}`)
}

export async function runCompiledScript(globals, script = SRC) {
  const names = [...Object.keys(globals), 'Date', 'Math']
  const values = [...Object.values(globals), DateStub, MathStub]
  return new Function(...names, `return(async()=>{\n${asRunnable(script)}\n})()`)(...values)
}
