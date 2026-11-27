function reviewPrompt(run, group) {
  return [
    roleIntro(run, group),
    targetBlock(run),
    readOnlyBlock(),
    researchBlock(),
    defensesBlock(run, group),
    continuityBlock(run, group),
    '## Your task now',
    `First decide whether your role applies to this target at all. Judge that against the target as it stands RIGHT NOW — ` +
      `a role that did not apply to an earlier version may apply to this one. If it does not apply, return ` +
      `\`not-applicable\` and stop there; you are counted clean and nothing further is expected of you.`,
    'If it does apply, read your accepted defenses as described above, then gather what you need and review.',
    roleInstructions(group),
    approvalBlock(run),
  ]
    .filter(Boolean)
    .join('\n\n')
}

function researchBlock() {
  return [
    '## Gathering context',
    'You start with no context beyond this prompt. Gather what your role needs before you judge anything.',
    `Read directly with Read/Grep/Glob when you need to see exact code. For a broad sweep — "where is X ` +
      `used", "what does this subsystem look like" — you can delegate to a cheap read-only researcher so ` +
      `its report, rather than the raw files, lands in your context:`,
    '',
    `    claude -p --agent Explore --model haiku --permission-mode auto --output-format text "<what you ` +
      `need, with absolute paths>"`,
    '',
    'Two things about that command you cannot infer:',
    `- Add \`--add-dir <path>\` for ANY path outside your current working directory, right after \`-p\` and never just ` +
      `before the prompt: it takes several values and would swallow the prompt. Without it the researcher refuses to read ` +
      `and hands back a request for permission instead of a report. The work under review is often a worktree ` +
      `or a separate repository, so this is the common case, not the rare one.`,
    '- It is a fresh session. It costs real tokens and takes upwards of ten seconds to spin up, so ask for something worth ' +
      'a round trip.',
    '',
    `Reading everything yourself is a perfectly good choice. Delegate only when it genuinely saves you ` +
      `from filling up on material you do not need in full.`,
  ].join('\n')
}

function roleInstructions(group) {
  if (!Groups.isSolo(group)) {
    return (
      `Report only findings that fall inside one of your roles, and file each under the role it ` +
      `belongs to. A problem no role of yours covers is not yours to report.`
    )
  }
  return group.items[0].shape === 'rule'
    ? "Anything outside your one rule is another reviewer's to report, not yours."
    : 'Report only findings within your role.'
}

function approvalBlock(run) {
  const guidance = run.config.approvalGuidance
  return [
    `Then set your \`outcome\`. Report findings whether or not you approve: approving does not mean ` +
      `staying silent, and a finding you raise while approving is still read and acted on. Withholding ` +
      `approval is what sends the work back for another round with you.`,
    guidance
      ? `When to approve, for this review:\n${guidance}`
      : `Nobody has told you when to approve. Decide from your own role and the work in front of you whether it ` +
        `is good enough to go ahead, and say so.`,
  ].join('\n\n')
}
