export const meta = {
  name: 'unscrew',
  description: 'An unscrew review of a target. Run it with the /unscrew:this skill; never use resumeFromRunId.',
  phases: [
    { title: 'Check defenses', model: 'opus' },
    { title: 'Review', model: 'opus' },
    { title: 'Wait for fixes', model: 'sonnet' },
  ],
}
