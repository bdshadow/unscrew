function resolveRoster(roots, { kind = '', include = [], ignore = [] }) {
  const scan = scanRoots(roots, kind)
  const { bySlug, shadowedPathsBySlug } = scan
  const { items, unknownNames, unusedIgnores, categoryReviewerClashes } = selectReviewers(
    bySlug,
    [...scan.listedByKind, ...include],
    ignore
  )

  const shadowedReviewers = items
    .filter((item) => shadowedPathsBySlug.has(item.name))
    .map((item) => ({ name: item.name, using: item.path, shadowed: shadowedPathsBySlug.get(item.name) }))

  return {
    kindDefined: scan.kindDefined,
    availableKinds: scan.availableKinds,
    spec: scan.spec,
    collisions: scan.collisions,
    pluginClashes: scan.pluginClashes,
    kindErrors: scan.kindErrors,
    items,
    unknownNames,
    categoryReviewerClashes,
    missingDescription: !scan.spec.description,
    noPluginRoot: !roots.some((entry) => entry.key === 'plugin' && entry.exists),
    discovery: {
      rootsSeen: scan.rootsSeen,
      rootsMissing: scan.rootsMissing,
      shadowedReviewers,
      proseOverrides: scan.proseFrom,
      unusedIgnores,
    },
  }
}

function selectReviewers(bySlug, names, ignore) {
  const members = new Map()
  for (const file of bySlug.values()) {
    for (const category of file.categories) members.set(category, [...(members.get(category) || []), file.slug])
  }
  const slugsFor = (name) => (name === '*' ? [...bySlug.keys()] : members.get(name) || (bySlug.has(name) ? [name] : []))
  const selected = [...new Set(names.flatMap(slugsFor))]
  const ignoredBy = ignore.map((name) => ({ name, slugs: slugsFor(name).filter((slug) => selected.includes(slug)) }))
  const ignored = ignoredBy.flatMap((entry) => entry.slugs)
  return {
    items: selected
      .map((slug) => bySlug.get(slug))
      .filter((file) => !ignored.includes(file.slug) && !file.masked)
      .map((file) => ({ shape: file.shape, name: file.slug, path: file.path, model: file.model })),
    unknownNames: [...new Set([...names, ...ignore])].filter((name) => name !== '*' && !members.has(name) && !bySlug.has(name)),
    unusedIgnores: ignoredBy.filter((entry) => !entry.slugs.length).map((entry) => entry.name),
    categoryReviewerClashes: [...members.keys()].filter((category) => bySlug.has(category)),
  }
}

function scanRoots(roots, kind) {
  const scan = {
    rootsSeen: [],
    rootsMissing: [],
    availableKinds: [],
    spec: emptyKindSpec(),
    listedByKind: [],
    bySlug: new Map(),
    shadowedPathsBySlug: new Map(),
    collisions: [],
    pluginClashes: [],
    pluginOf: new Map(),
    kindErrors: [],
    proseFrom: {},
    kindDefined: false,
  }
  for (const entry of roots) {
    if (!entry.exists) {
      scan.rootsMissing.push(entry.root)
      continue
    }
    scan.rootsSeen.push(entry.root)
    collectAvailableKindsInto(scan, entry)
    applyMatchingKindInto(scan, entry, kind)
    indexReviewerFilesInto(scan, entry)
  }
  return scan
}

function collectAvailableKindsInto(scan, entry) {
  for (const file of entry.kindFiles || []) {
    if (file && file.slug && !scan.availableKinds.includes(file.slug)) scan.availableKinds.push(file.slug)
  }
}

function applyMatchingKindInto(scan, entry, kind) {
  // At most one: a slug is the basename of a review-kinds/*.json, unique within a root.
  const file = (entry.kindFiles || []).find((f) => f && f.slug === kind)
  if (file) applyKindInto(scan, entry, file)
}

function applyKindInto(scan, entry, file) {
  scan.kindDefined = true

  const parsed = parseKind(file.text || '')
  if (parsed.error) {
    scan.kindErrors.push({ root: entry.root, error: parsed.error })
    return
  }
  for (const key of PROSE_FIELDS) {
    if (!parsed[key]) continue
    if (entry.key === 'plugin') claimForPlugin(scan, `"${key}" of review kind "${file.slug}"`, entry.name)
    const displacedBy = scan.proseFrom[key]
    scan.proseFrom[key] = { root: entry.root, displaced: displacedBy ? [...displacedBy.displaced, displacedBy.root] : [] }
    scan.spec[key] = parsed[key]
  }
  for (const slug of parsed.reviewers) {
    if (!scan.listedByKind.includes(slug)) scan.listedByKind.push(slug)
  }
}

function indexReviewerFilesInto(scan, entry) {
  const slugsInThisRoot = new Map()
  for (const raw of entry.files || []) {
    if (!raw || !raw.path) continue
    const file = describeReviewerFile(raw)
    if (!file.slug) continue
    if (slugsInThisRoot.has(file.slug))
      scan.collisions.push({ root: entry.root, slug: file.slug, paths: [slugsInThisRoot.get(file.slug), file.path] })
    else if (entry.key === 'plugin') claimForPlugin(scan, `reviewer "${file.slug}"`, entry.name)
    slugsInThisRoot.set(file.slug, file.path)
    if (scan.bySlug.has(file.slug)) {
      const alreadyShadowed = scan.shadowedPathsBySlug.get(file.slug) || []
      scan.shadowedPathsBySlug.set(file.slug, [...alreadyShadowed, scan.bySlug.get(file.slug).path])
    }
    scan.bySlug.set(file.slug, file)
  }
}

function claimForPlugin(scan, what, plugin) {
  const other = scan.pluginOf.get(what)
  if (other) scan.pluginClashes.push(`${what} comes from both ${other} and ${plugin}`)
  scan.pluginOf.set(what, plugin)
}

function describeReviewerFile(file) {
  const { path } = file
  const name = path.slice(path.lastIndexOf('/') + 1)
  const parent = path.slice(0, path.length - name.length - 1)
  const shape = parent.slice(parent.lastIndexOf('/') + 1) === 'rules' ? 'rule' : 'reviewer'
  const slug = shape === 'rule' ? name.replace(/\.reviewable\.md$/, '') : name.replace(/\.md$/, '')
  return { slug, shape, model: file.model || Models.DEFAULT, categories: file.categories, masked: file.masked, path }
}
