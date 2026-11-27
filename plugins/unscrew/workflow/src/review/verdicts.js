const Verdicts = {
  isOpen(v) {
    return !!v.agentFailed || v.outcome === 'changes-requested' || v.outcome === 'failed'
  },

  findingsOf(v) {
    return v.findings
  },

  fromCrash(run, name) {
    return { reviewer: name, round: run.round, agentFailed: true, findings: [] }
  },

  fromSkip(run, name) {
    return { reviewer: name, round: run.round, skipped: true, outcome: 'not-applicable', findings: [] }
  },
}
