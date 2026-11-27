// The whole chain with no AI in it: real config roots on disk -> generator -> wrapper -> args -> a
// run. The wrapper is the real generated file, run through the harness with a stubbed workflow()
// that captures what the child would have been launched with.
//
// The roster is the point: nothing in the workflow can read a directory, so if the generator's scan
// is wrong the run reviews against the wrong roles and nothing downstream can notice.

import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { allOf, noneOf, ok, suite } from '../harness/assert.mjs'
import { GENERATOR } from '../harness/make-workflow.mjs'
import { runCompiledScript } from '../harness/run-workflow.mjs'
import { clean, defensesRead, stubGlobals } from '../harness/stubs.mjs'

const CHILD_SOURCE = '// the workflow this plugin ships\n'

function launchesTheCopyBesideIt(gen) {
  const launched = gen.seen.ref.scriptPath
  return path.dirname(launched) === path.dirname(gen.out) && fs.readFileSync(launched, 'utf8') === CHILD_SOURCE
}

const DEFENSE = 'the accepted argument:\nit is "deliberate", not an oversight'
const REPOINTED = '/r-repointed'

const JOURNAL = [
  {
    type: 'result',
    agentId: 'a1',
    result: {
      round: 2,
      decisions: [{ reviewer: 'A', findingTitle: 'M1', accepted: false, reason: 'vague' }],
    },
  },
  {
    type: 'result',
    agentId: 'a2',
    result: {
      round: 3,
      decisions: [{ reviewer: 'A', findingTitle: 'M2', accepted: true, reason: 'fair', path: 'irrelevant-on-resume' }],
    },
  },
  {
    type: 'result',
    agentId: 'a3',
    result: {
      round: 3,
      verdicts: [
        { reviewer: 'A', outcome: 'changes-requested', findings: [{ title: 'M3', detail: 'd' }] },
        { reviewer: 'B', outcome: 'approved', findings: [] },
        { reviewer: 'C', outcome: 'not-applicable', findings: [] },
      ],
    },
  },
]

const REPLIES = {
  1: { action: 'continue', newDefenses: [] },
  2: { action: 'continue', newDefenses: [], target: REPOINTED },
}

const hasPython = spawnSync('python3', ['--version'], { stdio: 'pipe' }).status === 0

function writeConfigRoots() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-wrap-'))
  const write = (rel, body) => {
    fs.mkdirSync(path.join(dir, path.dirname(rel)), { recursive: true })
    fs.writeFileSync(path.join(dir, rel), body)
  }
  write('plug/review-kinds/changes.json', JSON.stringify({ description: 'some changes', reviewers: ['A', 'B'] }))
  write('plug/review-kinds/plan.json', JSON.stringify({ description: 'a plan', reviewers: ['A'] }))
  write('plug/reviewers/A.md', '# A')
  write('plug/reviewers/B.md', '# B')
  write('proj/review-kinds/changes.json', JSON.stringify({ reviewers: ['C'] }))
  write('proj/reviewers/B.md', '---\ndescription: B, overridden\nmodel: sonnet\n---\n# B, overridden and down-tiered')
  write('proj/rules/C.reviewable.md', '# C, a rule')
  write('shipped/unscrew.js', CHILD_SOURCE)
  return dir
}

function generate(argvFor, dir = writeConfigRoots()) {
  const out = path.join(dir, 'wrapper.js')
  const stdout = execFileSync(
    'python3',
    [
      GENERATOR,
      ...argvFor(dir),
      '--script',
      path.join(dir, 'shipped', 'unscrew.js'),
      '--plugin-root',
      path.join(dir, 'plug'),
      '--project-root',
      path.join(dir, 'proj'),
      '--no-user-root',
      '--work-dir',
      dir,
      '--out',
      out,
    ],
    {
      stdio: 'pipe',
      encoding: 'utf8',
    }
  )
  return { dir, out, text: fs.readFileSync(out, 'utf8'), summary: JSON.parse(stdout) }
}

