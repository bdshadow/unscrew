import { ok, runningCase } from './assert.mjs'
import { runCompiledScript } from './run-workflow.mjs'
import { checkAgainstSchema, schemaViolations } from './schema-check.mjs'

export const finding = (title) => ({ title, detail: `what is wrong, as ${title} describes it` })
export const clean = { outcome: 'approved', findings: [] }
export const approvesWithFinding = (t) => ({ outcome: 'approved', findings: [finding(t)] })
export const blocks = (t) => ({ outcome: 'changes-requested', findings: [finding(t)] })
export const skips = { outcome: 'not-applicable', findings: [] }
export const crash = { __crash: true }
export const failed = { outcome: 'failed', findings: [], technicalProblems: 'COULD-NOT-REVIEW' }
export const withProblems = (verdict, technicalProblems) => ({ ...verdict, technicalProblems })
export const DEFENSES_PATH = '/tmp/v-defenses'
export const LAUNCH = {
  goal: 'G',
  target: '/r',
  kind: 'changes',
  replyPath: '/tmp/v.json',
  defensesPath: DEFENSES_PATH,
  systemRoot: '/sys',
}

// Built the way `readDefensesCommand` builds it: an assertion spelling the command out by hand drifts
// from the prompt the moment either changes.
export const defensesRead = (slug, root = DEFENSES_PATH) => `cat "${root}/${slug}"/*.md`
const slugForFile = (title) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'defense'

export const WAITING = { outcome: 'still-waiting' }
export const cont = { replyJson: '{"action":"continue","newDefenses":[]}' }
export const stop = { replyJson: '{"action":"stop"}' }

export const replying = (fields) => ({ replyJson: JSON.stringify({ action: 'continue', newDefenses: [], ...fields }) })

export const defending = (findingTitleByReviewer) =>
  replying({
    newDefenses: Object.entries(findingTitleByReviewer).map(([reviewer, findingTitle]) => ({
      reviewer,
      findingTitle,
      finding: `finding as ${reviewer} raised it`,
      defense: `defense ${reviewer} sent`,
    })),
  })

const kindJson = ({ description, instructions, approvalGuidance, reviewers, rawEntries, raw }) =>
  raw !== undefined
    ? raw
    : JSON.stringify({
        ...(description ? { description } : {}),
        ...(instructions ? { instructions } : {}),
        ...(approvalGuidance ? { approvalGuidance } : {}),
        reviewers: rawEntries || reviewers || [],
      })

export function configRoots({ plugin = {}, plugins = [{ name: 'plug', ...plugin }], user = {}, project = {} } = {}) {
  return {
    roots: [
      ...plugins.map(({ name, ...want }) => ({ ...rootOnDisk('plugin', `/${name}`, { specs: [], ...want }), name })),
      rootOnDisk('user', '/Users/someone/.claude', Object.keys(user).length ? { specs: [], ...user } : { absent: true }),
      rootOnDisk('project', '/proj/.claude', { description: 'D', enrols: ['A', 'B'], specs: ['A', 'B'], ...project }),
    ],
  }
}

function rootOnDisk(key, root, want) {
  if (want.absent) return { key, root, exists: false }
  return {
    key,
    root,
    exists: true,
    kindFiles: definesTheKind(want) ? [kindFileIn(want)] : [],
    files: (want.specs || []).map((installed) => specInstalledIn(root, installed)),
  }
}

const definesTheKind = (want) =>
  ['enrols', 'description', 'instructions', 'approvalGuidance', 'reviewersVerbatim', 'kindFileText'].some(
    (key) => want[key] !== undefined
  )

function kindFileIn(want) {
  return {
    slug: want.kind || 'changes',
    text: kindJson({
      description: want.description === null ? undefined : want.description,
      instructions: want.instructions,
      approvalGuidance: want.approvalGuidance,
      reviewers: want.enrols || [],
      rawEntries: want.reviewersVerbatim,
      raw: want.kindFileText,
    }),
  }
}

function specInstalledIn(root, installed) {
  const { slug, model, shape, categories = [], masked = false } = typeof installed === 'string' ? { slug: installed } : installed
  return {
    path: shape === 'rule' ? `${root}/rules/${slug}.reviewable.md` : `${root}/reviewers/${slug}.md`,
    categories,
    ...(model ? { model } : {}),
    masked,
  }
}

const rolesOf = (opts) => opts.schema.properties.verdicts.items.properties.reviewer.enum
const roundOf = (opts) => opts.schema.properties.round.const

