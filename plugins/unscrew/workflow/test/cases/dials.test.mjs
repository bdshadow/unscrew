import { allOf, ok, suite } from '../harness/assert.mjs'
import { runCompiledScript } from '../harness/run-workflow.mjs'
import {
  LAUNCH,
  clean,
  crash,
  approvesWithFinding,
  blocks,
  stubGlobals,
  cont,
  launchIsRefused,
  WAITING,
} from '../harness/stubs.mjs'

export const name = 'the three dials'

export default suite({
  'confirmingRounds runs the streak up to the ceiling': async () => {
    const r = await runCompiledScript(
      stubGlobals({ args: { ...LAUNCH, confirmingRounds: 5 }, reviewersSay: { default: { A: clean, B: clean } } })
    )
    ok(r.status === 'approved' && r.confirmingRounds === 5 && r.round === 6)
  },

  'the default of 0 finishes on the first clean full-roster round, confirming nothing': async () => {
    const r = await runCompiledScript(stubGlobals({ args: LAUNCH, reviewersSay: { default: { A: clean, B: clean } } }))
    ok(r.status === 'approved' && r.round === 1)
    ok(r.confirmingRounds === 0 && r.confirmingRoundsActual === 0)
  },

  'confirmingRounds=1 runs one confirming round after the clean one, reporting the count when every reviewer applied':
    async () => {
      const r = await runCompiledScript(
        stubGlobals({ args: { ...LAUNCH, confirmingRounds: 1 }, reviewersSay: { default: { A: clean, B: clean } } })
      )
      ok(r.status === 'approved' && r.round === 2)
      ok(r.confirmingRoundsActual === 1 && !r.approvalFromEarlierRound)
    },

  'a numeric-string confirmingRounds is refused rather than coerced': () =>
    launchIsRefused({ confirmingRounds: '2' }, /`confirmingRounds` must be a whole number/),

  'a blocking round resets the confirming streak, so finishing needs a clean round plus a confirming one after it': async () => {
    const r = await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH, confirmingRounds: 1 },
        reviewersSay: { 2: { A: blocks('M'), B: clean }, default: { A: clean, B: clean } },
        replies: [WAITING, cont],
      })
    )
    ok(r.status === 'approved' && r.round === 4)
  },

  'a no-review crash-skip round preserves the confirming streak rather than discarding earned clean rounds': async () => {
    const r = await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH, confirmingRounds: 1 },
        reviewersSay: { 2: { A: crash, B: clean }, default: { A: clean, B: clean } },
      })
    )
    ok(r.status === 'approved' && r.round === 3)
  },

  'the streak moves without moving the bar': async () => {
    const r = await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH, confirmingRounds: 2 },
        reviewersSay: { 1: { A: approvesWithFinding('N'), B: clean }, default: { A: clean, B: clean } },
        replies: [WAITING, cont],
      })
    )
    ok(r.status === 'approved' && r.confirmingRounds === 2 && r.approvalGuidance === '')
  },

  'and the guidance moves without moving the streak': async () => {
    const r = await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH, approvalGuidance: 'Only block on real breakage.' },
        reviewersSay: { default: { A: clean, B: clean } },
      })
    )
    ok(r.status === 'approved' && r.confirmingRounds === 0 && r.approvalGuidance === 'Only block on real breakage.')
  },

  'approvalGuidance reaches the reviewer prompt verbatim': async () => {
    const probe = { prompts: [] }
    await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH, approvalGuidance: 'Approve unless it is actually broken.' },
        reviewersSay: { default: { A: clean, B: clean } },
        probe,
      })
    )
    ok(allOf(probe.prompts, (p) => p.includes('Approve unless it is actually broken.')))
  },

  'with no approvalGuidance the reviewer is told to decide for itself': async () => {
    const probe = { prompts: [] }
    await runCompiledScript(stubGlobals({ args: LAUNCH, reviewersSay: { default: { A: clean, B: clean } }, probe }))
    ok(allOf(probe.prompts, (p) => p.includes('Nobody has told you when to approve')))
  },

  'confirmingRounds above 5 is rejected at launch': () =>
    launchIsRefused({ confirmingRounds: 9 }, /`confirmingRounds` must be between 0 and 5/),

  'a negative confirmingRounds is rejected at launch': () =>
    launchIsRefused({ confirmingRounds: -1 }, /`confirmingRounds` must be between 0 and 5/),

  'batching below 1 is rejected at launch': () => launchIsRefused({ batching: 0 }, /`batching` must be between 1 and 8/),

  'batching above 8 is rejected at launch': () => launchIsRefused({ batching: 99 }, /`batching` must be between 1 and 8/),

  'a non-integer batching is rejected at launch': () => launchIsRefused({ batching: 2.5 }, /`batching` must be a whole number/),

  'a boolean confirmingRounds is rejected before Number(true) coerces it to the in-range value 1': () =>
    launchIsRefused({ confirmingRounds: true }, /`confirmingRounds` must be a whole number/),

  'a boolean batching is rejected rather than coerced': () =>
    launchIsRefused({ batching: true }, /`batching` must be a whole number/),

  'a single-element-array batching is rejected rather than coerced via Number([3]) to 3': () =>
    launchIsRefused({ batching: [3] }, /`batching` must be a whole number/),

  'a single-element-array confirmingRounds is rejected rather than coerced': () =>
    launchIsRefused({ confirmingRounds: ['2'] }, /`confirmingRounds` must be a whole number/),

  'a falsy non-string approvalGuidance faults rather than coercing to empty': () =>
    launchIsRefused({ approvalGuidance: false }, /`approvalGuidance` must be a non-empty string/),
})
