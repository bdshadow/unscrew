async function main() {
  const config = parseConfig(args)
  const run = Run.create(config)
  try {
    logDiscovery(config)
    logRunDials(config)
    seedResumeState(run)

    while (true) {
      const done = await runRound(run)
      if (done) return done
    }
  } catch (err) {
    return Envelope.of(run, 'failed', { reason: `uncaught error in the review: ${String(err)}` })
  }
}
