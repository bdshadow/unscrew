import { allOf, noneOf, ok, suite } from '../harness/assert.mjs'
import { runCompiledScript } from '../harness/run-workflow.mjs'
import { LAUNCH, configRoots, launchIsRefused, stubGlobals } from '../harness/stubs.mjs'

export const name = 'selection: categories, include, ignore and masking'

const NO_KIND = { ...LAUNCH, kind: undefined }

async function ranWith(args, discovery, probe = {}) {
  const r = await runCompiledScript(stubGlobals({ args, discovery, probe }))
  return { r, ran: [...(r.approvedReviewers || [])].sort().join(',') }
}

const coded = (slug) => ({ slug, categories: ['code'] })

export default suite({
  'a kind listing a category runs every member of it': async () => {
    const { ran } = await ranWith(LAUNCH, { project: { enrols: ['code'], specs: [coded('A'), coded('B'), 'C'] } })
    ok(ran === 'A,B', ran)
  },

  'include adds a category and a single slug on top of the kind': async () => {
    const { ran } = await ranWith(
      { ...LAUNCH, include: ['agentic', 'S'] },
      { project: { enrols: ['A'], specs: ['A', { slug: 'X', categories: ['agentic'] }, 'S', 'T'] } }
    )
    ok(ran === 'A,S,X', ran)
  },

  'ignore removes a slug from a category expansion': async () => {
    const { ran } = await ranWith(
      { ...LAUNCH, ignore: ['integration-checker'] },
      { project: { enrols: ['code'], specs: [coded('A'), coded('integration-checker')] } }
    )
    ok(ran === 'A', ran)
  },

  'ignore wins over include': async () => {
    const { ran } = await ranWith(
      { ...LAUNCH, include: ['X'], ignore: ['holds-x'] },
      { project: { enrols: ['A'], specs: ['A', { slug: 'X', categories: ['holds-x'] }] } }
    )
    ok(ran === 'A', ran)
  },

  'with no kind, include alone selects the roster and the prompt names no kind': async () => {
    const probe = { prompts: [] }
    const { ran } = await ranWith(
      { ...NO_KIND, include: ['code'] },
      { project: { description: 'KIND-PROSE', specs: [coded('A'), coded('B')] } },
      probe
    )
    ok(ran === 'A,B', ran)
    ok(noneOf(probe.prompts, (p) => /^Kind:/m.test(p) || p.includes('KIND-PROSE')))
    ok(allOf(probe.prompts, (p) => /^Goal: G\nWhere to find it:$/m.test(p)))
  },

  'with no kind and no include, the refusal points at make-workflow.py list': () =>
    launchIsRefused(NO_KIND, /make-workflow\.py list/),

  'an unknown name in the kind list is refused, naming it': () =>
    launchIsRefused({ discovery: configRoots({ project: { enrols: ['A', 'ghost'] } }) }, /unknown .*ghost/),

  'an unknown name in include is refused, naming it and pointing at make-workflow.py list': () =>
    launchIsRefused({ include: ['ghost'] }, /unknown .*ghost[\s\S]* — [\s\S]*run `make-workflow\.py list`/),

  'an unknown name in ignore is refused, naming it': () => launchIsRefused({ ignore: ['ghost'] }, /unknown .*ghost/),

  'a name that is both a category and a slug is refused': () =>
    launchIsRefused(
      { discovery: configRoots({ project: { specs: [{ slug: 'A', categories: ['B'] }, 'B'] } }) },
      /"B" is both a category and a reviewer slug/
    ),

  'a masked winning file does not run, nor does the copy it shadows': async () => {
    const probe = { prompts: [] }
    const { ran } = await ranWith(
      LAUNCH,
      { plugin: { specs: ['A'] }, project: { specs: [{ slug: 'A', masked: true }, 'B'] } },
      probe
    )
    ok(ran === 'B', ran)
    ok(noneOf(probe.prompts, (p) => p.includes('/reviewers/A.md')))
  },

  'an ignore that removed nothing lets the run proceed and is reported': async () => {
    const probe = { logs: [] }
    const { r, ran } = await ranWith({ ...LAUNCH, ignore: ['C'] }, { project: { specs: ['A', 'B', 'C'] } }, probe)
    ok(ran === 'A,B', ran)
    ok(r.unusedIgnores?.join() === 'C', JSON.stringify(r.unusedIgnores))
    ok(probe.logs.some((l) => /^Ignored but never selected: C\b/.test(l)))
  },

  '* in include with an ignore runs everything but the ignored': async () => {
    const { ran } = await ranWith(
      { ...NO_KIND, include: ['*'], ignore: ['B'] },
      { project: { enrols: [], specs: ['A', 'B', 'C'] } }
    )
    ok(ran === 'A,C', ran)
  },

  'ignoring everything is refused as an empty roster': () => launchIsRefused({ ignore: ['A', 'B'] }, /resolved to no reviewers/),

  'a blank include entry is refused': () => launchIsRefused({ include: [''] }, /`include` entry 1 must be a non-empty string/),
})
