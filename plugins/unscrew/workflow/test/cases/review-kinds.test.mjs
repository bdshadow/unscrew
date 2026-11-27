import { allOf, noneOf, ok, suite } from '../harness/assert.mjs'
import { runCompiledScript } from '../harness/run-workflow.mjs'
import { LAUNCH, clean, configRoots, stubGlobals, launchIsRefused } from '../harness/stubs.mjs'

export const name = 'dynamic review kinds'

export default suite({
  'a missing review kind refuses to start and names the kinds that exist': () =>
    launchIsRefused(
      { kind: 'nope', discovery: configRoots({ project: { kind: 'plan', enrols: [] } }) },
      /no review kind named "nope"[\s\S]*exists \(plan\)/
    ),

  // Anchored at the start because reference/envelope/no-envelope.md tells the caller to recognise a refusal —
  // as opposed to a dead run it must resume — by this exact prefix on the task failure.
  'a kind with an empty reviewers array refuses as an empty roster': () =>
    launchIsRefused({ discovery: configRoots({ project: { enrols: [] } }) }, /^unscrew: the selection resolved to no reviewers/),

  'kind is validated as a slug, not interpolated raw': () =>
    launchIsRefused({ kind: '../etc/passwd' }, /`kind` must be the slug/),

  'a kind whose JSON does not parse refuses to start and names the fault': () =>
    launchIsRefused(
      { discovery: configRoots({ project: { kindFileText: '{ not json' } }) },
      /review kind "changes" could not be read[\s\S]*not valid JSON/
    ),

  'a kind whose top level is an array rather than an object refuses to start': () =>
    launchIsRefused(
      { discovery: configRoots({ project: { kindFileText: '["code-reviewer"]' } }) },
      /the review kind file must be a JSON object/
    ),

  'an unknown field is refused rather than silently ignored, so a typo is never a silent no-op': () =>
    launchIsRefused(
      { discovery: configRoots({ project: { kindFileText: '{"description":"D","reviewer":["A"]}' } }) },
      /unknown field\(s\) `reviewer`[\s\S]*valid fields: description, instructions, approvalGuidance, reviewers/
    ),

  'a non-string description is refused rather than coerced': () =>
    launchIsRefused(
      { discovery: configRoots({ project: { kindFileText: '{"description":42,"reviewers":["A"]}' } }) },
      /`description` must be a string, got 42/
    ),

  // A string is the dangerous shape: iterating one yields its characters, so a bare "code-reviewer" would
  // enrol thirteen one-letter reviewers instead of refusing.
  'a reviewers field that is not an array refuses to start rather than being iterated': () =>
    launchIsRefused(
      { discovery: configRoots({ project: { kindFileText: '{"description":"D","reviewers":"code-reviewer"}' } }) },
      /`reviewers` must be a JSON array, got a string/
    ),

  'an object entry is refused like any other entry that is not a slug string': () =>
    launchIsRefused(
      { discovery: configRoots({ project: { reviewersVerbatim: ['A', { slug: 'B', model: 'sonnet' }] } }) },
      /`reviewers` entry 2 must be a non-empty string/
    ),

  'a kind missing its description refuses to start': () =>
    launchIsRefused(
      { discovery: configRoots({ project: { description: null } }) },
      /^(?![\s\S]*no reviewer plugin)[\s\S]*defines no "description" in any config root/
    ),

  'with no plugin root, a kind missing its description says no reviewer plugin is registered': () =>
    launchIsRefused(
      { discovery: configRoots({ plugins: [], project: { description: null } }) },
      /defines no "description"[\s\S]* — no reviewer plugin is registered in this session/
    ),

  'with only absent plugin roots, a missing kind says no reviewer plugin is registered': () =>
    launchIsRefused(
      { kind: 'nope', discovery: configRoots({ plugins: [{ name: 'plug', absent: true }] }) },
      /no review kind named "nope"[\s\S]* — no reviewer plugin is registered in this session/
    ),

  'with no plugin root, an empty roster says no reviewer plugin is registered': () =>
    launchIsRefused(
      { discovery: configRoots({ plugins: [], project: { enrols: [] } }) },
      /^unscrew: the selection resolved to no reviewers[\s\S]* — no reviewer plugin is registered in this session/
    ),

  "a later root that defines the kind without prose does not erase the earlier root's prose": async () => {
    const prose = { prompts: [] }
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: clean, B: clean } },
        probe: prose,
        discovery: { plugin: { description: 'PLUG-D', instructions: 'PLUG-I' }, project: { description: null } },
      })
    )
    ok(allOf(prose.prompts, (p) => p.includes('PLUG-I')))
    ok(r.status === 'approved', 'the inherited description fills the gap, so the launch is not refused for missing prose')
  },

  'when two roots define the kind prose, the later root wins': async () => {
    const bothProse = { prompts: [], logs: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: clean, B: clean } },
        probe: bothProse,
        discovery: { plugin: { description: 'PLUG-D', instructions: 'PLUG-I' }, project: { instructions: 'PROJ-I' } },
      })
    )
    ok(allOf(bothProse.prompts, (p) => p.includes('PROJ-I')))
    ok(noneOf(bothProse.prompts, (p) => p.includes('PLUG-I')))
    // Reds if the displaced-chain accumulation is stubbed to [] (the displaced-prose override diagnostic).
    ok(
      bothProse.logs.some((l) =>
        /Override: the kind's "description" field is taken from \/proj\/\.claude; the one in \/plug is ignored entirely/.test(l)
      )
    )
  },

  "reviewers are given the kind's instructions and never its description": async () => {
    const probe = { prompts: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: clean, B: clean } },
        discovery: { project: { description: 'FOR-THE-CALLER', instructions: 'FOR-THE-REVIEWERS' } },
        probe,
      })
    )
    ok(allOf(probe.prompts, (p) => /Kind: changes\nFOR-THE-REVIEWERS\nWhere to find it:/.test(p)))
    ok(noneOf(probe.prompts, (p) => p.includes('FOR-THE-CALLER')))
  },

  'a kind without instructions tells reviewers only the target': async () => {
    const probe = { prompts: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: clean, B: clean } },
        discovery: { project: { description: 'FOR-THE-CALLER' } },
        probe,
      })
    )
    ok(allOf(probe.prompts, (p) => /Kind: changes\nWhere to find it:/.test(p)))
    ok(noneOf(probe.prompts, (p) => p.includes('FOR-THE-CALLER')))
  },

  "the instructions launch arg replaces the kind's": async () => {
    const probe = { prompts: [] }
    await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH, instructions: 'ARG-I' },
        reviewersSay: { default: { A: clean, B: clean } },
        discovery: { project: { instructions: 'KIND-I' } },
        probe,
      })
    )
    ok(allOf(probe.prompts, (p) => p.includes('ARG-I')))
    ok(noneOf(probe.prompts, (p) => p.includes('KIND-I')))
  },

  'the instructions launch arg reaches reviewers on a run with no kind': async () => {
    const probe = { prompts: [] }
    const { kind, ...noKind } = LAUNCH
    await runCompiledScript(
      stubGlobals({
        args: { ...noKind, include: ['A', 'B'], instructions: 'ARG-I' },
        reviewersSay: { default: { A: clean, B: clean } },
        probe,
      })
    )
    ok(allOf(probe.prompts, (p) => /^ARG-I\nWhere to find it:/m.test(p)))
  },

  "a kind's approvalGuidance reaches the reviewers when the launch arg sets none": async () => {
    const probe = { prompts: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: clean, B: clean } },
        discovery: { project: { approvalGuidance: 'KIND-BAR' } },
        probe,
      })
    )
    ok(allOf(probe.prompts, (p) => p.includes('KIND-BAR')))
  },

  "a kind's approvalGuidance is the bar the log and the envelope report too, not just the prompts": async () => {
    const probe = { logs: [] }
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: clean, B: clean } },
        discovery: { project: { approvalGuidance: 'KIND-BAR' } },
        probe,
      })
    )
    ok(
      r.approvalGuidance === 'KIND-BAR',
      `the approved envelope reports the effective bar (got ${JSON.stringify(r.approvalGuidance)})`
    )
    ok(
      probe.logs.some((m) => /Approval guidance from the review kind/.test(m)),
      'and the run dials line credits the kind, not a launch arg the caller never passed'
    )
  },

  'a launch arg is credited to the launch arg, so a caller can tell whether its flag took effect': async () => {
    const probe = { logs: [] }
    await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH, approvalGuidance: 'CALLER-BAR' },
        reviewersSay: { default: { A: clean, B: clean } },
        discovery: { project: { approvalGuidance: 'KIND-BAR' } },
        probe,
      })
    )
    ok(probe.logs.some((m) => /Approval guidance from the launch arg/.test(m)))
  },

  'the launch arg overrides the kind approvalGuidance': async () => {
    const probe = { prompts: [] }
    await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH, approvalGuidance: 'ARG-BAR' },
        reviewersSay: { default: { A: clean, B: clean } },
        discovery: { project: { approvalGuidance: 'KIND-BAR' } },
        probe,
      })
    )
    ok(allOf(probe.prompts, (p) => p.includes('ARG-BAR')))
    ok(noneOf(probe.prompts, (p) => p.includes('KIND-BAR')))
  },

  'a `*` reviewer list resolves to every spec found, not just the ones named explicitly': async () => {
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: clean, B: clean } },
        discovery: { project: { enrols: ['*'], specs: ['A', 'B', 'C'] } },
      })
    )
    ok(
      r.status === 'approved' &&
        r.approvedReviewers?.length === 3 &&
        ['A', 'B', 'C'].every((n) => r.approvedReviewers.includes(n))
    )
  },
})
