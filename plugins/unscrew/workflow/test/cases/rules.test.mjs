import { allOf, noneOf, ok, suite } from '../harness/assert.mjs'
import { runCompiledScript } from '../harness/run-workflow.mjs'
import { LAUNCH, clean, stubGlobals } from '../harness/stubs.mjs'

export const name = 'rule roles'

export default suite({
  'a rule role runs alongside reviewers, gets the rule intro rather than the reviewer one, and is labelled a rule': async () => {
    const ruled = { prompts: [], agents: [] }
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: clean, R: clean } },
        probe: ruled,
        discovery: { project: { enrols: ['A', 'R'], specs: ['A', { slug: 'R', shape: 'rule' }] } },
      })
    )
    ok(r.status === 'approved' && r.approvedReviewers?.includes('R'))
    ok(ruled.prompts.some((p) => /You are a RULE reviewer/.test(p)))
    ok(ruled.agents.some((a) => a.phase === 'Review' && /rule\/R/.test(a.label || '')))
  },

  'a rule runs at the model its file carries': async () => {
    const tiered = { agents: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: clean, R: clean } },
        probe: tiered,
        discovery: { project: { enrols: ['A', 'R'], specs: ['A', { slug: 'R', shape: 'rule', model: 'sonnet' }] } },
      })
    )
    ok(tiered.agents.some((a) => a.phase === 'Review' && /rule\/R/.test(a.label || '') && a.model === 'sonnet'))
  },

  'a batch explains the `(rule)` tag only when it is actually carrying one': async () => {
    // Unattached, "a `rule` role" reads to the reviewer as a role ABOUT rules rather than a tag on
    // the list above it. Reds if the paragraph goes back to being unconditional.
    const withRule = { prompts: [] }
    await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH, batching: 4 },
        reviewersSay: { default: { A: clean, B: clean, R: clean } },
        probe: withRule,
        discovery: { project: { enrols: ['A', 'B', 'R'], specs: ['A', 'B', { slug: 'R', shape: 'rule' }] } },
      })
    )
    const batched = withRule.prompts.filter((p) => /independent review roles at once/.test(p))
    ok(batched.length > 0)
    ok(allOf(batched, (p) => /tagged `\(rule\)` above/.test(p)))

    const noRule = { prompts: [] }
    await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH, batching: 4 },
        reviewersSay: { default: { A: clean, B: clean } },
        probe: noRule,
        discovery: { project: { enrols: ['A', 'B'], specs: ['A', 'B'] } },
      })
    )
    const plain = noRule.prompts.filter((p) => /independent review roles at once/.test(p))
    ok(plain.length > 0)
    ok(noneOf(plain, (p) => /\(rule\)/.test(p)))
  },
})
