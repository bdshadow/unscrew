async function askCallerWhatToDo(run, headline, roundContext = {}) {
  const message = roundPing(run, headline, [...unreportedNotice(run.unreportedFindings), ...Notices.drain(run)])
  const { outcome, reply } = await handshake(run, message)
  if (outcome === 'unreachable') return Envelope.unreachable(run, roundContext)
  if (outcome === 'lost')
    return Envelope.of(run, 'no-reply', {
      ...roundContext,
      reason: 'no usable reply to the round handshake',
    })
  run.unreportedFindings = []
  if (reply.action === 'stop') return Envelope.of(run, 'stopped', { ...roundContext, reason: 'the caller ended the review' })
  applyReply(run, reply)
  return null
}

function applyReply(run, reply) {
  if (reply.runAllReviewers !== undefined) run.runAllReviewers = reply.runAllReviewers
  const changed = []
  if (reply.target !== undefined) {
    run.target = reply.target
    changed.push('repointed the target')
  }
  if (reply.goal !== undefined) {
    run.goal = reply.goal
    changed.push('restated the goal')
  }
  if (reply.changeSummary !== undefined) {
    carryChangeSummary(run, reply.changeSummary)
    log(`Round ${run.round}: carrying the caller's change summary to every reviewer until it next runs.`)
  }
  if (changed.length) {
    log(`Round ${run.round}: caller ${changed.join(' and ')}; every reviewer from the next round on reads the new one.`)
  }
  run.newDefenses = reply.newDefenses || []
}

function classifyReply(run, replyText) {
  let reply
  try {
    reply = JSON.parse(replyText)
  } catch {
    return { rejection: Corrections.notJson() }
  }
  const problems = checkValue(reply, replySpec(run), { path: 'the reply' })
  if (problems.length) return { rejection: Corrections.malformedFields(problems) }
  return { reply }
}

function replySpec(run) {
  return {
    required: true,
    type: 'object',
    shape: {
      action: { required: true, enum: ['continue', 'stop'] },
      newDefenses: {
        type: 'array',
        each: {
          type: 'object',
          shape: {
            reviewer: { required: true, enum: Run.rosterNames(run) },
            findingTitle: { required: true, type: 'nonEmptyString' },
            finding: { type: 'string' },
            defense: { required: true, type: 'nonEmptyString' },
          },
        },
      },
      runAllReviewers: { type: 'boolean' },
      goal: { type: 'nonEmptyString' },
      target: { type: 'nonEmptyString' },
      changeSummary: { type: 'nonEmptyString' },
    },
    oneOf: [
      { type: 'object', shape: { action: { required: true, const: 'stop' } } },
      {
        type: 'object',
        shape: {
          action: { required: true, const: 'continue' },
          newDefenses: {},
          runAllReviewers: {},
          goal: {},
          target: {},
          changeSummary: {},
        },
      },
    ],
  }
}

const Corrections = {
  notJson() {
    return {
      log: 'reply was not valid JSON',
      correction: 'NOTE: your previous reply was not valid JSON. Write the reply file again as valid JSON.',
    }
  },

  malformedFields(problems) {
    return {
      log: `reply had ${problems.length} malformed field(s)`,
      correction:
        `NOTE: your previous reply was rejected and NOTHING in it was applied. Fix these and write the ` +
        `reply file again:\n${problems.map((p) => `  - ${p}`).join('\n')}`,
    }
  },
}
