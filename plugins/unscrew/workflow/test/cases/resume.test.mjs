import { noneOf, ok, suite } from '../harness/assert.mjs'
import { runCompiledScript } from '../harness/run-workflow.mjs'
import { LAUNCH, DEFENSES_PATH, defensesRead, clean, blocks, stubGlobals, cont, stop, WAITING } from '../harness/stubs.mjs'

export const name = 'resume'

const resumedFrom = (resume) => ({ ...LAUNCH, resume })

export default suite({
  'a resumed run pings ROUND 8 and still runs the ack probe': async () => {
    const resumePing = { pings: [] }
    await runCompiledScript(
      stubGlobals({
        args: resumedFrom({ fromRound: 8 }),
        reviewersSay: { default: { A: blocks('X'), B: clean } },
        replies: [WAITING, stop],
        probe: resumePing,
      })
    )
    ok(/ROUND 8/.test(resumePing.pings[0]) && /resumed at round 8/.test(resumePing.pings[0]))
  },

  'a resumed run honours the dials it inherits, rather than falling back to the defaults': async () => {
    const r = await runCompiledScript(
      stubGlobals({
        args: { ...resumedFrom({ fromRound: 4 }), confirmingRounds: 1, model: 'fable' },
        reviewersSay: { default: { A: clean, B: clean } },
      })
    )
    ok(r.status === 'approved' && r.confirmingRounds === 1, 'a confirming round was required, not none')
    ok(r.approvalGuidance === '', 'and no approval guidance appeared that the launch never set')
    ok(r.round >= 5, 'picking up after the round that died rather than starting over')
  },

  'resume.openFindingReviewers rechecks just those reviewers first, then a clean full-roster round finishes': async () => {
    const scoped = { reviewRounds: [] }
    const r = await runCompiledScript(
      stubGlobals({
        args: resumedFrom({ fromRound: 5, openFindingReviewers: ['A'] }),
        reviewersSay: { default: { A: clean, B: clean } },
        probe: scoped,
      })
    )
    ok(scoped.reviewRounds[0]?.names.length === 1 && scoped.reviewRounds[0].names[0] === 'A')
    ok(r.status === 'approved' && r.approvedReviewers?.length === 2)
  },

  'the out-of-roster carried-open name runs nothing, only the in-roster one is rechecked first, and the ignored name is reported':
    async () => {
      const shrunk = { reviewRounds: [], logs: [] }
      await runCompiledScript(
        stubGlobals({
          args: resumedFrom({ fromRound: 5, openFindingReviewers: ['A', 'GHOST'] }),
          reviewersSay: { default: { A: clean, B: clean } },
          probe: shrunk,
        })
      )
      ok(shrunk.reviewRounds[0]?.names.length === 1 && shrunk.reviewRounds[0].names[0] === 'A')
      ok(shrunk.logs.some((l) => /ignoring .* not among this run's reviewers/.test(l) && /GHOST/.test(l)))
    },

  'a resumed run sends reviewers to the inherited defenses directory, and re-judges nothing': async () => {
    const carried = { judgePrompts: [], prompts: [], logs: [] }
    const r = await runCompiledScript(
      stubGlobals({
        args: resumedFrom({ fromRound: 4 }),
        reviewersSay: { default: { A: clean, B: clean } },
        probe: carried,
      })
    )
    ok(r.status === 'approved' && !carried.judgePrompts.length)
    ok(carried.prompts.some((p) => p.includes(defensesRead('A'))))
    ok(
      carried.logs.some((l) => l.includes(DEFENSES_PATH)),
      'and says which directory it inherited'
    )
  },

  'an accepted finding title never reaches the ping': async () => {
    const titlePing = { pings: [] }
    const defendSecret = {
      replyJson:
        '{"action":"continue","newDefenses":[{"reviewer":"A","findingTitle":"SECRET_TITLE","finding":"f","defense":"d"}]}',
    }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('SECRET_TITLE'), B: clean }, default: { A: clean, B: clean } },
        replies: [WAITING, defendSecret, cont],
        probe: titlePing,
      })
    )
    ok(noneOf(titlePing.pings, (p) => /SECRET_TITLE/.test(p)))
  },
})
