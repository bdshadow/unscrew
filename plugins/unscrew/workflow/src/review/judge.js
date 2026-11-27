async function judge(run) {
  const pending = Run.takeNewDefenses(run)
  const live = rosteredDefenses(run, pending)
  const outcome = { rejected: [], acceptedCount: 0, crashed: [] }
  if (!live.length) return outcome

  phase('Check defenses')
  log(`Round ${run.round}: judging defenses for ${live.length} reviewer(s): ${live.map((l) => l.item.name).join(', ')}.`)

  const pendingFor = new Map(live.map((l) => [l.item.name, l.pending]))
  const groups = Groups.forItems(
    run,
    live.map((l) => l.item)
  )
  const results = await parallel(groups.map((g) => () => judgeGroup(run, g, pendingFor)))

  const perGroup = results.map((got, i) => got || { group: groups[i], crashed: true })

  for (const res of perGroup) {
    if (res.crashed) {
      outcome.crashed.push(
        ...res.group.items.flatMap((item) =>
          pendingFor.get(item.name).map((d) => ({ reviewer: item.name, findingTitle: d.findingTitle }))
        )
      )
      continue
    }
    const { acceptedCount, rejected } = rulingsFrom(res.decisions)
    outcome.acceptedCount += acceptedCount
    outcome.rejected.push(...rejected)
  }
  return outcome
}

function rosteredDefenses(run, newDefenses) {
  const byReviewer = new Map()
  for (const d of newDefenses) {
    if (!byReviewer.has(d.reviewer)) byReviewer.set(d.reviewer, [])
    byReviewer.get(d.reviewer).push(d)
  }

  const live = []
  for (const [name, pending] of byReviewer) {
    const item = run.config.roster.find((it) => it.name === name)
    if (item) live.push({ item, pending })
  }
  return live
}

async function judgeGroup(run, group, pendingFor) {
  const bundles = group.items.map((item) => ({ item, defenses: pendingFor.get(item.name) }))
  const result = await retryOnceIfFalsy(() =>
    agent(rulingPrompt(run, group, bundles), {
      schema: rulingSchema({ round: run.round, slugs: group.items.map((item) => item.name) }),
      phase: 'Check defenses',
      label: `r${run.round} judge:${Groups.tag(group)}`,
      model: group.model,
    })
  )
  return result ? { group, decisions: result.decisions } : null
}

async function retryOnceIfFalsy(fn) {
  const first = await fn()
  if (first) return first
  return await fn()
}

function rulingsFrom(decisions) {
  const rejected = decisions
    .filter((dec) => !dec.accepted)
    .map((dec) => ({ reviewer: dec.reviewer, findingTitle: dec.findingTitle, reason: dec.reason }))
  return { acceptedCount: decisions.length - rejected.length, rejected }
}