const launchArgv = () => ['launch', '--goal', 'G', '--target', '/r', '--kind', 'changes']

function generateResume(dir = writeConfigRoots()) {
  const dead = generate(() => [...launchArgv(), '--confirming-rounds', '2'], dir)
  const base = dead.summary.replyPath.replace(/\.json$/, '')
  const journal = path.join(dir, 'journal.jsonl')
  fs.writeFileSync(journal, JOURNAL.map((r) => JSON.stringify(r)).join('\n') + '\n')
  for (const [n, body] of Object.entries(REPLIES)) fs.writeFileSync(`${base}.r${n}.json`, JSON.stringify(body))
  fs.mkdirSync(path.join(dead.summary.defensesPath, 'A'), { recursive: true })
  fs.writeFileSync(path.join(dead.summary.defensesPath, 'A', 'm2.md'), DEFENSE)
  return { ...generate(() => ['resume', '--journal', journal, '--reply-base', base], dir), dead }
}

async function launched(generated) {
  let seen = null
  const result = await runCompiledScript(
    { workflow: async (ref, childArgs) => ((seen = { ref, childArgs }), { status: 'approved' }) },
    generated.text
  )
  return { ...generated, seen, result }
}

export const name = 'the generated wrapper'

const CASES = {
  'the wrapper launches the bundled workflow with the goal and target the caller named': async () => {
    const gen = await launched(generate(launchArgv))
    ok(launchesTheCopyBesideIt(gen), 'the child it launches is a copy of the workflow this plugin ships, beside the wrapper')
    ok(gen.seen.childArgs.goal === 'G' && gen.seen.childArgs.kind === 'changes')
    ok(gen.summary.replyPath === gen.seen.childArgs.replyPath, 'and the path it reports is the one it passed')
  },

  'the wrapper carries a scan of every root, in precedence order, with each kind file verbatim': async () => {
    const { discovery } = (await launched(generate(launchArgv))).seen.childArgs
    ok(discovery.roots.map((r) => r.key).join(',') === 'plugin,project', JSON.stringify(discovery.roots.map((r) => r.key)))
    ok(
      allOf(discovery.roots, (r) => r.exists && r.root.startsWith('/')),
      'each root is absolute and was found on disk'
    )
    const changes = discovery.roots[0].kindFiles.find((t) => t.slug === 'changes')
    ok(JSON.parse(changes.text).reviewers.join(',') === 'A,B')
  },

  'a kind this run does not use is scanned too, so a launch naming an unknown kind can list every kind there is': async () => {
    const { discovery } = (await launched(generate(launchArgv))).seen.childArgs
    ok(discovery.roots[0].kindFiles.some((t) => t.slug === 'plan'))
  },

  'a reviewer spec is carried by path, and a rule counts as one': async () => {
    const { discovery } = (await launched(generate(launchArgv))).seen.childArgs
    ok(discovery.roots[1].files.map((f) => path.basename(f.path)).join(',') === 'B.md,C.reviewable.md')
  },

  'no line of the wrapper is longer than the approval dialog can render, or the user cannot approve it': async () => {
    const wide = (c) => c.repeat(2200)
    const gen = generate(() => ['launch', '--goal', wide('g'), '--target', wide('t')])
    ok(
      allOf(gen.text.split('\n'), (line) => line.length <= 4096),
      `longest line: ${Math.max(...gen.text.split('\n').map((l) => l.length))}`
    )
  },

  'a dial the caller did not set is left out entirely, so the workflow applies its own default': async () => {
    const { childArgs } = (await launched(generate(launchArgv))).seen
    ok(!('confirmingRounds' in childArgs) && !('model' in childArgs))
  },

  "a run launched from that wrapper reviews against the merged roster, taking the overriding root's copy and its tier":
    async () => {
      const probe = { prompts: [], agents: [] }
      const gen = await launched(generate(launchArgv))
      const r = await runCompiledScript(
        stubGlobals({ args: gen.seen.childArgs, reviewersSay: { default: { A: clean, B: clean, C: clean } }, probe })
      )
      ok(r.status === 'approved' && r.approvedReviewers?.length === 3, JSON.stringify(r.approvedReviewers))
      ok(probe.prompts.some((p) => p.includes(path.join(gen.dir, 'proj/reviewers/B.md'))))
      ok(noneOf(probe.prompts, (p) => p.includes(path.join(gen.dir, 'plug/reviewers/B.md'))))
      ok(probe.agents.some((a) => a.phase === 'Review' && a.label.includes('B') && a.model === 'sonnet'))
    },

  'a review kind that is in no root is refused by the workflow, naming what is available': async () => {
    const gen = await launched(generate(() => ['launch', '--goal', 'G', '--target', '/r', '--kind', 'nonesuch']))
    try {
      await runCompiledScript(stubGlobals({ args: gen.seen.childArgs }))
      ok(false, 'the run was accepted')
    } catch (err) {
      ok(/^unscrew: no review kind named "nonesuch"[\s\S]*\(changes, plan\)/.test(err.message), err.message)
    }
  },

  'the resume wrapper rebuilds the whole args object from the dead run, and returns the child envelope unwrapped': async () => {
    const gen = await launched(generateResume())
    ok(launchesTheCopyBesideIt(gen))
    ok(gen.seen.childArgs.goal === 'G', 'the goal comes from the sidecar the launch wrote')
    ok(gen.seen.childArgs.confirmingRounds === 2, 'and so does every dial that launch was given')
    ok(gen.seen.childArgs.resume.fromRound === 4, 'the round comes from the journal: one past the highest it reached')
    ok(gen.seen.childArgs.resume.openFindingReviewers.join(',') === 'A', 'and so does who was still asking for changes')
    ok(gen.seen.childArgs.discovery.roots.map((r) => r.key).join(',') === 'plugin,project')
    ok(gen.seen.childArgs.replyPath.endsWith('.json') && gen.seen.childArgs.replyPath !== gen.dead.summary.replyPath)
    ok(gen.summary.notesPath === gen.dead.summary.notesPath, 'but the same notes file: it is the same review')
    ok(gen.result.status === 'approved')
    ok(
      noneOf([gen.text], (t) => /<REPLACE|<NOTE:/.test(t)),
      'the caller is left nothing to fill in by hand'
    )
  },

  "the dead run's defenses are copied into a fresh directory of the resume's own": async () => {
    const gen = await launched(generateResume())
    const inherited = gen.seen.childArgs.defensesPath
    ok(inherited !== gen.dead.summary.defensesPath, 'a resume never writes into the directory the dead run was using')
    ok(fs.readFileSync(path.join(inherited, 'A', 'm2.md'), 'utf8') === DEFENSE, 'the concession survives the copy byte-for-byte')
    ok(gen.summary.defensesPath === inherited, 'and the caller is told where it now lives')
  },

  'a target the caller repointed mid-run is recovered from the reply files, not asked for again': async () => {
    const gen = await launched(generateResume())
    ok(gen.seen.childArgs.target === REPOINTED, `the last override wins over the launched target (${gen.seen.childArgs.target})`)
  },

  'a run resumed from those args holds the concession without re-judging it, and rechecks the open reviewer first': async () => {
    const probe = { judgePrompts: [], reviewRounds: [], prompts: [] }
    const gen = await launched(generateResume())
    const r = await runCompiledScript(
      stubGlobals({ args: gen.seen.childArgs, reviewersSay: { default: { A: clean, B: clean, C: clean } }, probe })
    )
    ok(probe.judgePrompts.length === 0, 'nothing is carried for a new ruling')
    ok(probe.reviewRounds[0]?.names.length === 1 && probe.reviewRounds[0].names[0] === 'A')
    ok(probe.prompts.some((p) => p.includes(defensesRead('A', gen.seen.childArgs.defensesPath))))
    ok(r.status === 'approved')
  },
}

export default suite(
  hasPython ? CASES : { 'the generator cases need python3, which is not installed': () => ok(true, 'skipped') }
)
