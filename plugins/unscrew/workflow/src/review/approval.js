const Approval = {
  async settleApproval(run, verdicts) {
    if (everyReviewerSkipped(verdicts)) return settleAllSkipped(run, verdicts)
    run.approvingVerdicts = verdicts
    run.approvalStreak++
    const { approvalStreakTarget } = run.config
    const done = run.approvalStreak >= approvalStreakTarget
    log(
      `Round ${run.round}: every reviewer approved (round ${run.approvalStreak} of the ${approvalStreakTarget} ` +
        `needed). ${done ? 'The review is done.' : 'Running another round.'}`
    )
    return done ? Envelope.approved(run, verdicts) : null
  },
}

function everyReviewerSkipped(verdicts) {
  return verdicts.length > 0 && verdicts.every((v) => v.skipped)
}

function settleAllSkipped(run, verdicts) {
  if (run.approvalStreak > 0) {
    if (run.approvalStreak < run.config.approvalStreakTarget) {
      log(
        `Round ${run.round}: no reviewer applied in this confirming round, so the review finishes on the ` +
          `earlier approval — it rests on ${run.approvalStreak} round(s) in which every reviewer approved, fewer than the ` +
          `${run.config.approvalStreakTarget} that confirmingRounds=${run.config.confirmingRounds} asks for. ` +
          `Re-run if that matters.`
      )
    }
    return Envelope.approved(run, run.approvingVerdicts || verdicts, { approvalFromEarlierRound: true })
  }
  return Envelope.nothingApplicable(run, verdicts)
}
