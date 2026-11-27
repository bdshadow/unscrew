import { allOf, ok, suite } from '../harness/assert.mjs'
import { REVIEWER_PLUGINS, inGenerator, scanRoots } from '../harness/make-workflow.mjs'
import { loadDeclaration, runCompiledScript } from '../harness/run-workflow.mjs'
import { LAUNCH, clean, stubGlobals } from '../harness/stubs.mjs'

export const name = 'model tiers'

export default suite({
  'a reviewer runs at the model its file carries, and one carrying none at the default': async () => {
    const tiered = { agents: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: clean, B: clean } },
        probe: tiered,
        discovery: { project: { specs: [{ slug: 'A', model: 'sonnet' }, 'B'] } },
      })
    )
    const perReviewer = tiered.agents.filter((a) => a.phase === 'Review')
    ok(perReviewer.some((a) => a.model === 'sonnet') && perReviewer.some((a) => a.model === 'opus'))
  },
  "the shipped reviewers' frontmatter resolves to their tiers": async () => {
    const resolveRoster = await loadDeclaration('resolveRoster')
    const modelOf = (roots, slug) => resolveRoster(roots, { kind: 'changes' }).items.find((item) => item.name === slug)?.model
    const roots = scanRoots(REVIEWER_PLUGINS)
    ok(modelOf(roots, 'code-reviewer') === 'fable', `code-reviewer: ${modelOf(roots, 'code-reviewer')}`)
    ok(modelOf(roots, 'boy-scout') === 'opus', `boy-scout: ${modelOf(roots, 'boy-scout')}`)
  },
  'the generator accepts exactly the models MODEL_RANK ranks': async () => {
    const generator = JSON.parse(inGenerator('print(json.dumps(list(gen["MODELS"])))'))
    const workflow = Object.keys(await loadDeclaration('MODEL_RANK'))
    ok(generator.join() === workflow.join(), `generator ${generator}, workflow ${workflow}`)
  },
  'a reviewer declaring a tier above the ceiling is capped to it': async () => {
    const tiers = { agents: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: clean, B: clean } },
        probe: tiers,
        discovery: { project: { specs: [{ slug: 'A', model: 'fable' }, 'B'] } },
      })
    )
    const reviewModels = tiers.agents.filter((a) => a.phase === 'Review').map((a) => a.model)
    ok(reviewModels.includes('opus') && !reviewModels.includes('fable'))
  },
  'a raised ceiling lets a reviewer run at its declared tier': async () => {
    const tiers2 = { agents: [] }
    await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH, model: 'fable' },
        reviewersSay: { default: { A: clean, B: clean } },
        probe: tiers2,
        discovery: { project: { specs: [{ slug: 'A', model: 'fable' }, 'B'] } },
      })
    )
    ok(
      tiers2.agents
        .filter((a) => a.phase === 'Review')
        .map((a) => a.model)
        .includes('fable')
    )
  },
  'batching groups by model tier instead of promoting cheap roles to an expensive neighbour': async () => {
    const tiers3 = { agents: [] }
    await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH, batching: 6 },
        reviewersSay: { default: { A: clean, B: clean } },
        probe: tiers3,
        discovery: { project: { specs: [{ slug: 'A', model: 'sonnet' }, 'B'] } },
      })
    )
    const batchModels = tiers3.agents
      .filter((a) => a.phase === 'Review')
      .map((a) => a.model)
      .sort()
    ok(batchModels.join() === 'opus,sonnet')
  },
  "review is the only per-reviewer phase, and it runs at the reviewer's own declared tier": async () => {
    // Reds if a cheap pre-stage is reintroduced: one agent per reviewer is the whole point of the collapse.
    const fixed = { agents: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: clean, B: clean } },
        probe: fixed,
        discovery: { project: { specs: [{ slug: 'A', model: 'sonnet' }, 'B'] } },
      })
    )
    const perReviewer = fixed.agents.filter((a) => a.phase !== 'Wait for fixes' && a.phase !== 'Check defenses')
    ok(allOf(perReviewer, (a) => a.phase === 'Review'))
    ok(
      fixed.agents
        .filter((a) => a.phase === 'Review')
        .map((a) => a.model)
        .sort()
        .join() === 'opus,sonnet'
    )
  },
})
