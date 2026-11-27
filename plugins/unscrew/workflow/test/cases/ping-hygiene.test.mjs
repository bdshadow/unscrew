import { allOf, noneOf, ok, suite } from '../harness/assert.mjs'
import { runCompiledScript } from '../harness/run-workflow.mjs'
import { LAUNCH, finding, blocks, clean, stubGlobals, cont, stop, WAITING } from '../harness/stubs.mjs'

export const name = 'ping and envelope hygiene'

export default suite({
  'neither the round ping nor the envelope carries finding text': async () => {
    const secret = { pings: [] }
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: {
          1: {
            A: { outcome: 'changes-requested', findings: [finding('SECRET_TITLE')] },
            B: { outcome: 'approved', findings: [finding('SECRET_SIDE')] },
          },
          default: { A: clean, B: clean },
        },
        replies: [WAITING, cont],
        probe: secret,
      })
    )
    ok(noneOf(secret.pings, (p) => /SECRET_TITLE|SECRET_SIDE|\bD\b/.test(p)))
    ok(!/SECRET_TITLE/.test(JSON.stringify(r)))
  },
  'the round ping carries only what changes per round — the standing instructions stay in the skill': async () => {
    // Reds if the reply shape or the optional-field catalogue creeps back into the ping. Both are in
    // the `unscrew:this` skill, which the caller reads once; repeating them costs context every round.
    const terse = { pings: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('X'), B: clean }, default: { A: clean, B: clean } },
        replies: [WAITING, cont],
        probe: terse,
      })
    )
    ok(terse.pings.length > 0)
    ok(noneOf(terse.pings, (p) => /^Reply shape:|^Optional reply fields|newDefenses|runAllReviewers|changeSummary/m.test(p)))
    // A resume reads the run's own artifacts, so no recovery shape belongs in a ping.
    ok(noneOf(terse.pings, (p) => /"resume"\s*:/.test(p)))
    ok(
      allOf(terse.pings, (p) => /read-journal\.py/.test(p)),
      'the parser pointer stays'
    )
    ok(
      allOf(terse.pings, (p) => /ROUND \d+/.test(p)),
      'and so does the round number, the one thing that changes per round'
    )
  },

  'the rejected and crashed-judge notices both fire, each carrying the reviewer name but never the finding title': async () => {
    // Both builders extract only the reviewer via reviewerNameList; reds if either interpolates
    // findingTitle (auto-mode's classifier fails the run on a quoted finding).
    const notices = { pings: [] }
    const defendingSecret = (title) => ({
      replyJson: `{"action":"continue","newDefenses":[{"reviewer":"A","findingTitle":"${title}","finding":"f","defense":"d"}]}`,
    })
    const roundOfSecret = (title, faults) =>
      stubGlobals({
        args: LAUNCH,
        reviewersSay: {
          1: { A: { outcome: 'changes-requested', findings: [finding(title)] }, B: clean },
          default: { A: clean, B: clean },
        },
        replies: [WAITING, defendingSecret(title), stop],
        probe: notices,
        faults,
      })
    await runCompiledScript(roundOfSecret('SECRET_R', { rejectEveryDefense: true }))
    await runCompiledScript(roundOfSecret('SECRET_C', { judgeCrashes: true }))
    ok(
      notices.pings.some((p) => /^REJECTED: 1 defense\(s\), from A\./m.test(p)) &&
        notices.pings.some((p) => /^JUDGE CRASHED on 1 defense\(s\), from A\./m.test(p)),
      'each notice names the reviewer it is about'
    )
    ok(noneOf(notices.pings, (p) => /SECRET_R|SECRET_C/.test(p)))
  },
})
