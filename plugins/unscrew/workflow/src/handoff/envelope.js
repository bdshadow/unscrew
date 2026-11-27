const Envelope = {
  of(run, status, fields) {
    return {
      status,
      round: Run.currentRound(run),
      ...discoveryReport(run),
      ...(run.unreportedFindings.length ? { unreportedFindings: run.unreportedFindings } : {}),
      ...fields,
    }
  },

  approved(run, verdicts, { approvalFromEarlierRound = false } = {}) {
    const names = (pred) => verdicts.filter(pred).map((v) => v.reviewer)
    return Envelope.of(run, 'approved', {
      approvalGuidance: run.config.approvalGuidance,
      confirmingRounds: run.config.confirmingRounds,
      // May be < confirmingRounds when the review finishes on an earlier approval (see approved.md).
      confirmingRoundsActual: confirmingRoundsIn(run.approvalStreak),
      approvalFromEarlierRound,
      notApplicableReviewers: names((v) => v.skipped),
      approvedReviewers: names((v) => !v.skipped),
    })
  },

  nothingApplicable(run, verdicts) {
    const { kind, include } = run.config
    return Envelope.of(run, 'nothing-reviewed', {
      reason: kind
        ? `every reviewer judged itself not applicable to this ${kind}, so nothing was reviewed — the target, ` +
          `or the "instructions" of review kind "${kind}", probably does not describe work any of them recognise`
        : `every reviewer judged itself not applicable to this work, so nothing was reviewed — the reviewers ` +
          `selected with --include [${include.join(', ')}] probably do not cover work like this`,
      notApplicableReviewers: verdicts.map((v) => v.reviewer),
      action: kind
        ? `fix the "instructions" in review-kinds/${kind}.json, or the target, so reviewers can tell what ` +
          `they are looking at, then resume — or relaunch with --instructions.`
        : 'relaunch with an --include or a --kind that selects reviewers for this work.',
    })
  },

  stuck(run, reason, stuckReviewers, action) {
    return Envelope.of(run, 'failed', { reason, stuck: stuckReviewers, ...(action ? { action } : {}) })
  },

  unreachable(run, roundContext) {
    return Envelope.of(run, 'not-reachable', {
      ...roundContext,
      reason: `the caller never acknowledged the round ping, across long enough for the wait script to call it dead`,
      action:
        `Resume from the agent named \`${run.config.callerAgent}\` — the round pings are sent to ` +
        `\`${run.config.callerAgent}\`, so that agent must be the one answering them. A resume may name a ` +
        'different one with `--caller-agent`.',
    })
  },
}

function discoveryReport(run) {
  const { discovery } = run.config
  return {
    ...(discovery.rootsSeen.length ? { configRootsUsed: [...discovery.rootsSeen] } : {}),
    ...(discovery.rootsMissing.length ? { configRootsAbsent: [...discovery.rootsMissing] } : {}),
    ...(discovery.unusedIgnores.length ? { unusedIgnores: [...discovery.unusedIgnores] } : {}),
  }
}
