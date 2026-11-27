// Reviewers cannot be kept alive across rounds (no agent-continuation API, and parked agents
// deadlock the concurrency cap), so continuity is carried as text into the next round's prompt.
// These cases pin what a reviewer is told, and what a confirming round is deliberately NOT told.

import {
  LAUNCH,
  defensesRead,
  blocks,
  clean,
  cont,
  crash,
  failed,
  replying,
  stubGlobals,
  skips,
  stop,
  WAITING,
} from '../harness/stubs.mjs'
import { allOf, noneOf, ok, suite } from '../harness/assert.mjs'
import { runCompiledScript } from '../harness/run-workflow.mjs'
import { MAX_CARRIED_SUMMARY_CHARS } from '../harness/limits.mjs'

const NOTES = 'read src/foo.js in full; the retry path is the only thing I still doubt'

const noting = (outcome, title, notes) => ({ outcome, findings: title ? [{ title, detail: 'D' }] : [], notes })
const summarising = (text) => replying({ changeSummary: text })

const promptsFor = (probe, name) =>
  probe.reviewPrompts.filter((r) => r.roles.length === 1 && r.roles[0] === name).map((r) => r.prompt)

export const name = 'reviewer continuity across rounds'

export default suite({
  'a reviewer that returned failed is remembered by the notes it wrote on that pass, like any other': async () => {
    const probe = { reviewPrompts: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: {
          1: { A: noting('changes-requested', 'F1', NOTES), B: clean },
          2: { A: { ...failed, notes: 'FAILED-PASS-NOTES' } },
          default: { A: clean, B: clean },
        },
        replies: [WAITING, cont, cont],
        probe,
      })
    )
    const third = promptsFor(probe, 'A')[2]
    ok(third !== undefined && third.includes('FAILED-PASS-NOTES') && !third.includes(NOTES))
  },

  "a reviewer sees its own notes and prior findings next round, and never another reviewer's": async () => {
    const probe = { reviewPrompts: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: noting('changes-requested', 'F1', NOTES), B: clean }, default: { A: clean, B: clean } },
        replies: [WAITING, cont],
        probe,
      })
    )
    const second = promptsFor(probe, 'A')[1]
    ok(second !== undefined && /## Since you last looked/.test(second))
    ok(second.includes(NOTES), "the reviewer's own notes must reach its next prompt verbatim")
    ok(/Findings you raised on that pass: "F1"/.test(second))
    ok(
      noneOf(promptsFor(probe, 'B'), (p) => p.includes(NOTES)),
      "one reviewer's notes must never leak into another's prompt"
    )
  },

  'the block says the role is unchanged, so the reviewer does not tunnel onto the described changes': async () => {
    const probe = { reviewPrompts: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: noting('changes-requested', 'F1', NOTES), B: clean }, default: { A: clean, B: clean } },
        replies: [WAITING, cont],
        probe,
      })
    )
    const second = promptsFor(probe, 'A')[1]
    ok(second !== undefined && /covers the WHOLE target/.test(second) && /NOT a narrowing/.test(second))
  },

  'a change summary reaches a reviewer that sat out the round it was written in': async () => {
    const probe = { reviewPrompts: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('F1'), B: clean }, 2: { A: blocks('F1') }, default: { A: clean, B: clean } },
        replies: [WAITING, summarising('rewrote the retry loop in src/foo.js'), cont],
        probe,
      })
    )
    const bPrompts = promptsFor(probe, 'B')
    ok(bPrompts.length >= 2, 'B must run again once the reviewers with open findings approve')
    ok(bPrompts[bPrompts.length - 1].includes('rewrote the retry loop in src/foo.js'))
  },

  'summaries written while a reviewer sits out all reach it on its next run': async () => {
    const probe = { reviewPrompts: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: {
          1: { A: blocks('F1'), B: clean },
          2: { A: blocks('F1') },
          3: { A: blocks('F1') },
          default: { A: clean, B: clean },
        },
        replies: [WAITING, summarising('first edit'), summarising('second edit'), summarising('third edit'), cont],
        probe,
      })
    )
    const rerun = promptsFor(probe, 'B')[1]
    ok(rerun !== undefined && rerun.includes('first edit') && rerun.includes('second edit') && rerun.includes('third edit'))
  },

  'a reviewer that has run starts the next round with nothing pending': async () => {
    const probe = { reviewPrompts: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('F1'), B: clean }, 2: { A: blocks('F1'), B: clean }, default: { A: clean, B: clean } },
        replies: [WAITING, replying({ changeSummary: 'the consumed edit', runAllReviewers: true }), cont, cont],
        probe,
      })
    )
    const bPrompts = promptsFor(probe, 'B')
    ok(bPrompts.length >= 3, 'B must run in round 2 when all reviewers were asked for, and again in round 3')
    ok(bPrompts[1].includes('the consumed edit'))
    ok(!bPrompts[2].includes('the consumed edit'), 'a summary already shown must not be shown again')
  },

  'a single summary bigger than the whole budget is still delivered': async () => {
    const probe = { reviewPrompts: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('F1'), B: clean }, default: { A: clean, B: clean } },
        replies: [
          WAITING,
          replying({ changeSummary: `LONE-ESSAY ${'x'.repeat(MAX_CARRIED_SUMMARY_CHARS)}`, runAllReviewers: true }),
        ],
        probe,
      })
    )
    const rerun = promptsFor(probe, 'B')[1]
    ok(rerun !== undefined && rerun.includes('LONE-ESSAY'), 'the only summary there is reaches the reviewer')
    ok(!/too long to carry/.test(rerun), 'and nothing is announced as dropped, because nothing was')
  },

  'an over-budget change log drops the OLDEST summaries, keeps the newest, and admits it is incomplete': async () => {
    const probe = { reviewPrompts: [] }
    const essay = `OLD-ESSAY ${'x'.repeat(MAX_CARRIED_SUMMARY_CHARS)}`
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: {
          1: { A: blocks('F1'), B: clean },
          2: { A: blocks('F1') },
          3: { A: blocks('F1'), B: clean },
          default: { A: clean, B: clean },
        },
        replies: [
          WAITING,
          summarising(essay),
          replying({ changeSummary: 'THE-NEWEST-WORD', runAllReviewers: true }),
          summarising('the next one'),
          stop,
        ],
        probe,
      })
    )
    const bPrompts = promptsFor(probe, 'B')
    ok(bPrompts.length >= 3, 'B must run in round 1, again when all reviewers were asked for, and once more after that')
    ok(bPrompts[1].includes('- THE-NEWEST-WORD'), "the author's latest word survives whatever it cost to keep")
    ok(!bPrompts[1].includes('OLD-ESSAY'), 'the summary that blew the budget is the one dropped')
    ok(/1 earlier change summary was too long to carry/.test(bPrompts[1]), 'and the count is stated, worded for one')
    ok(/Re-review the whole target from scratch/.test(bPrompts[1]), 'a reviewer holding a partial log starts over')
    ok(bPrompts[2].includes('- the next one'), 'the pass it just did clears the backlog')
    ok(!/too long to carry/.test(bPrompts[2]), 'so a complete log is not announced as a partial one')
  },

  'a crashed reviewer keeps the continuity it was never shown': async () => {
    const probe = { reviewPrompts: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('F1'), B: clean }, 2: { A: crash }, default: { A: clean, B: clean } },
        replies: [WAITING, summarising('the surviving summary'), cont],
        probe,
      })
    )
    const aPrompts = promptsFor(probe, 'A')
    ok(aPrompts.length >= 3, 'A must be re-run after the crash')
    ok(
      aPrompts[aPrompts.length - 1].includes('the surviving summary'),
      'a crash must not consume the continuity the reviewer never saw'
    )
  },

  'a confirming round is shown neither its own notes nor the findings it just raised': async () => {
    const probe = { reviewPrompts: [] }
    await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH, confirmingRounds: 1 },
        reviewersSay: {
          1: { A: blocks('F1'), B: clean },
          2: { A: noting('approved', 'F2', NOTES), B: clean },
          default: { A: clean, B: clean },
        },
        replies: [WAITING, cont],
        probe,
      })
    )
    const aPrompts = promptsFor(probe, 'A')
    ok(aPrompts.length >= 3, 'confirmingRounds=1 must run a second clean full-roster round')
    const confirming = aPrompts[aPrompts.length - 1]
    ok(
      noneOf([confirming], (p) => p.includes(NOTES) || p.includes('Since you last looked') || p.includes('"F2"')),
      'a confirming round looks at the work cold'
    )
  },

  'a confirming round still carries accepted defenses': async () => {
    const probe = { reviewPrompts: [] }
    const defend = replying({
      newDefenses: [{ reviewer: 'A', findingTitle: 'F1', finding: 'f', defense: 'the accepted argument' }],
    })
    await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH, confirmingRounds: 1 },
        reviewersSay: { 1: { A: blocks('F1'), B: clean }, default: { A: clean, B: clean } },
        replies: [WAITING, defend],
        probe,
      })
    )
    const confirming = promptsFor(probe, 'A').at(-1)
    ok(
      confirming !== undefined && confirming.includes(defensesRead('A')),
      'without these a confirming reviewer re-raises everything already settled'
    )
  },

  'a reviewer keeps its notes through a confirming round it does not approve': async () => {
    const probe = { reviewPrompts: [] }
    const globals = stubGlobals({
      args: { ...LAUNCH, confirmingRounds: 1 },
      reviewersSay: {
        1: { A: clean, B: clean },
        2: { A: noting('changes-requested', 'late', 'WHAT-A-SAW-IN-ROUND-2'), B: clean },
        default: { A: clean, B: clean },
      },
      replies: [WAITING, cont, stop],
      probe,
    })
    // The stub answers with notes whatever the schema declares, so the plumbing assertion below passes even
    // when the field is withheld. Only reading the schema off the call proves the round was asked.
    const offeredNotes = []
    const inner = globals.agent
    globals.agent = async (prompt, opts) => {
      if (opts.phase === 'Review') offeredNotes.push(!!opts.schema.properties.verdicts.items.properties.notes)
      return inner(prompt, opts)
    }
    await runCompiledScript(globals)
    ok(offeredNotes.length >= 3, 'expected a first full round plus a confirming round')
    ok(
      offeredNotes.every(Boolean),
      'every round is asked for notes, the confirming round included — it is shown nothing, not muted'
    )
    ok(promptsFor(probe, 'A').some((p) => p.includes('WHAT-A-SAW-IN-ROUND-2')))
  },

  'a malformed changeSummary rejects the reply, and the corrected one is carried': async () => {
    const probe = { pings: [], reviewPrompts: [] }
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('F1'), B: clean }, 2: { A: blocks('F1') }, default: { A: clean, B: clean } },
        replies: [WAITING, replying({ changeSummary: 42 }), summarising('the corrected summary'), cont],
        probe,
      })
    )
    ok(r.status === 'approved')
    const correction = probe.pings.find((p) => /`changeSummary` must be a non-empty string/.test(p))
    ok(correction !== undefined)
    ok(
      !/read-journal/.test(correction) && !/^FINDINGS:/m.test(correction),
      'a correction re-asks for the reply only — repeating the round body would re-send a drained findings queue'
    )
    ok(promptsFor(probe, 'B').at(-1).includes('the corrected summary'))
  },

  'a not-applicable reviewer has still seen the round, and its summaries clear': async () => {
    const probe = { reviewPrompts: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('F1'), B: skips }, 2: { A: blocks('F1'), B: skips }, default: { A: clean, B: skips } },
        replies: [WAITING, replying({ changeSummary: 'seen by a not-applicable reviewer', runAllReviewers: true }), cont, cont],
        probe,
      })
    )
    const bPrompts = promptsFor(probe, 'B')
    ok(bPrompts.length >= 3)
    ok(bPrompts[1].includes('seen by a not-applicable reviewer'))
    ok(!bPrompts[2].includes('seen by a not-applicable reviewer'), 'not-applicable is still a completed pass')
  },

  'a reviewer on its first pass gets no continuity block at all': async () => {
    const probe = { reviewPrompts: [] }
    await runCompiledScript(
      stubGlobals({ args: LAUNCH, reviewersSay: { default: { A: clean, B: clean } }, replies: [WAITING], probe })
    )
    ok(allOf(probe.reviewPrompts, (r) => !/## Since you last looked/.test(r.prompt)))
  },
})
