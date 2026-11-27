const MAX_STUCK_ROUNDS = 3

const Run = {
  create(config) {
    return {
      config,
      round: config.startRound - 1,
      goal: config.goal,
      target: config.target,
      runAllReviewers: false,
      newDefenses: [],
      reviewers: new Map(),
      stuckRounds: 0,
      approvalStreak: 0,
      unreportedFindings: [],
      approvingVerdicts: null,
      ackProven: false,
      relayCrashesInARow: 0,
      notices: [],
    }
  },

  ensureReviewerState(run, name) {
    if (!run.reviewers.has(name)) {
      run.reviewers.set(name, {
        hadOpenFindingsLastRound: false,
        lastOpenCount: 0,
        notes: null,
        lastFindings: [],
        pendingChangeSummaries: [],
        droppedSummaries: 0,
      })
    }
    return run.reviewers.get(name)
  },

  recordUnreported(run, verdicts) {
    for (const v of verdicts) {
      if (v.agentFailed) continue
      const count = Verdicts.findingsOf(v).length
      if (!count && !v.technicalProblems) continue
      const flag = v.technicalProblems ? { hasTechnicalProblems: true } : {}
      run.unreportedFindings.push({ round: run.round, reviewer: v.reviewer, count, ...flag })
    }
  },

  recordProgress(run, madeProgress) {
    run.stuckRounds = madeProgress ? 0 : run.stuckRounds + 1
  },

  isStuckTooLong(run) {
    return run.stuckRounds >= MAX_STUCK_ROUNDS
  },

  takeRunAllReviewers(run) {
    const asked = run.runAllReviewers
    run.runAllReviewers = false
    return asked
  },

  takeNewDefenses(run) {
    const pending = run.newDefenses
    run.newDefenses = []
    return pending
  },

  currentRound(run) {
    return Math.max(run.round, run.config.startRound)
  },

  rosterNames(run) {
    return run.config.roster.map((item) => item.name)
  },

  isConfirmingRound(run) {
    return run.approvalStreak > 0
  },

  hadOpenFindings(run, item) {
    const rs = run.reviewers.get(item.name)
    return !!rs && rs.hadOpenFindingsLastRound
  },
}
