import { ok, suite } from '../harness/assert.mjs'
import { MAX_RELAY_FAULTS, MAX_RELAYS_PER_ROUND, MAX_REPLY_RETRIES } from '../harness/limits.mjs'
import { runCompiledScript } from '../harness/run-workflow.mjs'
import { LAUNCH, clean, blocks, stubGlobals, cont, stop, WAITING } from '../harness/stubs.mjs'

export const name = 'handshake failure paths'

// How long one call may run before the runtime takes it away — see the workflow-runtime reference.
const BASH_TIMEOUT_CEILING_MS = 600000

const firstPingFlagIn = (prompt) => Number((/wait-for-reply\.sh" "[^"]+" "[^"]+" (\d)/.exec(prompt) || [])[1])

async function firstRelayPrompt(args = LAUNCH) {
  const probe = { relayPrompts: [] }
  await runCompiledScript(
    stubGlobals({
      args,
      reviewersSay: { default: { A: blocks('X'), B: clean } },
      replies: [stop],
      probe,
    })
  )
  return probe.relayPrompts[0] || ''
}

const sendsTo = (prompt) => (/`to` set to `([^`]+)`/.exec(prompt) || [])[1]

export default suite({
  'the relay addresses the ping to `main` when the launch named no caller agent': async () => {
    ok(sendsTo(await firstRelayPrompt()) === 'main')
  },

  'a launch that names a caller agent has its pings addressed there instead': async () =>
    // Without this a non-`main` agent cannot run a review at all: it launches the workflow and the pings
    // are delivered to an agent that never asked for them.
    ok(sendsTo(await firstRelayPrompt({ ...LAUNCH, callerAgent: 'reviewer-driver' })) === 'reviewer-driver'),

  'the caller agent is named in the unreachable envelope, so the resume goes back to the right agent': async () => {
    const r = await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH, callerAgent: 'reviewer-driver' },
        reviewersSay: { default: { A: blocks('X'), B: clean } },
        replies: [{ outcome: 'unreachable' }],
      })
    )
    ok(r.status === 'not-reachable' && /`reviewer-driver`/.test(r.action || ''), 'the action names the caller agent')
  },

  'a relay that carries back a reply lets the round act on it': async () => {
    const r = await runCompiledScript(
      stubGlobals({ args: LAUNCH, reviewersSay: { default: { A: blocks('X'), B: clean } }, replies: [stop] })
    )
    ok(r.status === 'stopped')
  },

  'the whole handshake for a round costs one relay agent when nothing goes wrong': async () => {
    const quiet = { agents: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: blocks('X'), B: clean } },
        replies: [stop],
        probe: quiet,
      })
    )
    const round1 = quiet.agents.filter((a) => a.phase === 'Wait for fixes' && /^r1 /.test(a.label))
    ok(round1.length === 1, `expected one handshake agent in round 1, got ${round1.length}`)
  },

  'a relay cut off mid-wait costs one relay, not the round': async () => {
    const cutOff = { agents: [] }
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('X'), B: clean }, default: { A: clean, B: clean } },
        replies: [WAITING, WAITING, cont],
        probe: cutOff,
      })
    )
    ok(r.status === 'approved')
    ok(cutOff.agents.filter((a) => a.phase === 'Wait for fixes' && /^r1 /.test(a.label)).length === 3)
  },

  'the wait script, not the workflow, decides the round is unreachable': async () => {
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: blocks('X'), B: clean } },
        replies: [{ outcome: 'unreachable' }],
      })
    )
    ok(r.status === 'not-reachable' && /never acknowledged/.test(r.reason || ''))
  },

  'and decides when the wait budget is spent': async () => {
    const budget = { agents: [] }
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: blocks('X'), B: clean } },
        replies: [{ outcome: 'gave-up' }],
        probe: budget,
      })
    )
    ok(r.status === 'no-reply')
    const relays = budget.agents.filter((a) => a.phase === 'Wait for fixes').length
    ok(relays === 1, `the round stopped when the script said to, not at the backstop (spent ${relays})`)
  },

  'a relay that never gets anywhere is not spawned forever': async () => {
    const forever = { agents: [] }
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: blocks('X'), B: clean } },
        probe: forever,
        faults: { relayScript: Array(60).fill(WAITING) },
      })
    )
    ok(r.status === 'no-reply')
    const spent = forever.agents.filter((a) => a.phase === 'Wait for fixes').length
    ok(spent === MAX_RELAYS_PER_ROUND, `the backstop bounded the round (spent ${spent})`)
  },

  'the first ping of the run says so; later pings do not': async () => {
    const deadlines = { relayPrompts: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('X'), B: clean }, 2: { A: blocks('X'), B: clean }, default: { A: clean, B: clean } },
        replies: [cont, cont],
        probe: deadlines,
      })
    )
    ok(firstPingFlagIn(deadlines.relayPrompts[0]) === 1, 'the first ping is flagged')
    ok(firstPingFlagIn(deadlines.relayPrompts[1]) === 0, 'the second is not')
  },

  'a correction ping is not the first ping of the run, so it is not flagged as one': async () => {
    const corrections = { relayPrompts: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('X'), B: clean }, default: { A: clean, B: clean } },
        replies: [{ replyJson: 'not json at all' }, cont],
        probe: corrections,
      })
    )
    const correction = corrections.relayPrompts.find((p) => /not valid JSON/.test(p)) || ''
    ok(firstPingFlagIn(correction) === 0, `the correction ping was flagged ${firstPingFlagIn(correction)}`)
  },

  'a torn or invalid reply is corrected by a re-ping rather than ending the review': async () => {
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('X'), B: clean }, default: { A: clean, B: clean } },
        replies: [{ replyJson: 'not json at all' }, cont],
      })
    )
    ok(r.status === 'approved')
  },

  'an unrecognised reply action is corrected by a re-ping': async () => {
    const unrecognised = { pings: [] }
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('X'), B: clean }, default: { A: clean, B: clean } },
        replies: [{ replyJson: '{"action":"maybe"}' }, cont],
        probe: unrecognised,
      })
    )
    ok(r.status === 'approved')
    ok(unrecognised.pings.some((p) => /`action` must be one of "continue", "stop"/.test(p)))
  },

  'a continue reply whose newDefenses is not an array does not end the review': async () => {
    const badDefenses = { pings: [] }
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('X'), B: clean }, default: { A: clean, B: clean } },
        replies: [{ replyJson: '{"action":"continue","newDefenses":"nope"}' }, cont],
        probe: badDefenses,
      })
    )
    ok(r.status === 'approved')
    ok(badDefenses.pings.some((p) => /must be a JSON array/.test(p)))
  },

  'a correction ping asks at its own reply path and its own ack path': async () => {
    // Reds if the retry attempt reuses the round's paths: the ack already exists from the first ping, so the
    // caller would have no way to signal receipt of the correction, and the script would not sweep for it.
    const acks = { relayPrompts: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('X'), B: clean }, default: { A: clean, B: clean } },
        replies: [{ replyJson: 'not json at all' }, cont],
        probe: acks,
      })
    )
    const correction = acks.relayPrompts.find((p) => /not valid JSON/.test(p)) || ''
    ok(/touch "[^"]*\.retry1"/.test(correction), `correction ping must name its own ack path: ${correction.slice(0, 400)}`)
    ok(/Write your reply to:\n {2}\S+\.retry1/.test(correction), 'and its own reply path')
  },

  'a reply body of literal null is re-pinged as a malformed non-object, not crashed into a failed envelope': async () => {
    // null-reply guard: without it the literal-null reply lands in main()'s catch as a failed envelope instead of re-pinging.
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('X'), B: clean }, default: { A: clean, B: clean } },
        replies: [{ replyJson: 'null' }, cont],
      })
    )
    ok(r.status === 'approved')
  },

  'a caller that never sends a usable reply ends the review with a resumable no-reply': async () => {
    const retries = { replyFiles: [] }
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: blocks('X'), B: clean } },
        probe: retries,
        faults: { callerRepeatsForever: 'nope' },
      })
    )
    ok(r.status === 'no-reply')
    ok(new Set(retries.replyFiles).size === MAX_REPLY_RETRIES, 'each retry asked at a path of its own')
  },

  'a permanently crashing relay bails out at MAX_RELAY_FAULTS, and ends no-reply rather than unreachable': async () => {
    const crashing = { agents: [] }
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: blocks('X'), B: clean } },
        probe: crashing,
        faults: { relayAlwaysCrashes: true },
      })
    )
    ok(r.status === 'no-reply')
    ok(crashing.agents.filter((a) => a.phase === 'Wait for fixes').length === MAX_RELAY_FAULTS)
  },

  'a round-2 relay crashing every time ends the run no-reply': async () => {
    const nullReplyBody = { agents: [] }
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('X'), B: clean }, 2: { A: blocks('X'), B: clean }, default: { A: clean, B: clean } },
        replies: [cont],
        probe: nullReplyBody,
        faults: { relayCrashesFromRound: 2 },
      })
    )
    ok(r.status === 'no-reply')
    ok(nullReplyBody.agents.filter((a) => a.phase === 'Wait for fixes' && /^r2 /.test(a.label)).length === MAX_RELAY_FAULTS)
  },

  'scattered relay crashes recover, so a reply after several dead relays still lands': async () => {
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { 1: { A: blocks('X'), B: clean }, default: { A: clean, B: clean } },
        faults: { relayScript: [...Array(9).fill(null), WAITING, ...Array(9).fill(null), cont] },
      })
    )
    ok(r.status === 'approved')
  },

  'the relay runs the shipped script and is told nothing it could tune': async () => {
    const command = /Run this exact command[^\n]*\n {2}(.+)/.exec(await firstRelayPrompt())
    ok(command, 'the relay is handed a command to run')
    ok(/wait-for-reply\.sh" "\S+" "\S+" [01]$/.test(command[1]), `the command carries paths and a flag: ${command[1]}`)
  },

  "the relay's Bash call cannot outlive what the runtime allows one call": async () => {
    const timeoutMs = Number((/timeout (\d+)/.exec(await firstRelayPrompt()) || [])[1])
    ok(timeoutMs <= BASH_TIMEOUT_CEILING_MS, `the call fits inside the ${BASH_TIMEOUT_CEILING_MS}ms ceiling (got ${timeoutMs})`)
  },
})
