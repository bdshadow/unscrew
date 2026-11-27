import { allOf, noneOf, ok, suite } from '../harness/assert.mjs'
import { runCompiledScript } from '../harness/run-workflow.mjs'
import { LAUNCH, clean, blocks, configRoots, launchIsRefused, stubGlobals, stop, WAITING } from '../harness/stubs.mjs'

export const name = 'config roots: precedence, merging and reporting'

export default suite({
  'no agent is spawned to find the roster — the scan arrives inlined in the launch args': async () => {
    const spawned = { agents: [] }
    const r = await runCompiledScript(
      stubGlobals({ args: LAUNCH, reviewersSay: { default: { A: clean, B: clean } }, probe: spawned })
    )
    ok(r.status === 'approved')
    ok(noneOf(spawned.agents, (a) => a.phase === 'Discover'))
    ok(allOf(spawned.agents, (a) => ['Review', 'Check defenses', 'Wait for fixes'].includes(a.phase)))
  },

  'a reviewer both roots define is taken from the later root, and the earlier copy never runs': async () => {
    const probe = { prompts: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: clean, B: clean } },
        probe,
        discovery: { plugin: { enrols: ['A', 'C'], specs: ['A', 'C'] } },
      })
    )
    ok(probe.prompts.some((p) => p.includes('/proj/.claude/reviewers/A.md')))
    ok(noneOf(probe.prompts, (p) => p.includes('/plug/reviewers/A.md')))
  },

  "a reviewer only an earlier root defines still runs, so both roots' kinds merge": async () => {
    const probe = { prompts: [] }
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: clean, B: clean } },
        probe,
        discovery: { plugin: { enrols: ['A', 'C'], specs: ['A', 'C'] } },
      })
    )
    ok(r.status === 'approved' && r.approvedReviewers?.length === 3, 'A and B from the project kind, C from the plugin one')
    ok(probe.prompts.some((p) => p.includes('/plug/reviewers/C.md')))
  },

  'a config root that does not exist is named in the envelope rather than passed over in silence': async () => {
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: clean, B: clean } },
        discovery: { plugin: { enrols: ['A', 'C'], specs: ['A', 'C'] } },
      })
    )
    ok(r.configRootsAbsent?.includes('/Users/someone/.claude'), 'the user root is the one nobody created')
    ok(
      r.configRootsUsed?.length === 2 && r.configRootsUsed.includes('/plug') && r.configRootsUsed.includes('/proj/.claude'),
      'and those two are the only roots it used — a root reported absent must not also be reported used'
    )
  },

  'the middle root overrides the root below it and is itself overridden by the one above': async () => {
    const layered = { prompts: [], logs: [] }
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: clean, B: clean, C: clean, U: clean } },
        probe: layered,
        discovery: {
          plugin: { enrols: ['A', 'C'], specs: ['A', 'C'] },
          user: { enrols: ['U'], specs: ['U', 'C'] },
        },
      })
    )
    ok(r.status === 'approved' && r.approvedReviewers?.length === 4)
    ok(
      layered.prompts.some((p) => p.includes('/Users/someone/.claude/reviewers/U.md')),
      'the user root adds one of its own'
    )
    ok(
      layered.prompts.some((p) => p.includes('/Users/someone/.claude/reviewers/C.md')) &&
        noneOf(layered.prompts, (p) => p.includes('/plug/reviewers/C.md')),
      'and overrides the plugin copy of C'
    )
    ok(
      layered.prompts.some((p) => p.includes('/proj/.claude/reviewers/A.md')) &&
        noneOf(layered.prompts, (p) => p.includes('/plug/reviewers/A.md')),
      'while the project root still wins over both'
    )
  },

  'an overridden reviewer copy is logged, so a shadowed file is never a silent surprise': async () => {
    const layered = { logs: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: clean, B: clean, C: clean, U: clean } },
        probe: layered,
        discovery: {
          plugin: { enrols: ['A', 'C'], specs: ['A', 'C'] },
          user: { enrols: ['U'], specs: ['U', 'C'] },
        },
      })
    )
    ok(
      layered.logs.some((l) =>
        new RegExp(
          `Override: "C" is taken from /Users/someone/\\.claude/reviewers/C\\.md; ` +
            `the copy in /plug/reviewers/C\\.md is ignored entirely`
        ).test(l)
      ),
      'the log names both the winner and the copy it displaced'
    )
  },

  'two files in one root claiming the same slug refuses to start instead of one silently winning': () =>
    launchIsRefused(
      { discovery: configRoots({ project: { specs: ['A', { slug: 'A', shape: 'rule' }] } }) },
      /same reviewer slug/
    ),

  'a dotted spec filename keeps its dots as the slug, even when the last segment names a model': async () => {
    const probe = { agents: [] }
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { 'foo.sonnet': clean, B: clean } },
        probe,
        discovery: { project: { enrols: ['foo.sonnet', 'B'], specs: ['foo.sonnet', 'B'] } },
      })
    )
    ok(r.status === 'approved' && r.approvedReviewers?.includes('foo.sonnet'))
    ok(!probe.agents.some((a) => a.model === 'sonnet'))
  },

  'a `*` reviewer list picks up every spec file across every root': async () => {
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: clean, B: clean } },
        discovery: { plugin: { specs: ['C'] }, project: { enrols: ['*'] } },
      })
    )
    ok(r.status === 'approved' && r.approvedReviewers?.length === 3)
  },

  'two plugin roots both contribute their reviewers and their lists for the kind': async () => {
    const probe = { prompts: [] }
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: clean, B: clean, C: clean, D: clean } },
        probe,
        discovery: {
          plugins: [
            { name: 'p1', enrols: ['C'], specs: ['C'] },
            { name: 'p2', enrols: ['D'], specs: ['D'] },
          ],
        },
      })
    )
    ok(r.status === 'approved' && r.approvedReviewers?.length === 4, JSON.stringify(r.approvedReviewers))
    ok(probe.prompts.some((p) => p.includes('/p1/reviewers/C.md')) && probe.prompts.some((p) => p.includes('/p2/reviewers/D.md')))
  },

  'the same reviewer slug in two plugin roots refuses to start, naming both plugins': () =>
    launchIsRefused(
      {
        discovery: configRoots({
          plugins: [
            { name: 'p1', specs: ['C'] },
            { name: 'p2', specs: ['C'] },
          ],
        }),
      },
      /"C".* p1 and p2/
    ),

  'two plugin roots both describing the kind refuses to start, naming both plugins': () =>
    launchIsRefused(
      {
        discovery: configRoots({
          plugins: [
            { name: 'p1', description: 'P1-D' },
            { name: 'p2', description: 'P2-D' },
          ],
        }),
      },
      /"description".* p1 and p2/
    ),

  'two plugin roots both giving the kind instructions refuses to start, naming both plugins': () =>
    launchIsRefused(
      {
        discovery: configRoots({
          plugins: [
            { name: 'p1', instructions: 'P1-I' },
            { name: 'p2', instructions: 'P2-I' },
          ],
        }),
      },
      /"instructions".* p1 and p2/
    ),

  "project prose still overrides a plugin root's prose": async () => {
    const probe = { prompts: [], logs: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: clean, B: clean, C: clean } },
        probe,
        discovery: {
          plugins: [
            { name: 'p1', description: 'P1-D', instructions: 'P1-I' },
            { name: 'p2', enrols: ['C'], specs: ['C'] },
          ],
          project: { instructions: 'PROJ-I' },
        },
      })
    )
    ok(allOf(probe.prompts, (p) => p.includes('PROJ-I')) && noneOf(probe.prompts, (p) => p.includes('P1-I')))
    ok(probe.logs.some((l) => /"description" field is taken from \/proj\/\.claude; the one in \/p1 is ignored/.test(l)))
  },

  'a launch with no plugin root at all runs on the other roots': async () => {
    const r = await runCompiledScript(
      stubGlobals({ args: LAUNCH, reviewersSay: { default: { A: clean, B: clean } }, discovery: { plugins: [] } })
    )
    ok(r.status === 'approved' && r.approvedReviewers?.length === 2, JSON.stringify(r))
  },

  'the relay runs the wait script from the system root': async () => {
    const probe = { relayPrompts: [] }
    await runCompiledScript(
      stubGlobals({ args: LAUNCH, reviewersSay: { default: { A: blocks('X'), B: clean } }, replies: [stop], probe })
    )
    ok(
      probe.relayPrompts.length > 0 && allOf(probe.relayPrompts, (p) => p.includes('sh "/sys/workflow/relay/wait-for-reply.sh"'))
    )
  },

  'each malformed discovery is rejected at launch, naming what is wrong with it': async () => {
    const root = (key, extra = {}) => ({ key, root: `/${key}`, exists: true, kindFiles: [], files: [], ...extra })
    for (const [bad, expect] of [
      [undefined, /`discovery` is required.*make-workflow\.py/s],
      [{ roots: 'later' }, /`discovery` → `roots` must be a JSON array.*make-workflow\.py/s],
      [[root('plugin')], /`discovery` must be a JSON object.*make-workflow\.py/s],
      [{ roots: [root('plugin'), root('bogus')] }, /`roots` entry 2 → `key` must be one of "plugin", "user", "project"/],
      [{ roots: [root('plugin'), root('user'), root('user')] }, /same root key twice/],
      [{ roots: [root('project'), root('plugin')] }, /out of precedence order/],
      [{ roots: [root('plugin'), root('project'), root('user')] }, /out of precedence order/],
      [{ roots: [{ key: 'plugin', root: 'relative/path', exists: true }] }, /`root` must match \/\^\\\/\//],
      [{ roots: [{ key: 'plugin', root: '~/.claude', exists: true }] }, /`root` must match \/\^\\\/\//],
      [{ roots: [{ key: 'plugin', root: '${CLAUDE_PLUGIN_ROOT}', exists: true }] }, /`root` must match \/\^\\\/\//],
      [{ roots: [{ key: 'plugin', root: '/plug' }] }, /`roots` entry 1 → `exists` is required/],
      [{ roots: [root('plugin', { kindFiles: [{ slug: 'changes' }] })] }, /`kindFiles` entry 1 → `text` is required/],
      [{ roots: [root('plugin', { files: [{ path: 'reviewers/A.md' }] })] }, /`files` entry 1 → `path` must match/],
      [
        { roots: [{ key: 'plugin', root: '/plug', exists: false, kindFiles: [], files: [] }] },
        /as a JSON object with key, name, root, exists=false: unknown field\(s\) `kindFiles`, `files`/,
      ],
      [
        { roots: [{ key: 'plugin', root: '/plug', exists: true }] },
        /as a JSON object with key, name, root, exists=true, kindFiles, files: .*`kindFiles` is required/,
      ],
    ]) {
      try {
        await runCompiledScript(
          stubGlobals({ args: { ...LAUNCH, discovery: bad }, reviewersSay: { default: { A: clean, B: clean } } })
        )
        ok(false)
      } catch (e) {
        ok(expect.test(e.message), `${JSON.stringify(bad)} → ${e.message}`)
      }
    }
  },

  'the ping never repeats the config-root paths': async () => {
    const rootsPing = { pings: [] }
    await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH },
        reviewersSay: { default: { A: blocks('X'), B: clean } },
        replies: [WAITING, stop],
        probe: rootsPing,
      })
    )
    const rootsPingText = rootsPing.pings.join('\n')
    ok(rootsPing.pings.length > 0 && !/\/plug|\/proj\/\.claude/.test(rootsPingText))
  },
})
