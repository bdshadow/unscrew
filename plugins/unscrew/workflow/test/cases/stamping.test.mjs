import { allOf, noneOf, ok, suite } from '../harness/assert.mjs'
import { runCompiledScript } from '../harness/run-workflow.mjs'
import { checkAgainstSchema } from '../harness/schema-check.mjs'
import { LAUNCH, clean, blocks, stubGlobals, stop, WAITING } from '../harness/stubs.mjs'

export const name = 'the schema pins what a reviewer may stamp'

// Every case here asserts the enum is exactly its group — too WIDE is the failure that matters, and
// an `includes` assertion cannot see it.
const reviewsIn = (probe) => probe.agents.filter((a) => a.phase === 'Review')
const rulingsIn = (probe) => probe.agents.filter((a) => a.phase === 'Check defenses')
const roundOfLabel = (a) => +/^r(\d+)/.exec(a.label)[1]
const isExactly = (slugs, expected) => [...slugs].sort().join() === [...expected].sort().join()

export default suite({
  'the verdict schema ties each outcome to the findings it may carry': async () => {
    // Read off a real review call rather than rebuilt here, so it cannot pass against a schema the
    // workflow does not send.
    const probe = { agents: [] }
    await runCompiledScript(stubGlobals({ args: LAUNCH, reviewersSay: { default: { A: clean, B: clean } }, probe }))
    const schema = reviewsIn(probe)[0].schema.properties.verdicts.items
    const verdict = (outcome, findings) => checkAgainstSchema({ reviewer: 'A', outcome, findings }, schema, 'v')
    const F = [{ title: 'T', detail: 'D' }]

    ok(verdict('changes-requested', F).length === 0, 'blocking with a finding is the normal case')
    ok(verdict('changes-requested', []).length > 0, 'but blocking while reporting nothing is unrepresentable')
    ok(verdict('not-applicable', []).length === 0, 'not-applicable carries nothing')
    ok(verdict('not-applicable', F).length > 0, 'and may not carry a finding')
    ok(verdict('approved', []).length === 0 && verdict('approved', F).length === 0, 'approving may report, or not')
    ok(verdict('failed', []).length > 0, 'failing without saying what went wrong is unrepresentable')
    const explained = { reviewer: 'A', outcome: 'failed', findings: F, technicalProblems: 'P' }
    ok(checkAgainstSchema(explained, schema, 'v').length === 0, 'failing with the reason, and findings, is fine')
  },

  'the harness catches the shapes the real runtime would reject but a stub could still produce': async () => {
    const arrayShaped = { type: 'array', minItems: 1, items: { type: 'string' } }
    ok(checkAgainstSchema(null, arrayShaped, 'v').length === 1, 'a null where an array is declared is not "absent"')
    ok(checkAgainstSchema([], arrayShaped, 'v').length === 1, 'and an empty one is short')
    const objectShaped = { type: 'object', properties: { a: { type: 'string' } } }
    ok(checkAgainstSchema(['x'], objectShaped, 'v').length === 1, 'an array where an object is declared is not an object')
    const overlapping = {
      type: 'object',
      properties: { n: { type: 'number' } },
      oneOf: [{ properties: { n: { type: 'number' } } }, { properties: {} }],
    }
    ok(checkAgainstSchema({ n: 1 }, overlapping, 'v').length === 1, 'and oneOf means exactly one branch, not at least one')
  },

  'the harness rejects a value that violates a pinned const': async () => {
    const out = checkAgainstSchema({ round: 4 }, { type: 'object', properties: { round: { type: 'number', const: 3 } } }, 'probe')
    ok(out.length === 1 && /not the pinned 3/.test(out[0]), `expected one pinned-const complaint, got ${JSON.stringify(out)}`)
  },

  'every review call pins the round it was issued for': async () => {
    const seen = { agents: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('M'), B: clean }, default: { A: clean, B: clean } },
        replies: [WAITING, { replyJson: '{"action":"continue","newDefenses":[]}' }, stop],
        probe: seen,
      })
    )
    const reviews = reviewsIn(seen)
    ok(new Set(reviews.map(roundOfLabel)).size > 1, `at least two rounds ran (saw ${reviews.map(roundOfLabel).join(', ')})`)
    ok(allOf(reviews, (a) => a.schema.properties.round.const === roundOfLabel(a)))
  },

  'a reviewer may only file under a role it was given': async () => {
    const seen = { agents: [] }
    await runCompiledScript(
      stubGlobals({ args: LAUNCH, reviewersSay: { default: { A: clean, B: clean } }, replies: [WAITING, stop], probe: seen })
    )
    const reviews = reviewsIn(seen)
    ok(
      allOf(reviews, (a) => {
        const slugs = a.schema.properties.verdicts.items.properties.reviewer.enum
        return slugs.length === 1 && a.label.includes(slugs[0])
      }),
      'an unbatched review offers exactly its own slug, so a verdict for another reviewer is unrepresentable'
    )
  },

  'a batched reviewer is offered its whole batch and nothing else': async () => {
    const seen = { agents: [] }
    await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH, batching: 6 },
        reviewersSay: { default: { A: clean, B: clean } },
        replies: [WAITING, stop],
        probe: seen,
      })
    )
    ok(allOf(reviewsIn(seen), (a) => isExactly(a.schema.properties.verdicts.items.properties.reviewer.enum, ['A', 'B'])))
  },

  'ruling is pinned the same way': async () => {
    const seen = { agents: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('M'), B: clean }, default: { A: clean, B: clean } },
        replies: [
          WAITING,
          {
            replyJson: JSON.stringify({
              action: 'continue',
              newDefenses: [{ reviewer: 'A', findingTitle: 'M', finding: 'f', defense: 'd' }],
            }),
          },
          stop,
        ],
        probe: seen,
      })
    )
    const rulings = rulingsIn(seen)
    ok(rulings.length > 0, 'a defense was actually judged')
    ok(allOf(rulings, (a) => a.schema.properties.round.const === roundOfLabel(a)))
    ok(
      allOf(rulings, (a) => isExactly(a.schema.properties.decisions.items.properties.reviewer.enum, ['A'])),
      'the enum is exactly the reviewers with a live defense, not the whole roster'
    )
  },

  'a role the batch never returned is still reported as crashed': async () => {
    const omitted = { pings: [] }
    await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH, batching: 6 },
        reviewersSay: { default: { A: blocks('M'), B: clean } },
        replies: [WAITING, stop],
        probe: omitted,
        faults: { verdictMissingFor: 'B' },
      })
    )
    const omitPing = omitted.pings.join('\n')
    ok(/^These reviewers CRASHED,.*\bB\b/m.test(omitPing))
    ok(
      /finding\(s\) from A,/.test(omitPing) && noneOf(omitPing.split('\n'), (l) => /finding\(s\) from .*\bB\b/.test(l)),
      'a crashed reviewer is kept out of the findings headline (named only in the CRASHED line)'
    )
  },
})
