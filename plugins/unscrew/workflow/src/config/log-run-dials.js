function logRunDials(config) {
  const { approvalGuidance, approvalGuidanceFrom, approvalStreakTarget, batchMode, batching } = config
  const guidance = approvalGuidance
    ? `Approval guidance from ${approvalGuidanceFrom}`
    : 'No approval guidance — each reviewer decides for itself'
  const batchNote = batchMode ? `, ${batching} roles per agent` : ''
  log(`${guidance}, ends after ${approvalStreakTarget} round(s) in a row in which every reviewer approves${batchNote}.`)
}
