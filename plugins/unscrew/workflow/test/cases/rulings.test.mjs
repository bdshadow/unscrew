import { noneOf, ok, suite } from '../harness/assert.mjs'
import { loadDeclaration, runCompiledScript } from '../harness/run-workflow.mjs'
import {
  LAUNCH,
  DEFENSES_PATH,
  defensesRead,
  finding,
  clean,
  blocks,
  stubGlobals,
  cont,
  stop,
  WAITING,
  defending,
  replying,
} from '../harness/stubs.mjs'

export const name = 'ruling'

const defend = defending({ A: 'M' })

const defendBoth = defending({ A: 'MA', B: 'MB' })

const linesMatching = (pings, re) => pings.flatMap((p) => p.split('\n')).filter((l) => re.test(l))

const batchedRoundDefendingBoth = (probe) =>
  stubGlobals({
    args: { ...LAUNCH, batching: 2 },
    reviewersSay: { 1: { A: blocks('MA'), B: blocks('MB') }, default: { A: clean, B: clean } },
    replies: [WAITING, defendBoth, cont],
    probe,
  })

const Run = await loadDeclaration('Run')

export default suite({
  'takeNewDefenses empties the queue, not just reads it': () => {
    // Leave the queue full and an accepted defense counts as progress every round, so a permanently
    // crashing roster never bails — it spins.
    const run = { newDefenses: [{ reviewer: 'A', findingTitle: 'M' }] }
    const taken = Run.takeNewDefenses(run)
    ok(taken.length === 1, 'the caller gets what was queued')
    ok(run.newDefenses.length === 0, 'and the queue is left empty, so the next round re-judges nothing')
  },

  'an accepted defense lets the run carry on to review': async () => {
    const adj = { prompts: [] }
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('M'), B: clean }, default: { A: clean, B: clean } },
        replies: [WAITING, defend],
        probe: adj,
      })
    )
    ok(r.status === 'approved')
    ok(
      adj.prompts.some((p) => p.includes(defensesRead('A'))),
      'a reviewer is sent to its own defenses directory to read what it has already conceded'
    )
    ok(
      noneOf(adj.prompts, (p) => /defense A sent/.test(p)),
      "and the caller's own words never come back — the concession lives in the file the judge wrote"
    )
  },

  'a rejected defense pings the caller saying so': async () => {
    const rej = { pings: [], reviewRounds: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('M'), B: clean }, default: { A: clean, B: clean } },
        replies: [WAITING, defend, cont],
        probe: rej,
        faults: { rejectEveryDefense: true },
      })
    )
    ok(rej.pings.some((p) => /REJECTED/.test(p)))
    ok(!rej.reviewRounds.some((c) => c.round === 2), 'a rejected defense gates the round: no review runs')
  },

  'a crashed judge is reported rather than silently losing the defense': async () => {
    const advCrash = { pings: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('M'), B: clean }, default: { A: clean, B: clean } },
        replies: [WAITING, defend, cont],
        probe: advCrash,
        faults: { judgeCrashes: true },
      })
    )
    ok(advCrash.pings.some((p) => /JUDGE CRASHED/.test(p)))
  },

  'a ruling group whose thunk throws is reported crashed, not silently dropped': async () => {
    const thrown = { pings: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('M'), B: clean }, default: { A: clean, B: clean } },
        replies: [WAITING, defend, cont],
        probe: thrown,
        faults: { agentThrowsIn: 'Check defenses' },
      })
    )
    ok(
      thrown.pings.some((p) => /JUDGE CRASHED/.test(p)),
      'the caller is told the defense never got a ruling'
    )
  },

  'a defense with no finding field renders neither an "Original finding:" line nor a literal undefined': async () => {
    const noFinding = { judgePrompts: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('M'), B: clean }, default: { A: clean, B: clean } },
        replies: [
          WAITING,
          { replyJson: '{"action":"continue","newDefenses":[{"reviewer":"A","findingTitle":"M","defense":"d"}]}' },
          cont,
        ],
        probe: noFinding,
      })
    )
    ok(
      noFinding.judgePrompts.length === 1 &&
        !/Original finding:/.test(noFinding.judgePrompts[0]) &&
        !/undefined/.test(noFinding.judgePrompts[0])
    )
  },

  'a defense re-sent for an already-accepted finding reaches a fresh judge rather than being filtered out': async () => {
    const resent = { judgePrompts: [], prompts: [] }
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: {
          1: { A: blocks('M'), B: clean },
          2: { A: blocks('M'), B: clean },
          default: { A: clean, B: clean },
        },
        replies: [WAITING, defend, defend, stop],
        probe: resent,
      })
    )
    ok(r.status === 'approved')
    ok(resent.judgePrompts.length === 2, 'the re-sent defense goes to a fresh judge instead of being filtered out')
  },

  'a notice reaches the caller exactly once — carried by its own round, never repeated by a later one': async () => {
    const seen = { pings: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: blocks('M'), B: clean } },
        replies: [WAITING, defend, cont, stop],
        probe: seen,
        faults: { rejectEveryDefense: true },
      })
    )
    ok(seen.pings.length >= 2, 'a later round pinged too, so a repeat would have somewhere to show up')
    ok(seen.pings.filter((p) => /^REJECTED: 1 defense\(s\), from A/m.test(p)).length === 1)
  },

  'two reviewers whose defenses are rejected in one round make a single line naming both': async () => {
    const many = { pings: [] }
    await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH, batching: 2 },
        reviewersSay: { 1: { A: blocks('MA'), B: blocks('MB') }, default: { A: clean, B: clean } },
        replies: [WAITING, defendBoth, stop],
        probe: many,
        faults: { rejectEveryDefense: true },
      })
    )
    const rejectLines = linesMatching(many.pings, /^REJECTED: /)
    ok(rejectLines.length === 1, `one line for the whole batch, not one per defense (got ${rejectLines.length})`)
    ok(rejectLines.some((l) => /^REJECTED: 2 defense\(s\), from A, B\./.test(l)))
  },

  'two roles defended in the same round are judged by one agent, not an agent each': async () => {
    const probe = { judgePrompts: [] }
    const r = await runCompiledScript(batchedRoundDefendingBoth(probe))
    ok(r.status === 'approved')
    ok(probe.judgePrompts.length === 1, 'one judge ran')
    ok(
      /### Role: A/.test(probe.judgePrompts[0]) && /### Role: B/.test(probe.judgePrompts[0]),
      'and it carried both roles as sections of its one prompt'
    )
  },

  'a batched reviewer is sent to one defenses directory per role, each under its own slug': async () => {
    const probe = { prompts: [] }
    await runCompiledScript(batchedRoundDefendingBoth(probe))
    const feed = probe.prompts.find((p) => p.includes(defensesRead('A'))) || ''
    ok(feed.includes(defensesRead('A')), "A's directory is named")
    ok(feed.includes(defensesRead('B')), "and B's, in the same prompt")
    ok(
      noneOf([feed], (p) => new RegExp(`${DEFENSES_PATH}/(A/B|B/A)`).test(p)),
      'and neither slug is nested inside the other'
    )
  },

  'rejecting B while accepting A in one batched agent gates only B, attributed to the right reviewer': async () => {
    const mixed = { pings: [] }
    await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH, batching: 2 },
        reviewersSay: { 1: { A: blocks('MA'), B: blocks('MB') }, default: { A: clean, B: clean } },
        replies: [WAITING, defendBoth, stop],
        probe: mixed,
        faults: { rejectDefensesFrom: ['B'] },
      })
    )
    ok(mixed.pings.some((p) => /REJECTED: 1 defense\(s\), from B/.test(p)))
  },

  'one reviewer defending two findings renders both under a single ### Role, numbered #### 1./#### 2.': async () => {
    const twoFindings = { judgePrompts: [], pings: [] }
    const defendXY = replying({
      newDefenses: [
        { reviewer: 'A', findingTitle: 'X', finding: 'the X finding', defense: 'the X defense' },
        { reviewer: 'A', findingTitle: 'Y', finding: 'the Y finding', defense: 'the Y defense' },
      ],
    })
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: {
          1: { A: { outcome: 'changes-requested', findings: [finding('X'), finding('Y')] }, B: clean },
          default: { A: clean, B: clean },
        },
        replies: [WAITING, defendXY, stop],
        probe: twoFindings,
        faults: { rejectDefensesFor: ['Y'] },
      })
    )
    ok(twoFindings.judgePrompts.some((p) => /### Role: A[\s\S]*#### 1\. X[\s\S]*#### 2\. Y/.test(p)))
    ok(
      twoFindings.pings.some((p) => /REJECTED: 1 defense\(s\), from A/.test(p)),
      'a mixed accept-X/reject-Y ruling gates only Y, banking X — per-key attribution holds when both keys share a reviewer'
    )
  },
})
