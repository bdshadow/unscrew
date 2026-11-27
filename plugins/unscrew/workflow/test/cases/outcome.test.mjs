import { ok, suite } from '../harness/assert.mjs'
import { runCompiledScript } from '../harness/run-workflow.mjs'
import {
  LAUNCH,
  approvesWithFinding,
  blocks,
  clean,
  cont,
  crash,
  failed,
  stubGlobals,
  skips,
  stop,
  WAITING,
  withProblems,
} from '../harness/stubs.mjs'

export const name = 'the approval outcome'

export default suite({
  'a reviewer that approves while still reporting findings does not block': async () => {
    const r = await runCompiledScript(
      stubGlobals({ args: LAUNCH, reviewersSay: { default: { A: approvesWithFinding('noted'), B: clean } } })
    )
    ok(r.status === 'approved')
  },
  'a reviewer that requests changes blocks and is named as open': async () => {
    const r = await runCompiledScript(
      stubGlobals({ args: LAUNCH, reviewersSay: { default: { A: blocks('real'), B: clean } }, replies: [WAITING, stop] })
    )
    ok(r.status === 'stopped' && r.openReviewers?.includes('A'))
  },
  'a reviewer that returns not-applicable counts as clean rather than open': async () => {
    const r = await runCompiledScript(stubGlobals({ args: LAUNCH, reviewersSay: { default: { A: skips, B: clean } } }))
    ok(r.status === 'approved' && r.notApplicableReviewers?.includes('A'))
  },
  'a finding raised on a round that finished silently is reported, naming the round it came from': async () => {
    const r = await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH, confirmingRounds: 1 },
        reviewersSay: { default: { A: approvesWithFinding('nit'), B: clean } },
        replies: [WAITING],
      })
    )
    ok(r.status === 'approved')
    ok(
      JSON.stringify(r.unreportedFindings) ===
        JSON.stringify([
          { round: 1, reviewer: 'A', count: 1 },
          { round: 2, reviewer: 'A', count: 1 },
        ]),
      `every silent round is reported exactly once (got ${JSON.stringify(r.unreportedFindings)})`
    )
  },
  'a broken streak hands back the findings of the silent rounds it ran, not just the round that broke it': async () => {
    const probe = { pings: [] }
    const r = await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH, confirmingRounds: 1 },
        reviewersSay: {
          1: { A: approvesWithFinding('SILENT-NIT'), B: clean },
          2: { A: blocks('real'), B: clean },
          default: { A: clean, B: clean },
        },
        replies: [WAITING, cont],
        probe,
      })
    )
    ok(r.status === 'approved')
    ok(
      probe.pings.some((p) => /2 finding\(s\) from A, in round\(s\) 1, 2\./.test(p)),
      'the round that finally asks something carries the silent round alongside its own'
    )
    ok(
      !(r.unreportedFindings || []).some((f) => f.round === 1 || f.round === 2),
      'and having been handed over, they do not ride the envelope as well'
    )
  },
  'a ping that never reaches the caller leaves its findings on the envelope rather than spending them': async () => {
    // The queue is emptied by a REPLY, not by composing the message: an unacked ping is one the caller
    // provably never saw, and the envelope is the only thing that still reaches it.
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: blocks('X'), B: approvesWithFinding('SIDE') } },
        replies: [{ outcome: 'unreachable' }],
      })
    )
    ok(r.status === 'not-reachable')
    ok(
      (r.unreportedFindings || []).length === 2,
      `both findings survive the dead handshake (got ${JSON.stringify(r.unreportedFindings)})`
    )
  },
  'a round whose only open reviewers crashed still reports what the reviewers that did answer found': async () => {
    // The round returns early to retry the crashed agents, so it neither finishes nor hands anything back —
    // an approving reviewer's finding has no other way out.
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: crash, B: approvesWithFinding('LOST-NIT') }, default: { A: clean, B: clean } },
        replies: [WAITING],
      })
    )
    ok(r.status === 'approved')
    ok(
      (r.unreportedFindings || []).some((f) => f.round === 1 && f.reviewer === 'B'),
      'the retry round pinged nobody, so its findings ride the envelope'
    )
  },
  'a reviewer that returns failed blocks and is named as open, with no finding to its name': async () => {
    const r = await runCompiledScript(
      stubGlobals({ args: LAUNCH, reviewersSay: { default: { A: failed, B: clean } }, replies: [WAITING, stop] })
    )
    ok(r.status === 'stopped' && r.openReviewers?.includes('A'))
  },
  'a reviewer that returned failed is re-run first next round, and the review finishes once it approves': async () => {
    const probe = { reviewRounds: [] }
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: failed, B: clean }, default: { A: clean, B: clean } },
        replies: [WAITING, cont],
        probe,
      })
    )
    const secondRound = probe.reviewRounds.filter((x) => x.round === 2)
    ok(r.status === 'approved')
    ok(secondRound.length === 2 && secondRound[0].names.join() === 'A', `A runs alone first (got ${JSON.stringify(secondRound)})`)
  },
  'technical problems reported alongside an approval are named on the envelope of a review that asked nothing': async () => {
    const r = await runCompiledScript(
      stubGlobals({ args: LAUNCH, reviewersSay: { default: { A: withProblems(clean, 'NO-NETWORK'), B: clean } } })
    )
    ok(r.status === 'approved')
    ok(
      JSON.stringify(r.unreportedFindings) ===
        JSON.stringify([{ round: 1, reviewer: 'A', count: 0, hasTechnicalProblems: true }]),
      `the reviewer is named, its text is not carried (got ${JSON.stringify(r.unreportedFindings)})`
    )
  },
  'technical problems reported alongside not-applicable are named too': async () => {
    const r = await runCompiledScript(
      stubGlobals({ args: LAUNCH, reviewersSay: { default: { A: withProblems(skips, 'NO-NETWORK'), B: clean } } })
    )
    ok(r.status === 'approved' && r.notApplicableReviewers?.includes('A'))
    ok(
      (r.unreportedFindings || []).some((f) => f.reviewer === 'A' && f.hasTechnicalProblems),
      `got ${JSON.stringify(r.unreportedFindings)}`
    )
  },
  'a round ping names the reviewers that reported technical problems, apart from the findings count': async () => {
    const probe = { pings: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: withProblems(clean, 'NO-NETWORK'), B: blocks('X') } },
        replies: [WAITING, stop],
        probe,
      })
    )
    const ping = probe.pings.join('\n')
    ok(/^TECHNICAL PROBLEMS: reported by A, in round\(s\) 1\./m.test(ping), `the pointer line is there (got ${ping})`)
    ok(/^FINDINGS: 1 finding\(s\) from B, in round\(s\) 1\./m.test(ping), 'and the findings line counts only findings')
    ok(!/NO-NETWORK/.test(ping), 'the text itself stays in the journal')
  },
})
