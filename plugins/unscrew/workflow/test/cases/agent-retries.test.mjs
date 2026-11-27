import { noneOf, ok, suite } from '../harness/assert.mjs'
import { runCompiledScript } from '../harness/run-workflow.mjs'
import { LAUNCH, clean, blocks, stubGlobals, WAITING } from '../harness/stubs.mjs'

const defend = {
  replyJson: '{"action":"continue","newDefenses":[{"reviewer":"A","findingTitle":"M","finding":"f","defense":"d"}]}',
}

export const name = 'an agent that fails once'

export default suite({
  'a review agent that returns null once is retried within the round, not turned into a crash that costs a round': async () => {
    // `round === 1` is the half of this assertion that carries the promise: a reviewer recovered by re-running it
    // as a crash would finish in round 2 and still look approved.
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: clean, B: clean } },
        faults: { firstAttemptCrashesIn: ['Review'] },
      })
    )
    ok(r.status === 'approved' && r.round === 1 && r.approvedReviewers?.length === 2)
  },
  'a judge that fails once is retried in place and accepts the defense, not surfaced as a crash': async () => {
    const adjRetry = { pings: [] }
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('M'), B: clean }, default: { A: clean, B: clean } },
        replies: [WAITING, defend],
        probe: adjRetry,
        faults: { firstAttemptCrashesIn: ['Check defenses'] },
      })
    )
    ok(r.status === 'approved' && noneOf(adjRetry.pings, (p) => /JUDGE CRASHED/.test(p)))
  },
})
