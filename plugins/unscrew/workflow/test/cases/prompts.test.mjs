import { allOf, noneOf, ok, suite } from '../harness/assert.mjs'
import { runCompiledScript } from '../harness/run-workflow.mjs'
import { LAUNCH, defensesRead, clean, cont, blocks, stubGlobals, WAITING } from '../harness/stubs.mjs'

export const name = 'review prompts'

const judgingRound = (probe) => ({
  args: LAUNCH,
  reviewersSay: { 1: { A: blocks('M'), B: clean }, default: { A: clean, B: clean } },
  replies: [
    WAITING,
    { replyJson: '{"action":"continue","newDefenses":[{"reviewer":"A","findingTitle":"M","finding":"f","defense":"d"}]}' },
    cont,
  ],
  probe,
})

export default suite({
  'a batched prompt carries the role-separation instruction, names each slug, and gets the batch line': async () => {
    const batch = { prompts: [] }
    await runCompiledScript(
      stubGlobals({ args: { ...LAUNCH, batching: 6 }, reviewersSay: { default: { A: clean, B: clean } }, probe: batch })
    )
    ok(batch.prompts.some((p) => /report it under that role's slug/.test(p) && /`A`/.test(p) && /`B`/.test(p)))
    ok(batch.prompts.some((p) => /Report only findings that fall inside one of your roles/.test(p)))
  },

  'a batched prompt attributes its continuity and its defenses per role': async () => {
    const batched = { prompts: [] }
    await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH, batching: 6 },
        reviewersSay: { 1: { A: blocks('M'), B: blocks('N') }, default: { A: clean, B: clean } },
        replies: [WAITING, cont],
        probe: batched,
      })
    )
    const withContinuity = batched.prompts.filter((p) => p.includes('## Since you last looked'))
    ok(withContinuity.length > 0, 'a later round carries continuity, so there is something to attribute')
    ok(
      allOf(withContinuity, (p) => /For the `A` role:/.test(p) && /For the `B` role:/.test(p)),
      "each role's notes and prior findings are labelled with the role they belong to"
    )
    ok(
      allOf(batched.prompts, (p) => /a defense binds only the role whose directory it sits in/.test(p)),
      'and a concession made to one role is said not to bind the other'
    )
  },

  'the review prompt tells the reviewer to report findings either way and gives the solo roleLine': async () => {
    const bar = { prompts: [] }
    await runCompiledScript(stubGlobals({ args: { ...LAUNCH }, reviewersSay: { default: { A: clean, B: clean } }, probe: bar }))
    ok(
      bar.prompts.some(
        (p) => /Report findings whether or not you approve/.test(p) && /Withholding approval is what sends the work back/.test(p)
      )
    )
    ok(bar.prompts.some((p) => /Report only findings within your role\./.test(p)))
  },

  'supplied approvalGuidance replaces the decide-for-yourself default rather than sitting alongside it': async () => {
    const supplied = { prompts: [] }
    await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH, approvalGuidance: 'BAR-TEXT' },
        reviewersSay: { default: { A: clean, B: clean } },
        probe: supplied,
      })
    )
    ok(supplied.prompts.some((p) => /When to approve, for this review:\nBAR-TEXT/.test(p)))
    ok(noneOf(supplied.prompts, (p) => /Nobody has told you when to approve/.test(p)))
  },

  'a rule role gets the rule-branch roleLine': async () => {
    const ruled = { prompts: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: clean, R: clean } },
        probe: ruled,
        discovery: { project: { enrols: ['A', 'R'], specs: ['A', { slug: 'R', shape: 'rule' }] } },
      })
    )
    ok(ruled.prompts.some((p) => /Anything outside your one rule/.test(p)))
  },

  'the reviewer is given the exact claude -p research recipe, with its non-inferable caveats': async () => {
    // Reds if the flags drift: a wrong --agent/--model silently costs money, a missing --add-dir silently
    // returns a permission request instead of a report, and neither shows up as a crash.
    const probe = { prompts: [] }
    await runCompiledScript(stubGlobals({ args: LAUNCH, reviewersSay: { default: { A: clean, B: clean } }, probe }))
    ok(
      allOf(probe.prompts, (p) =>
        p.includes('claude -p --agent Explore --model haiku --permission-mode auto --output-format text')
      )
    )
    ok(allOf(probe.prompts, (p) => p.includes('--add-dir') && p.includes('fresh session')))
    ok(
      allOf(probe.prompts, (p) => {
        const lines = p.split('\n')
        const at = lines.findIndex((l) => /things about that command you cannot infer:$/.test(l))
        if (at < 0) return false
        const bullets = lines.slice(at + 1, lines.indexOf('', at + 1)).filter((l) => l.startsWith('- '))
        return bullets.length === 2 && lines[at].startsWith('Two things')
      })
    )
  },

  'delegation is offered as optional rather than roled': async () => {
    const probe = { prompts: [] }
    await runCompiledScript(stubGlobals({ args: LAUNCH, reviewersSay: { default: { A: clean, B: clean } }, probe }))
    ok(allOf(probe.prompts, (p) => p.includes('Reading everything yourself is a perfectly good choice')))
  },

  'each phase prompt keeps its own discipline': async () => {
    const disc = { prompts: [], judgePrompts: [] }
    await runCompiledScript(stubGlobals(judgingRound(disc)))
    ok(disc.prompts.some((p) => /First decide whether your role applies/.test(p)))
    ok(disc.judgePrompts.some((p) => /judge ONLY these defenses/.test(p)))
  },

  'both the reviewer and the judge are told the work is read-only': async () => {
    const ro = { prompts: [], judgePrompts: [] }
    await runCompiledScript(stubGlobals(judgingRound(ro)))
    ok(
      allOf(ro.prompts, (p) => /^## Read only$/m.test(p)),
      'a reviewer that edits the tree shows its parallel peers something the author never wrote'
    )
    ok(
      allOf(ro.judgePrompts, (p) => /^## Read only$/m.test(p)),
      'the judge gets the same rule — it rules on the work, it does not change it'
    )
  },

  'the blocks of a prompt are separated by a blank line, in both the review and the judge prompt': async () => {
    const spaced = { prompts: [], judgePrompts: [] }
    await runCompiledScript(stubGlobals(judgingRound(spaced)))
    ok(
      allOf(spaced.prompts, (p) => /\n\n## Read only\n/.test(p) && /\n\n## Gathering context\n/.test(p)),
      'a review prompt whose headings butt against the previous block reads as one run-on section'
    )
    ok(
      allOf(spaced.judgePrompts, (p) => /\n\n## Defenses to judge\n/.test(p) && /\n\n## Your task now\n/.test(p)),
      'the judge prompt needs the same separation'
    )
  },

  'what a finding looks like reaches the reviewer through the schema, not the prompt': async () => {
    // Reds if the prose describing the finding fields creeps back into the prompt, and reds equally if
    // it is deleted from the prompt without landing in the field descriptions that replace it.
    const seen = { prompts: [], agents: [] }
    await runCompiledScript(stubGlobals({ args: LAUNCH, reviewersSay: { default: { A: clean, B: clean } }, probe: seen }))
    const finding = seen.agents.find((a) => a.phase === 'Review').schema.properties.verdicts.items.properties.findings.items
    ok(/quotes it back verbatim to defend the finding/.test(finding.properties.title.description))
    ok(/The evidence behind the title/.test(finding.properties.detail.description))
    ok(/only when you have one/.test(finding.properties.suggestedFix.description))
    ok(noneOf(seen.prompts, (p) => /Each finding:|suggestedFix|one verdict per role/.test(p)))
  },

  'the defenses read survives a work directory with a space in it': async () => {
    const spaced = '/tmp/my reviews/tr-defenses'
    const probe = { prompts: [] }
    await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH, defensesPath: spaced },
        reviewersSay: { default: { A: clean, B: clean } },
        probe,
      })
    )
    ok(
      probe.prompts.some((p) => p.includes(defensesRead('A', spaced))),
      'the directory must be quoted, with the glob left outside it'
    )
    ok(
      noneOf(probe.prompts, (p) => p.includes(`cat ${spaced}/A/*.md`)),
      'and never handed over bare'
    )
  },

  'no prompt restates the round or the role list the schema already pins': async () => {
    const disc = { prompts: [], judgePrompts: [] }
    await runCompiledScript(stubGlobals(judgingRound(disc)))
    ok(disc.prompts.length > 0 && disc.judgePrompts.length > 0, 'both phases ran')
    ok(noneOf([...disc.prompts, ...disc.judgePrompts], (p) => /Stamp your result|Set `round` to|from this exact list/.test(p)))
  },

  'the judge is given a reason to write the file, not just an order to': async () => {
    const framing = { judgePrompts: [] }
    await runCompiledScript(stubGlobals(judgingRound(framing)))
    const adj = framing.judgePrompts[0] || ''
    ok(/reads these files at the start of each of its future rounds/.test(adj))
  },
})
