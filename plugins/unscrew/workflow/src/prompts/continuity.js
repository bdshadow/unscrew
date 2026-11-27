const MAX_CARRIED_SUMMARY_CHARS = 8000

function continuityBlock(run, group) {
  if (Run.isConfirmingRound(run)) return ''
  const blocks = []
  for (const item of group.items) {
    const lines = reviewerContinuity(run.reviewers.get(item.name))
    if (!lines.length) continue
    blocks.push([Groups.isSolo(group) ? '' : `For the \`${item.name}\` role:`, ...lines].filter(Boolean).join('\n'))
  }
  if (!blocks.length) return ''
  return [
    '## Since you last looked',
    `You have reviewed this work before. Your role is unchanged and still covers the WHOLE target — ` +
      `what follows is context, NOT a narrowing of what to look at. Re-check anything you are not certain still holds.`,
    ...blocks,
  ].join('\n')
}

function reviewerContinuity(rs) {
  if (!rs) return []
  const lines = []
  if (rs.droppedSummaries) {
    lines.push(
      `${rs.droppedSummaries} earlier change ${rs.droppedSummaries === 1 ? 'summary was' : 'summaries were'} too long ` +
        `to carry and ${rs.droppedSummaries === 1 ? 'is' : 'are'} NOT below, so the log you are being given is ` +
        `incomplete. Re-review the whole target from scratch — do not assume anything you concluded last time still holds.`
    )
  }
  if (rs.pendingChangeSummaries.length) {
    lines.push('What the author says changed since your last pass:')
    lines.push(...rs.pendingChangeSummaries.map((s) => `- ${s}`))
  }
  if (rs.lastFindings.length) {
    lines.push(
      `Findings you raised on that pass: ${rs.lastFindings.map((t) => `"${t}"`).join(', ')}. Nobody has ` +
        `told you which of these were fixed — check each one yourself.`
    )
  }
  if (rs.notes) lines.push('Your own notes from that pass:', rs.notes)
  return lines
}

function carryChangeSummary(run, summary) {
  for (const item of run.config.roster) {
    const rs = Run.ensureReviewerState(run, item.name)
    rs.pendingChangeSummaries.push(summary)
    while (rs.pendingChangeSummaries.length > 1 && charsIn(rs.pendingChangeSummaries) > MAX_CARRIED_SUMMARY_CHARS) {
      rs.pendingChangeSummaries.shift()
      rs.droppedSummaries++
    }
  }
}

function charsIn(summaries) {
  return summaries.reduce((total, s) => total + s.length, 0)
}
