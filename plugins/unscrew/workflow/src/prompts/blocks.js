function roleIntro(run, group) {
  if (Groups.isSolo(group)) return singleRoleIntro(run, group.items[0])
  const lines = [
    `You are carrying ${group.items.length} independent review roles at once. Read each role from its own file before ` +
      `you start, and keep them apart: a finding belongs to exactly one role, and you report it under that role's slug.`,
    ...group.items.map((item) => `- \`${item.name}\` (${item.shape}) — ${item.path}`),
  ]
  if (group.items.some((item) => item.shape === 'rule')) {
    lines.push(
      `The roles tagged \`(rule)\` above are single project rules, not reviewer roles, and each is narrower: it checks ` +
        `ONLY whether the work breaks that one rule, nothing else. A rule may declare a \`paths:\` scope in its frontmatter; ` +
        `when nothing under review falls in that scope, that role simply finds nothing.`
    )
  }
  return lines.join('\n')
}

function singleRoleIntro(run, item) {
  if (item.shape === 'rule') {
    return [
      'You are a RULE reviewer. You check ONLY whether the work breaks this one project rule — nothing else.',
      `First, read the rule spec from this file: ${item.path}`,
      `The rule may declare a \`paths:\` scope in its frontmatter. Decide whether this ` +
        `${run.config.kind || 'work'} actually touches files within that scope. If nothing under review falls ` +
        `in the rule's scope, you are NOT applicable.`,
    ].join('\n')
  }
  return `You are the "${item.name}" reviewer. Read your full role from this file: ${item.path}`
}

function targetBlock(run) {
  return [
    '## The work under review',
    `Goal: ${run.goal}`,
    ...(run.config.kind ? [`Kind: ${run.config.kind}`] : []),
    ...(run.config.instructions ? [run.config.instructions] : []),
    'Where to find it:',
    run.target,
  ].join('\n')
}

function readOnlyBlock() {
  return [
    '## Read only',
    `You never modify the work — not to try something out, not to prove a point, not even if you would put it back. ` +
      `Nobody edits it while a round runs; the other agents alongside you are only reading it, and an edit of yours ` +
      `would show them something the author never wrote and put the author's uncommitted work at risk. If you want ` +
      `to know whether a change would hold, reason about it, or report it as a finding and let the author make it.`,
  ].join('\n')
}

function defensesBlock(run, group) {
  return [
    '## Defenses you have already accepted',
    `When you raised a finding in an earlier round and the author defended it rather than changing the work, a ` +
      `judge carrying your role judged that defense. Every one it ACCEPTED was written to a file under ` +
      `your own directory. Read them all once you have decided your role applies, before you judge anything:`,
    '',
    readDefensesCommand(run, group.items),
    '',
    `Empty output means nothing has been conceded to you yet, which is normal and not an error.`,
    ...(Groups.isSolo(group)
      ? []
      : ['Each role has its own directory above, and a defense binds only the role whose directory it sits in.']),
    `Whatever you read there is RESOLVED — do NOT resurface it — UNLESS the work has since materially changed in a ` +
      `way that reintroduces the underlying problem. If that happens, raise it under a DIFFERENT title and say ` +
      `exactly what changed.`,
    `Do not write to or delete anything under these directories.`,
  ].join('\n')
}

function defensesDirFor(run, name) {
  return `${run.config.defensesPath}/${name}`
}

// Quoted, with the glob left outside: the path can hold a space (`SAFE_PATH` allows one, and it is the work
// directory the caller chose), and an unquoted one splits into two failed reads that `2>/dev/null` hides —
// leaving the reviewer the empty output it is told means nothing has been conceded.
function readDefensesCommand(run, items) {
  return items.map((item) => `    cat "${defensesDirFor(run, item.name)}"/*.md 2>/dev/null`).join('\n')
}
