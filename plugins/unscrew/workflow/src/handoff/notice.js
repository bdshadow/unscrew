const Notices = {
  rejected(run, entries) {
    run.notices.push(
      `REJECTED: ${entries.length} defense(s), from ${reviewerNameList(entries)}. Read the reason(s) from the journal.`
    )
  },

  crashedJudge(run, entries) {
    run.notices.push(
      `JUDGE CRASHED on ${entries.length} defense(s), from ${reviewerNameList(entries)}. ` +
        `A crashed judge leaves no journal record. Re-send the defense verbatim to retry.`
    )
  },

  crashedReviewers(run, names) {
    run.notices.push(
      `These reviewers CRASHED, so they have no journal record this round: ${names.join(', ')}. ` +
        `They re-run automatically next round.`
    )
  },

  whichReviewersRan(run, { ranPriorityOnly, priorityCount, restCount }) {
    if (!ranPriorityOnly) {
      run.notices.push(`REVIEWERS: all ${run.config.roster.length} ran this round.`)
      return
    }
    run.notices.push(
      `REVIEWERS: ${priorityCount} of ${run.config.roster.length} ran this round — the ones that had open findings ` +
        `last round. The other ${restCount} run again once these approve.`
    )
  },

  drain(run) {
    const drained = [...run.notices]
    run.notices.length = 0
    return drained
  },
}

// No finding/defense text here: auto-mode's classifier mistakes quoted findings for fabricated ones and fails the run.
function roundPing(run, headline, noticeLines = []) {
  const { round } = run
  return [
    `${WF_BANNER} ROUND ${round} — ${headline}`,
    ...noticeLines,
    `Read this round's results with the bundled read-journal.py parser on round ${round}, then reply as the ` +
      `\`unscrew:this\` skill describes. Re-read that skill if you no longer have it — the reply shape and the ` +
      `optional reply fields are there, not here.`,
  ].join('\n')
}

function unreportedNotice(waiting) {
  const withFindings = waiting.filter((f) => f.count)
  const withProblems = waiting.filter((f) => f.hasTechnicalProblems)
  const total = withFindings.reduce((sum, f) => sum + f.count, 0)
  return [
    ...(withFindings.length
      ? [
          `FINDINGS: ${total} finding(s) from ${reviewerNameList(withFindings)}, in round(s) ${roundList(withFindings)}. ` +
            `Fix or defend each finding, unless it is already gone.`,
        ]
      : []),
    ...(withProblems.length
      ? [`TECHNICAL PROBLEMS: reported by ${reviewerNameList(withProblems)}, in round(s) ${roundList(withProblems)}.`]
      : []),
  ]
}

function roundList(entries) {
  return [...new Set(entries.map((e) => e.round))].join(', ')
}

function reviewerNameList(entries) {
  return [...new Set(entries.map((e) => e.reviewer))].join(', ')
}
