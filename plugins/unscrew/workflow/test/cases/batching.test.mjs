import { allOf, ok, suite } from '../harness/assert.mjs'
import { runCompiledScript } from '../harness/run-workflow.mjs'
import { LAUNCH, clean, approvesWithFinding, stubGlobals, cont, WAITING } from '../harness/stubs.mjs'

export const name = 'batching: several roles per agent'

export default suite({
  'one review agent carries both roles': async () => {
    const batch = { reviewRounds: [] }
    const r = await runCompiledScript(
      stubGlobals({ args: { ...LAUNCH, batching: 6 }, reviewersSay: { default: { A: clean, B: clean } }, probe: batch })
    )
    ok(r.status === 'approved' && batch.reviewRounds.length === 1 && batch.reviewRounds[0].names.length === 2)
  },
  'the default of 1 is one review agent per role': async () => {
    const single = { reviewRounds: [] }
    await runCompiledScript(stubGlobals({ args: LAUNCH, reviewersSay: { default: { A: clean, B: clean } }, probe: single }))
    ok(single.reviewRounds.length === 2 && single.reviewRounds.every((c) => c.names.length === 1))
  },
  'batching does not move the bar with it': async () => {
    const r = await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH, batching: 6 },
        reviewersSay: { 1: { A: approvesWithFinding('N'), B: clean }, default: { A: clean, B: clean } },
        replies: [WAITING, cont],
      })
    )
    ok(r.status === 'approved' && r.approvalGuidance === '')
  },
  'a batch attempt missing one role is completed by the retry, not written off as a crash': async () => {
    const partial = { pings: [] }
    const r = await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH, batching: 6 },
        reviewersSay: { default: { A: clean, B: clean } },
        probe: partial,
        faults: { verdictMissingOnFirstAttempt: 'B' },
      })
    )
    ok(r.status === 'approved' && r.approvedReviewers?.includes('B'))
  },
  'a roster longer than one batch is split into several, and every role lands in one of them': async () => {
    const many = Array.from({ length: 8 }, (_, i) => `R${i}`)
    const manyRoots = { project: { enrols: many, specs: many } }
    const chunked = { reviewRounds: [] }
    await runCompiledScript(
      stubGlobals({ args: { ...LAUNCH, batching: 6 }, reviewersSay: { default: {} }, probe: chunked, discovery: manyRoots })
    )
    ok(chunked.reviewRounds.length === 2)
    ok(chunked.reviewRounds.flatMap((c) => c.names).length === 8)
  },
  'the number passed is the batch size itself, not a flag selecting some fixed one': async () => {
    const many = Array.from({ length: 8 }, (_, i) => `R${i}`)
    const manyRoots = { project: { enrols: many, specs: many } }
    const chunkedBy2 = { reviewRounds: [] }
    await runCompiledScript(
      stubGlobals({ args: { ...LAUNCH, batching: 2 }, reviewersSay: { default: {} }, probe: chunkedBy2, discovery: manyRoots })
    )
    ok(chunkedBy2.reviewRounds.length === 4 && allOf(chunkedBy2.reviewRounds, (c) => c.names.length === 2))
  },
})
