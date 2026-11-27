function logDiscovery(config) {
  const { roster, discovery, kind } = config
  const kindLabel = kind ? `Review kind "${kind}"` : 'No review kind'
  log(
    `${kindLabel}: ${roster.length} reviewer(s) (${roster.filter((item) => item.shape === 'reviewer').length} ` +
      `reviewer + ${roster.filter((item) => item.shape === 'rule').length} rule) from ${discovery.rootsSeen.length} ` +
      `config root(s): ${discovery.rootsSeen.join(', ')}.`
  )
  if (discovery.rootsMissing.length) {
    log(`Config root(s) not present, so they contributed nothing: ${discovery.rootsMissing.join(', ')}.`)
  }
  if (discovery.unusedIgnores.length) {
    log(`Ignored but never selected: ${discovery.unusedIgnores.join(', ')}, so ignoring them removed nothing.`)
  }
  for (const override of discovery.shadowedReviewers) {
    log(
      `Override: "${override.name}" is taken from ${override.using}; the copy in ${override.shadowed.join(' and ')} ` +
        `is ignored entirely.`
    )
  }
  for (const [key, from] of Object.entries(discovery.proseOverrides)) {
    if (from.displaced.length)
      log(
        `Override: the kind's "${key}" field is taken from ${from.root}; the one in ` +
          `${from.displaced.join(' and ')} is ignored entirely.`
      )
  }
}
