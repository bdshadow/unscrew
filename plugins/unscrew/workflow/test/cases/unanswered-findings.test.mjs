import { noneOf, ok, suite } from '../harness/assert.mjs'
import { runCompiledScript } from '../harness/run-workflow.mjs'
import { LAUNCH, finding, approvesWithFinding, blocks, clean, stubGlobals, cont, stop, WAITING } from '../harness/stubs.mjs'

export const name = 'findings that accompany an approval'

export default suite({
  'a reviewer that approves while reporting a finding lets the review finish, and the envelope names it for a final read':
    async () => {
      const r = await runCompiledScript(
        stubGlobals({ args: LAUNCH, reviewersSay: { default: { A: approvesWithFinding('SIDE'), B: clean } } })
      )
      const named = (r.unreportedFindings || []).map((f) => f.reviewer)
      ok(r.status === 'approved' && named.includes('A') && !named.includes('B'))
    },
  'a reviewer that drops its objection but keeps reporting lets the review finish rather than holding the run open': async () => {
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: {
          1: { A: { outcome: 'changes-requested', findings: [finding('BLOCK'), finding('SIDE')] }, B: clean },
          default: { A: approvesWithFinding('SIDE'), B: clean },
        },
        replies: [WAITING, cont],
      })
    )
    ok(r.status === 'approved')
  },
  'an approving reviewer waits while others have open findings and returns once they approve; pings say all ran, then some':
    async () => {
      const heldRuns = { reviewRounds: [], pings: [] }
      await runCompiledScript(
        stubGlobals({
          args: LAUNCH,
          reviewersSay: {
            1: { A: approvesWithFinding('L'), B: blocks('BLOCK') },
            2: { A: clean, B: blocks('BLOCK') },
            default: { A: clean, B: clean },
          },
          replies: [WAITING, cont, cont],
          probe: heldRuns,
        })
      )
      const secondRound = heldRuns.reviewRounds.filter((x) => x.round === 2)
      ok(noneOf(secondRound, (x) => x.names.includes('A')) && secondRound.some((x) => x.names.includes('B')))
      ok(heldRuns.reviewRounds.some((x) => x.round === 3 && x.names.includes('A')))
      ok(heldRuns.pings.some((p) => /^REVIEWERS: all \d+ ran/m.test(p)))
      ok(
        heldRuns.pings.some((p) => /^REVIEWERS: \d+ of \d+ ran/m.test(p) && /The other \d+ run again once these approve/.test(p))
      )
    },
  'an open round names the approving reviewer in its headline too, so the caller triages every finding': async () => {
    const heads = { pings: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: approvesWithFinding('SIDE'), B: blocks('BLOCK') }, default: { A: clean, B: clean } },
        replies: [WAITING, stop],
        probe: heads,
      })
    )
    const headline = heads.pings
      .join('\n')
      .split('\n')
      .find((l) => /finding\(s\) from /.test(l))
    ok(
      headline && /\bA\b/.test(headline) && /\bB\b/.test(headline),
      `the approving reviewer is named alongside the blocking one (headline: ${headline})`
    )
  },
  'a reviewer that changes its mind and withholds approval holds the run open until fixed, then lets it finish': async () => {
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: {
          1: { A: approvesWithFinding('T'), B: blocks('OTHER') },
          2: { A: blocks('T'), B: clean },
          default: { A: clean, B: clean },
        },
        replies: [WAITING, cont, cont],
      })
    )
    ok(r.status === 'approved')
  },
})
