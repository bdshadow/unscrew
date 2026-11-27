const NO_REVIEWER_PLUGIN =
  'no reviewer plugin is registered in this session: $UNSCREW_PLUGIN_ROOTS is empty or its paths do not exist. ' +
  'Enable a reviewer plugin and start a new session, or relaunch with --plugin-root.'

function refuseUnusableRoster({ kind, include }, resolved) {
  const { unknownNames, missingDescription } = resolved
  const refusal = (reason, action) => new Error(`${WF}: ${reason} — ${action}`)
  const unlessNoPlugin = (action) =>
    resolved.noPluginRoot ? `${NO_REVIEWER_PLUGIN} Only if no plugin's reviewers are meant to run: ${action}` : action

  if (resolved.collisions.length) {
    throw refusal(
      'two spec files in one config root map to the same reviewer slug, so neither can win: ' +
        resolved.collisions.map((c) => `"${c.slug}" in ${c.root} ← ${c.paths.join(' + ')}`).join('; '),
      `rename the colliding files so each maps to a unique slug, then relaunch.`
    )
  }
  if (resolved.pluginClashes.length) {
    throw refusal(
      `two plugins define the same thing, so neither can win: ${resolved.pluginClashes.join('; ')}`,
      `disable one of the two plugins, then relaunch.`
    )
  }
  if (resolved.kindErrors.length) {
    throw refusal(
      `review kind "${kind}" could not be read: ` + resolved.kindErrors.map((e) => `${e.root} — ${e.error}`).join('; '),
      `fix review-kinds/${kind}.json, then relaunch.`
    )
  }
  if (kind && !resolved.kindDefined) {
    throw refusal(
      `no review kind named "${kind}" — no review-kinds/${kind}.json in any config root`,
      unlessNoPlugin(
        `relaunch with a kind that exists` +
          `${resolved.availableKinds.length ? ` (${resolved.availableKinds.join(', ')})` : ''}, ` +
          `or add review-kinds/${kind}.json first.`
      )
    )
  }
  if (resolved.categoryReviewerClashes.length) {
    throw refusal(
      `${resolved.categoryReviewerClashes.map((name) => `"${name}"`).join(', ')} is both a category and a reviewer ` +
        `slug, so a selection naming it is ambiguous`,
      `rename the reviewer or the category, then relaunch.`
    )
  }
  if (unknownNames.length) {
    throw refusal(
      `unknown reviewer or category name(s), defined by no spec file in any config root: ${unknownNames.join(', ')}`,
      'run `make-workflow.py list` to see the kinds, categories and reviewers that exist, fix the name(s) in the ' +
        'review kind, --include or --ignore, then relaunch.'
    )
  }
  if (kind && missingDescription) {
    throw refusal(
      `review kind "${kind}" defines no "description" in any config root, so \`make-workflow.py list\` ` +
        `cannot tell a caller when to pick it`,
      unlessNoPlugin(`add a "description" field to a review-kinds/${kind}.json, then relaunch.`)
    )
  }
  if (!resolved.items.length) {
    if (!kind && !include.length) {
      throw refusal(
        'no reviewers were selected: there is no default review kind',
        'run `make-workflow.py list` to see the review kinds and categories, then relaunch passing --kind and/or --include.'
      )
    }
    throw refusal(
      `the selection resolved to no reviewers — ${kind ? `review kind "${kind}"` : 'no review kind'}, ` +
        `include [${include.join(', ')}], minus ignored and masked reviewers`,
      unlessNoPlugin(`select reviewers that exist and are not all ignored or masked, then relaunch.`)
    )
  }
}
