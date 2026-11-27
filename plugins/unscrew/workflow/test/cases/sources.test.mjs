import { allOf, noneOf, ok, suite } from '../harness/assert.mjs'
import { ENTRYPOINT, compile, readMeta, readSources } from '../../build.mjs'

export const name = 'source fragments'

const INJECTED_GLOBALS = ['args', 'agent', 'parallel', 'pipeline', 'phase', 'log']
const DECLARATION = /^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)|^(?:const|let|var)\s+([A-Za-z_$][\w$]*)/gm
// A namespace object literal, from its `const X = {` line to the `}` in column 0 that closes it, and the
// members declared one indent inside it — methods and plain properties alike.
const NAMESPACE = /^const ([A-Za-z_$][\w$]*) = \{\n([\s\S]*?)\n\}/gm
const NAMESPACE_MEMBER = /^ {2}(?:async )?([A-Za-z_$][\w$]*)\s*[(:]/gm
// Nothing is stripped before this runs, so `this` is caught inside a template interpolation too. Bare
// `this` as a value is not matched; it is harmless until something reads through it.
const THIS_ACCESS = /\bthis\s*[.[]/

// meta declares a name like any other fragment, so it belongs in every whole-scope check below.
const wholeScope = () => {
  const meta = readMeta()
  return [{ ...meta, body: meta.body.replace(/^export /m, '') }, ...readSources()]
}

const namespacesIn = (body) => [...body.matchAll(NAMESPACE)]

// `ok` prints the case name when no label is given, so evidence is passed only when there is a failure
// to explain — otherwise every passing line would read as the evidence string instead of the intent.
const offenders = (found, why) => (found.length ? `${why}: ${found.join('; ')}` : undefined)

export default suite({
  'allOf/noneOf reject an empty array rather than passing vacuously': () => {
    // Much of the suite rests on this: drop the `arr.length > 0` guard in assert.mjs and both flip true.
    ok(allOf([], () => true) === false && noneOf([], () => false) === false)
  },

  'there are fragments to build from': () => {
    ok(readSources().length > 1)
  },

  'no fragment uses import or export, so the artifact stays a self-contained script': () => {
    const importing = readSources().filter(({ body }) => /^(import|export)\s/m.test(body))
    ok(
      !importing.length,
      offenders(
        importing.map((f) => f.rel),
        'the runtime hands the script no module loader'
      )
    )
  },

  "the meta literal is the script's first statement, which is why it lives outside src/": () => {
    ok(/^export const meta = \{/m.test(readMeta().body))
  },

  'the meta literal is built from literals alone — no concatenation, no template interpolation': () => {
    // The runtime refuses any node in meta that is not a literal, and nothing fails until a real run.
    ok(!/[`+]/.test(readMeta().body.replace(/^\/\/.*$/gm, '')))
  },

  'no top-level name is declared in two fragments, and none shadows an injected workflow global': () => {
    const declaredIn = new Map()
    const duplicates = []
    const shadows = []
    for (const { rel, body } of wholeScope()) {
      for (const m of body.matchAll(DECLARATION)) {
        const declared = m[1] || m[2]
        if (INJECTED_GLOBALS.includes(declared)) shadows.push(`${rel}: ${declared}`)
        if (declaredIn.has(declared)) duplicates.push(`${declared} (${declaredIn.get(declared)} + ${rel})`)
        else declaredIn.set(declared, rel)
      }
    }
    ok(!duplicates.length, offenders(duplicates, 'one flat scope, so a name declared twice is a SyntaxError'))
    ok(!shadows.length, offenders(shadows, "a name matching an injected global silently replaces the runtime's"))
  },

  'no namespace object declares a member twice, where the collision would be silent': () => {
    const twiceInANamespace = []
    for (const { rel, body } of wholeScope()) {
      for (const [, namespace, members] of namespacesIn(body)) {
        const seen = new Set()
        for (const [, member] of members.matchAll(NAMESPACE_MEMBER)) {
          if (seen.has(member)) twiceInANamespace.push(`${rel}: ${namespace}.${member}`)
          seen.add(member)
        }
      }
    }
    ok(!twiceInANamespace.length, offenders(twiceInANamespace, 'the later member replaces the earlier one silently'))
  },

  'no namespace method reads `this`, so any of them can be passed as a detached callback': () => {
    const readingThis = []
    for (const { rel, body } of wholeScope()) {
      for (const [, namespace, members] of namespacesIn(body)) {
        if (THIS_ACCESS.test(members)) readingThis.push(`${rel}: ${namespace}`)
      }
    }
    ok(!readingThis.length, offenders(readingThis, 'passed with no receiver it throws nowhere near the cause'))
  },

  'exactly one fragment defines the entrypoint the build calls': () => {
    const entrypoints = readSources().filter(({ body }) => new RegExp(`^async function ${ENTRYPOINT}\\(`, 'm').test(body))
    ok(entrypoints.length === 1, entrypoints.length === 1 ? undefined : `found ${entrypoints.length}`)
  },

  'the artifact opens with the generated-file header and keeps the meta literal top-level': () => {
    const built = compile(readSources())
    ok(built.startsWith('// GENERATED FILE'))
    ok(/^export const meta = \{/m.test(built.split('\n').find((l) => l.startsWith('export const meta')) || ''))
  },

  'every fragment is marked in the artifact with its path': () => {
    const built = compile(readSources())
    ok(wholeScope().every(({ rel }) => built.includes(`// ---- ${rel} `)))
  },

  'the entrypoint call is the one thing the build appends': () => {
    const sources = readSources()
    const built = compile(sources)
    ok(built.trimEnd().endsWith(`return await ${ENTRYPOINT}()`), 'no fragment carries the call itself')
    ok(built === `${compile(sources, { entrypoint: false })}\nreturn await ${ENTRYPOINT}()\n`, 'and it adds nothing else')
  },
})
