const MAX_RELAY_FAULTS = 10

const MAX_REPLY_RETRIES = 3

// The runtime's ceiling for one call. The wait script sizes its window to finish inside it — see
// reference/workflow-runtime.md in the internals skill.
const RELAY_TIMEOUT_MS = 600000

const MAX_RELAYS_PER_ROUND = 100

async function handshake(run, message) {
  phase('Wait for fixes')
  const firstHandshake = !run.ackProven
  const baseReply = run.config.replyFileFor(run.round)
  const baseAck = run.config.ackFileFor(run.round)
  const pingFor = (body, replyFile, ackFile, { isFirstPing }) =>
    [ackInstructions(run, ackFile, { isFirstPing }), body, `Write your reply to:\n  ${replyFile}`].join('\n')

  let correction = ''
  for (let attempt = 0; attempt < MAX_REPLY_RETRIES; attempt++) {
    const replyFile = attempt === 0 ? baseReply : `${baseReply}.retry${attempt}`
    const ackFile = attempt === 0 ? baseAck : `${baseAck}.retry${attempt}`
    const isFirstPing = firstHandshake && attempt === 0
    const msg = pingFor(correction || message, replyFile, ackFile, { isFirstPing })
    const { outcome, replyText } = await awaitReply(run, replyFile, ackFile, msg, { isFirstPing })
    if (outcome === 'unreachable') return { outcome: 'unreachable' }
    if (outcome === 'gave-up') return { outcome: 'lost' }
    run.ackProven = true
    const { reply, rejection } = classifyReply(run, replyText)
    if (reply) return { outcome: 'reply', reply }
    log(`Round ${run.round}: ${rejection.log}; re-pinging for a corrected reply.`)
    correction = rejection.correction
  }
  log(`Round ${run.round}: caller sent an unusable reply ${MAX_REPLY_RETRIES} times — ending the review.`)
  return { outcome: 'lost' }
}

async function awaitReply(run, replyFile, ackFile, message, { isFirstPing }) {
  for (let attempt = 0; attempt < MAX_RELAYS_PER_ROUND; attempt++) {
    const relayed = (await callRelay(run, replyFile, ackFile, message, { isFirstPing, attempt }))?.relayed
    if (!relayed) {
      if (++run.relayCrashesInARow >= MAX_RELAY_FAULTS) return { outcome: 'gave-up' }
      continue
    }
    run.relayCrashesInARow = 0
    if (relayed.outcome === 'reply' && typeof relayed.replyJson === 'string') {
      return { outcome: 'reply', replyText: relayed.replyJson }
    }
    if (relayed.outcome === 'unreachable') return { outcome: 'unreachable' }
    if (relayed.outcome === 'gave-up') return { outcome: 'gave-up' }
  }
  return { outcome: 'gave-up' }
}

function ackInstructions(run, ackFile, { isFirstPing }) {
  const deadline = !isFirstPing
    ? ''
    : ` Do it immediately — this is this run's first ping${
        run.config.startRound > 1 ? ` (the run resumed at round ${run.config.startRound})` : ''
      }, so if no ack appears within the first half-hour or so the review assumes the channel is dead and ` +
      `stops. Later rounds have no such deadline.`
  return (
    `FIRST, before anything else, confirm you received this ping: run \`touch "${ackFile}"\`.${deadline} Until ` +
    `that file exists you will be re-pinged; once it does the review waits quietly, so then take all the time you ` +
    `need on the work below. If you see the same ping twice, dedup on the "Write your reply to" path — a ping ` +
    `naming a NEW path is a fresh request, not a duplicate, and needs its own ack and its own reply.`
  )
}
