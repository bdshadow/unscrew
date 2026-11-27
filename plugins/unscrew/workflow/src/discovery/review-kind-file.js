const PROSE_FIELDS = ['description', 'instructions', 'approvalGuidance']

function kindFileSpec() {
  return {
    required: true,
    type: 'object',
    shape: {
      description: { type: 'string' },
      instructions: { type: 'string' },
      approvalGuidance: { type: 'string' },
      reviewers: { type: 'array', each: reviewerEntrySpec() },
    },
  }
}

function reviewerEntrySpec() {
  return { type: 'nonEmptyString' }
}

function parseKind(text) {
  const parsed = { description: '', instructions: '', approvalGuidance: '', reviewers: [], error: '' }
  let raw
  try {
    raw = JSON.parse(String(text))
  } catch (err) {
    parsed.error = `not valid JSON: ${err.message}`
    return parsed
  }
  const problems = checkValue(raw, kindFileSpec(), { path: 'the review kind file' })
  if (problems.length) {
    parsed.error = problems.join('; ')
    return parsed
  }
  for (const key of PROSE_FIELDS) {
    if (raw[key] !== undefined) parsed[key] = raw[key].trim()
  }
  for (const entry of raw.reviewers || []) parsed.reviewers.push(entry.trim())
  return parsed
}

function emptyKindSpec() {
  return { description: '', instructions: '', approvalGuidance: '' }
}
