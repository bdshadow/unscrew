import { allOf, noneOf, ok, suite } from '../harness/assert.mjs'
import { runCompiledScript } from '../harness/run-workflow.mjs'
import { LAUNCH, blocks, clean, cont, stubGlobals, skips, stop, WAITING } from '../harness/stubs.mjs'

export const name = 'applicability decided inside the reviewer'

export default suite({
  'no separate applicability or research agent runs': async () => {
    const probe = { agents: [] }
    await runCompiledScript(stubGlobals({ args: LAUNCH, reviewersSay: { default: { A: clean, B: clean } }, probe }))
    ok(noneOf(probe.agents, (a) => a.phase === 'Context needs' || a.phase === 'Research'))
  },

  'exactly one agent per reviewer handles a clean round': async () => {
    const probe = { agents: [] }
    await runCompiledScript(stubGlobals({ args: LAUNCH, reviewersSay: { default: { A: clean, B: clean } }, probe }))
    ok(probe.agents.filter((a) => a.phase === 'Review').length === 2)
  },

  'a not-applicable reviewer is reported not-applicable, not approved': async () => {
    const r = await runCompiledScript(stubGlobals({ args: LAUNCH, reviewersSay: { default: { A: skips, B: clean } } }))
    ok(r.status === 'approved' && r.notApplicableReviewers?.includes('A') && !r.approvedReviewers?.includes('A'))
  },

  'every reviewer being not-applicable is nothing-reviewed, not approved': async () => {
    const r = await runCompiledScript(stubGlobals({ args: LAUNCH, reviewersSay: { default: { A: skips, B: skips } } }))
    ok(r.status === 'nothing-reviewed' && r.notApplicableReviewers?.length === 2)
    ok(/review kind "changes"/.test(r.reason) && /review-kinds\/changes\.json/.test(r.action), JSON.stringify(r))
    ok(/"instructions" in review-kinds\/changes\.json/.test(r.action) && /--instructions/.test(r.action), r.action)
  },

  'with no kind, a round in which no reviewer applies blames the --include selection, not a kind file': async () => {
    const r = await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH, kind: undefined, include: ['A', 'B'] },
        reviewersSay: { default: { A: skips, B: skips } },
      })
    )
    ok(r.status === 'nothing-reviewed' && /--include \[A, B\]/.test(r.reason) && /^relaunch/.test(r.action), JSON.stringify(r))
    ok(!/review kind/.test(r.reason + r.action), JSON.stringify(r))
  },

  'reviewers that all stop applying AFTER an approving round finish on that earlier approval': async () => {
    const r = await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH, confirmingRounds: 1 },
        reviewersSay: { 1: { A: clean, B: clean }, default: { A: skips, B: skips } },
      })
    )
    ok(
      r.status === 'approved',
      'the earlier approving round decides it, rather than the round in which no reviewer applied making it nothing-reviewed'
    )
    ok(r.approvalFromEarlierRound === true, 'and the envelope says the deciding round was the earlier one')
  },

  'a role that did not apply in one round may apply in the next, since the decision is never cached': async () => {
    const probe = { reviewRounds: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('x'), B: skips }, 2: { A: clean, B: blocks('y') }, default: { A: clean, B: clean } },
        replies: [WAITING, cont, cont],
        probe,
      })
    )
    ok(
      probe.reviewRounds.some((x) => x.round === 2 && x.names.includes('B')),
      'B was not-applicable in round 1 but must be asked again in the next round — that answer is never cached'
    )
  },

  'a reviewer with open findings is re-reviewed the next round without any gate in between': async () => {
    const probe = { agents: [], reviewRounds: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('x'), B: clean }, default: { A: clean, B: clean } },
        replies: [WAITING, cont],
        probe,
      })
    )
    ok(probe.reviewRounds.some((x) => x.round === 2 && x.names.includes('A')))
    ok(allOf(probe.agents, (a) => a.phase !== 'Context needs'))
  },

  'the repoint path still runs without a context cache to clear': async () => {
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('x'), B: clean }, default: { A: clean, B: clean } },
        replies: [WAITING, { replyJson: '{"action":"continue","newDefenses":[],"target":"REPOINTED"}' }, stop],
      })
    )
    ok(r.status === 'approved' || r.status === 'stopped')
  },
})
