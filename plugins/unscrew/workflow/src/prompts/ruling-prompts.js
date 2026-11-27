function rulingPrompt(run, group, bundles) {
  return [
    roleIntro(run, group),
    targetBlock(run),
    readOnlyBlock(),
    alreadyConcededBlock(run, group),
    '## Defenses to judge',
    'Rather than changing the work, the author has defended these findings of yours. For EACH, decide whether the defense holds.',
    bundles.map((b) => defenseSection(b)).join('\n\n'),
    '## Your task now',
    'You MAY read the code/target to verify a defense. Do NOT hunt for new problems — judge ONLY these defenses.',
    `Accept when the justification genuinely resolves the finding, OR is an adequate "the author/user ` +
      `decided against this" rationale backed by a real reason. Reject when it is thin, vague, wrong, or ` +
      `unconvincing — and state exactly what stronger evidence would change your mind.`,
    `A defense that rests on a claim about the product — "these are coupled because the product couples ` +
      `them", "users always do X first", "this screen only ever shows one" — needs evidence for that claim: ` +
      `the design, a product decision, or code that enforces it. An assertion about the product, stated by ` +
      `the author, is not evidence of it. Reject and ask for the source.`,
    `An accepted defense is PERMANENT: the finding is settled and must not be resurfaced in later rounds ` +
      `unless the code materially changes. If the author defends it to you again, accept it again on the same grounds.`,
    writingAcceptedDefenses(run, group),
  ].join('\n\n')
}

function alreadyConcededBlock(run, group) {
  return [
    '## What has already been conceded',
    `Earlier rounds may have accepted defenses on these roles. Read them before you rule, so you can tell a ` +
      `fresh argument from one already granted, and so you know what is there to merge into:`,
    '',
    readDefensesCommand(run, group.items),
    '',
    'Empty output means nothing has been conceded on this role yet.',
  ].join('\n')
}

function writingAcceptedDefenses(run, group) {
  return [
    '### Recording what you accept',
    `The reviewer you are ruling for reads these files at the start of each of its future rounds, and takes them ` +
      `into account while reviewing. For EACH defense you accept, write one:`,
    '',
    ...group.items.map((item) => `    ${defensesDirFor(run, item.name)}/<short-name>.md    (for the \`${item.name}\` role)`),
    '',
    `\`mkdir -p\` the directory first — it may not exist yet. Name the file after the finding; you choose the name.`,
    `Keep each file SHORT. The reviewer reads all of its defenses every round, so write what the finding was and ` +
      `the operative reason it is settled, and nothing else — not a transcript of the defense, not your reasoning ` +
      `about it. If a defense you are accepting overlaps one already in that directory, edit or replace that file ` +
      `instead of adding a near-duplicate.`,
    `Write NOTHING for a defense you reject.`,
  ].join('\n')
}

function defenseSection(bundle) {
  return [
    `### Role: ${bundle.item.name}`,
    ...bundle.defenses.map((d, i) =>
      [`#### ${i + 1}. ${d.findingTitle}`, d.finding ? `Original finding: ${d.finding}` : '', `Author's defense: ${d.defense}`]
        .filter(Boolean)
        .join('\n')
    ),
  ].join('\n\n')
}