function respondJudge(prompt, opts, { probe, faults }) {
  if (probe.judgePrompts) probe.judgePrompts.push(prompt)
  if (faults.judgeCrashes) return null
  const decisions = []
  for (const block of prompt.split('### Role: ').slice(1)) {
    const reviewer = block.split('\n')[0].trim()
    for (const m of block.matchAll(/^#### \d+\. (.+)$/gm)) {
      const rejected =
        faults.rejectEveryDefense ||
        (faults.rejectDefensesFrom || []).includes(reviewer) ||
        (faults.rejectDefensesFor || []).includes(m[1])
      decisions.push({
        reviewer,
        findingTitle: m[1],
        accepted: !rejected,
        reason: 'the judge reason',
        ...(rejected ? {} : { path: `${DEFENSES_PATH}/${reviewer}/${slugForFile(m[1])}.md` }),
      })
    }
  }
  return { round: roundOf(opts), decisions }
}

// `reviewersSay` is keyed by round number, with `default` standing in for any round not named.
function respondReview(prompt, opts, attempt, { probe, faults, reviewersSay }) {
  const r = roundOf(opts)
  const names = rolesOf(opts)
  if (probe.prompts) probe.prompts.push(prompt)
  if (probe.reviewPrompts) probe.reviewPrompts.push({ prompt, roles: names })
  if (probe.reviewRounds) probe.reviewRounds.push({ round: r, names })
  const table = reviewersSay[r] || reviewersSay.default
  const scriptOrClean = (n) => table[n] || clean
  if (names.some((n) => scriptOrClean(n).__crash)) return null
  const omit =
    faults.verdictMissingFor ||
    (faults.verdictMissingOnFirstAttempt && attempt === 1 ? faults.verdictMissingOnFirstAttempt : null)
  const kept = omit ? names.filter((n) => n !== omit) : names
  return {
    round: r,
    verdicts: kept.map((n) => {
      const said = scriptOrClean(n)
      return {
        reviewer: n,
        outcome: said.outcome || 'approved',
        findings: said.findings || [],
        ...(said.notes ? { notes: said.notes } : {}),
        ...(said.technicalProblems ? { technicalProblems: said.technicalProblems } : {}),
      }
    }),
  }
}

function recordHandshakeProbes(prompt, probe) {
  if (probe.pings) {
    const body = /<<<MESSAGE\n([\s\S]*)\nMESSAGE/.exec(prompt)
    if (body) probe.pings.push(body[1])
  }
  if (probe.relayPrompts) probe.relayPrompts.push(prompt)
  if (probe.replyFiles) {
    const named = /Write your reply to:\n {2}(\S+)/.exec(prompt)
    if (named) probe.replyFiles.push(named[1])
  }
}

function resolveScriptedReply(ctx) {
  const { faults, replies, relayScript } = ctx
  const asOutcome = (x) => (x && x.replyJson !== undefined && x.outcome === undefined ? { ...x, outcome: 'reply' } : x)
  if (relayScript) {
    const scripted = relayScript.shift()
    if (scripted !== undefined) return scripted === null ? null : asOutcome(scripted)
  }
  // Cycling not exhausting — a queue running dry lets the run finish for the wrong reason, passing any bound.
  if (faults.callerRepeatsForever && !replies.length) return asOutcome({ replyJson: faults.callerRepeatsForever })
  const queued = replies.shift()
  return queued === undefined ? WAITING : asOutcome(queued)
}

function respondHandshake(prompt, ctx) {
  const { probe, faults } = ctx
  if (faults.relayAlwaysCrashes) return null
  if (faults.relayCrashesFromRound) {
    const rm = /\.r(\d+)\.json/.exec(prompt)
    if (rm && +rm[1] >= faults.relayCrashesFromRound) return null
  }
  recordHandshakeProbes(prompt, probe)
  const relayed = resolveScriptedReply(ctx)
  return relayed === null ? null : { relayed }
}

async function respond(prompt, opts, attempt, ctx) {
  if (opts.phase === 'Check defenses') return respondJudge(prompt, opts, ctx)
  if (opts.phase === 'Review') return respondReview(prompt, opts, attempt, ctx)
  if (opts.phase === 'Wait for fixes') return respondHandshake(prompt, ctx)
  return {}
}

export function stubGlobals({ args, reviewersSay = { default: {} }, replies = [], probe = {}, discovery = {}, faults = {} }) {
  const ctx = {
    probe,
    faults,
    reviewersSay,
    replies: [...replies],
    relayScript: faults.relayScript ? [...faults.relayScript] : null,
  }
  const launchArgs =
    !args || typeof args !== 'object' || 'discovery' in args ? args : { ...args, discovery: configRoots(discovery) }
  const seen = new Map()
  const nthCall = (key) => {
    const n = (seen.get(key) || 0) + 1
    seen.set(key, n)
    return n
  }
  return {
    args: launchArgs,
    log: (m) => {
      if (probe.logs) probe.logs.push(m)
    },
    phase: () => {},
    // Matches the runtime; see workflow-runtime.md on `parallel`.
    parallel: (thunks) =>
      Promise.all(
        thunks.map((f) =>
          Promise.resolve()
            .then(f)
            .then(
              (v) => v,
              () => null
            )
        )
      ),
    agent: async (prompt, opts) => {
      if (probe.agents) {
        probe.agents.push({ phase: opts.phase, label: opts.label, model: opts.model, schema: opts.schema, prompt })
      }
      // The API refuses a tool schema whose TOP level carries one of these — nested ones are fine — and
      // refuses it every attempt.
      for (const combinator of ['oneOf', 'anyOf', 'allOf']) {
        if (opts.schema && combinator in opts.schema) {
          schemaViolations.add(`${opts.phase} schema has a top-level ${combinator}, which the API rejects (in: ${runningCase()})`)
        }
      }
      if (faults.agentThrowsIn === opts.phase) throw new Error(`injected ${opts.phase} failure`)
      const attempt = nthCall(`${opts.phase}|${opts.label}`)
      if ((faults.firstAttemptCrashesIn || []).includes(opts.phase) && attempt === 1) return null
      const reply = await respond(prompt, opts, attempt, ctx)
      const stray = faults.allowSchemaViolation ? [] : checkAgainstSchema(reply, opts.schema, opts.phase)
      for (const field of stray) schemaViolations.add(`${field} (in: ${runningCase()})`)
      return reply
    },
  }
}

export async function launchIsRefused(brokenArgs, expectedMessage) {
  const args = typeof brokenArgs === 'string' ? brokenArgs : { ...LAUNCH, ...brokenArgs }
  try {
    await runCompiledScript(stubGlobals({ args }))
  } catch (err) {
    return ok(expectedMessage.test(err.message), `refused with: ${err.message}`)
  }
  ok(false, `the launch was accepted, but ${expectedMessage} should have refused it`)
}
