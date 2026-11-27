// Structural check: the generator and the workflow refuse exactly the same paths and caller agents.
// Same drift class as relay-vocabulary-sync. The two sides are a Python character class and a JS
// regex, so neither can derive the set from the other, and loosening one leaves both suites green —
// the generator then mints a run the workflow refuses at launch, with an error naming a pattern the
// caller never saw.

import { spawnSync } from 'node:child_process'
import { ok, suite } from '../harness/assert.mjs'
import { inGenerator } from '../harness/make-workflow.mjs'
import { loadDeclaration } from '../harness/run-workflow.mjs'

const hasPython = spawnSync('python3', ['--version'], { stdio: 'pipe' }).status === 0

const PATHS = [
  ...Array.from({ length: 128 }, (_, c) => `/tmp/a${String.fromCharCode(c)}b.json`),
  '/tmp/with space.json',
  'relative.json',
  '',
]
const AGENTS = [...Array.from({ length: 128 }, (_, c) => `ag${String.fromCharCode(c)}nt`), 'main', '-dash', '', 'x'.repeat(65)]

const PROBE_GENERATOR = `
def accepts(fn, value):
    try:
        fn(value)
        return True
    except SystemExit:
        return False
paths, agents = json.load(sys.stdin)
print(json.dumps([
    [accepts(lambda v: gen["check_path"](v, "p"), v) for v in paths],
    [accepts(gen["check_caller_agent"], v) for v in agents],
]))
`

const disagreements = (values, mine, theirs) =>
  values
    .map((v, i) => (mine[i] === theirs[i] ? null : `${JSON.stringify(v)} (workflow ${mine[i]}, generator ${theirs[i]})`))
    .filter(Boolean)

const bothWays = (verdicts, what) =>
  ok(
    verdicts.some(Boolean) && verdicts.some((v) => !v),
    `the ${what} probes cover both sides of the rule, so agreement is not vacuous`
  )

export const name = 'path vocabulary sync'

export default suite({
  'the generator and the workflow accept the same paths and caller agents': async () => {
    if (!hasPython) {
      console.warn('\nWARNING: python3 not found — the generator half of this sync check did not run.')
      return
    }
    const [generatorPaths, generatorAgents] = JSON.parse(
      inGenerator(PROBE_GENERATOR, [], { input: JSON.stringify([PATHS, AGENTS]) })
    )

    const safePath = await loadDeclaration('SAFE_PATH')
    const safeAgent = await loadDeclaration('SAFE_CALLER_AGENT')
    const myPaths = PATHS.map((p) => safePath.test(p))
    const myAgents = AGENTS.map((a) => safeAgent.test(a))
    bothWays(myPaths, 'path')
    bothWays(myAgents, 'caller agent')

    const offPaths = disagreements(PATHS, myPaths, generatorPaths)
    const offAgents = disagreements(AGENTS, myAgents, generatorAgents)
    ok(!offPaths.length, offPaths.length ? `SAFE_PATH and check_path disagree on: ${offPaths.join('; ')}` : undefined)
    ok(
      !offAgents.length,
      offAgents.length ? `SAFE_CALLER_AGENT and check_caller_agent disagree on: ${offAgents.join('; ')}` : undefined
    )
  },
})
