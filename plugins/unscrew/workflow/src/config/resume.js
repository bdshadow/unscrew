function seedResumeState(run) {
  const resume = run.config.resume
  if (!resume) return
  log(`Resumed a dead run at round ${run.config.startRound}, inheriting its defenses at ${run.config.defensesPath}.`)
  if (!resume.openFindingReviewers.length) return

  const known = new Set(Run.rosterNames(run))
  const seeded = resume.openFindingReviewers.filter((n) => known.has(n))
  const unknown = resume.openFindingReviewers.filter((n) => !known.has(n))
  for (const name of seeded) Run.ensureReviewerState(run, name).hadOpenFindingsLastRound = true
  if (seeded.length) {
    log(
      `Resume: ${seeded.length} reviewer(s) carried over as still-open, so round ${run.config.startRound} ` +
        `rechecks just them first: ${seeded.join(', ')}. The rest run once those approve, and the review ` +
        `still needs a round in which every reviewer runs and approves to finish.`
    )
  }
  if (unknown.length) {
    log(
      `Resume: ignoring ${unknown.length} openFindingReviewers name(s) that are not among this run's reviewers: ` +
        `${unknown.join(', ')}.`
    )
  }
}
