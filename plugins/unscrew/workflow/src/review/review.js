const REVIEW_ATTEMPTS = 2

async function runReviewers(run, items, passLabel) {
  if (!items.length) return []
  const groups = Groups.forItems(run, items)
  const labelFor = (group) => {
    const carried = passLabel === RECHECK_PASS ? Groups.openFindingsCarriedIn(run, group) : 0
    return `r${run.round} ${passLabel}${carried ? `·${carried}` : ''} review:${Groups.tag(group)}`
  }

  const perGroup = await parallel(groups.map((group) => () => runReview(run, group, labelFor(group))))
  // A group that `parallel` could not run (see workflow-runtime.md) is counted as crashed, so its
  // reviewers stay open rather than the round counting as though they had approved.
  const verdicts = perGroup.flatMap((got, i) => got || groups[i].items.map((item) => Verdicts.fromCrash(run, item.name)))
  rememberWhatEachReviewerSaw(run, verdicts)
  return verdicts
}

function rememberWhatEachReviewerSaw(run, verdicts) {
  for (const v of verdicts) {
    const rs = Run.ensureReviewerState(run, v.reviewer)
    const isOpen = Verdicts.isOpen(v)
    rs.hadOpenFindingsLastRound = isOpen
    rs.lastOpenCount = isOpen ? Verdicts.findingsOf(v).length : 0
    // A crashed reviewer never saw this round's material, so it is still owed the continuity below.
    if (v.agentFailed) continue
    rs.notes = v.notes || null
    rs.lastFindings = Verdicts.findingsOf(v).map((f) => f.title)
    rs.pendingChangeSummaries = []
    rs.droppedSummaries = 0
  }
}

async function runReview(run, group, label) {
  const returned = new Map()
  for (let attempt = 0; attempt < REVIEW_ATTEMPTS; attempt++) {
    const res = await agent(reviewPrompt(run, group), {
      schema: verdictSchema({ round: run.round, slugs: group.items.map((item) => item.name) }),
      phase: 'Review',
      label,
      model: group.model,
    })
    for (const v of (res && res.verdicts) || []) if (v && v.reviewer) returned.set(v.reviewer, v)
    if (group.items.every((item) => returned.has(item.name))) break
  }
  return group.items.map((item) => {
    const v = returned.get(item.name)
    if (!v) return Verdicts.fromCrash(run, item.name)
    const problems = v.technicalProblems ? { technicalProblems: v.technicalProblems } : {}
    if (v.outcome === 'not-applicable') return { ...Verdicts.fromSkip(run, item.name), ...problems }
    return { reviewer: item.name, round: run.round, outcome: v.outcome, findings: v.findings || [], notes: v.notes, ...problems }
  })
}
