// The spec vocabulary, the order the rules run in and why: see README.md beside this file.
function checkValue(value, spec, ctx) {
  if (value === undefined) return spec.required ? [`${ctx.path} is required`] : []
  const problem = ruleProblem(value, spec, ctx)
  if (problem) return [problem]
  const problems = contentProblems(value, spec, ctx)
  if (problems.length) return problems
  const wholeProblem = spec.check ? spec.check(value, ctx) : null
  if (wholeProblem) return [wholeProblem]
  if (!spec.oneOf) return []
  return oneOfProblems(value, spec.oneOf, ctx)
}

function ruleProblem(value, spec, ctx) {
  return (
    (spec.type ? typeProblem(value, spec.type, ctx) : null) ||
    (spec.range ? rangeProblem(value, spec.range, ctx) : null) ||
    (spec.const !== undefined ? constProblem(value, spec.const, ctx) : null) ||
    (spec.enum ? enumProblem(value, spec.enum, ctx) : null) ||
    (spec.pattern ? patternProblem(value, spec.pattern, ctx) : null)
  )
}

function contentProblems(value, spec, ctx) {
  if (spec.shape) return fieldProblems(value, spec.shape, ctx)
  if (spec.each && Array.isArray(value)) return elementProblems(value, spec.each, ctx)
  return []
}

function fieldProblems(value, shape, ctx) {
  const declared = Object.keys(shape)
  const unknown = Object.keys(value).filter((key) => !declared.includes(key))
  const problems = []
  if (unknown.length) {
    const quoted = unknown.map((key) => `\`${key}\``).join(', ')
    problems.push(`unknown field(s) ${quoted} in ${ctx.path} — valid fields: ${declared.join(', ')}`)
  }
  for (const key of declared) problems.push(...checkValue(value[key], shape[key], fieldCtx(ctx, key)))
  return problems
}

function elementProblems(elements, spec, ctx) {
  return elements.flatMap((element, i) => checkValue(element, spec, entryCtx(ctx, i)))
}

function oneOfProblems(value, alternatives, ctx) {
  const perAlternative = alternatives.map((alternative) => checkValue(value, alternative, ctx))
  const oneFits = perAlternative.some((problems) => problems.length === 0)
  if (oneFits) return []
  return perAlternative.map((problems, i) => `as ${describeSpec(alternatives[i])}: ${problems.join('; ')}`)
}

function describeSpec(spec) {
  const type = spec.type ? TYPE_READS_AS[spec.type] : 'a value'
  if (!spec.shape) return type
  const fields = Object.entries(spec.shape).map(([key, field]) =>
    field.const === undefined ? key : `${key}=${JSON.stringify(field.const)}`
  )
  return `${type} with ${fields.join(', ')}`
}

function fieldCtx(ctx, key) {
  return { path: `${ctx.path} → \`${key}\`` }
}

function entryCtx(ctx, i) {
  return { path: `${ctx.path} entry ${i + 1}` }
}

const IS_TYPE = {
  string: (v) => typeof v === 'string',
  nonEmptyString: (v) => typeof v === 'string' && v.trim() !== '',
  int: (v) => Number.isInteger(v),
  boolean: (v) => typeof v === 'boolean',
  array: (v) => Array.isArray(v),
  object: (v) => isPlainObject(v),
}

const TYPE_READS_AS = {
  string: 'a string',
  nonEmptyString: 'a non-empty string',
  int: 'a whole number',
  boolean: 'true or false',
  array: 'a JSON array',
  object: 'a JSON object',
}

function typeProblem(value, type, ctx) {
  if (IS_TYPE[type](value)) return null
  return `${ctx.path} must be ${TYPE_READS_AS[type]}, got ${describeBadValue(value)}`
}

function constProblem(value, only, ctx) {
  if (value === only) return null
  return `${ctx.path} must be ${JSON.stringify(only)}, got ${describeBadValue(value)}`
}

function enumProblem(value, allowed, ctx) {
  if (allowed.includes(value)) return null
  return `${ctx.path} must be one of ${allowed.map((v) => JSON.stringify(v)).join(', ')}, got ${describeBadValue(value)}`
}

function patternProblem(value, pattern, ctx) {
  if (typeof value === 'string' && pattern.test(value)) return null
  return `${ctx.path} must match ${pattern}, got ${describeBadValue(value)}`
}

function rangeProblem(value, [min, max], ctx) {
  if (value >= min && value <= max) return null
  const reads = max === Infinity ? `>= ${min}` : `between ${min} and ${max}`
  return `${ctx.path} must be ${reads}, got ${describeBadValue(value)}`
}

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

// Never quote the value itself. These sentences go back to the caller in a correction ping, and finding
// text echoed there fails the run in auto mode.
function describeBadValue(value) {
  if (typeof value === 'string') return value.trim() ? 'a string' : 'a blank string'
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (Array.isArray(value)) return `an array of ${value.length}`
  if (value === null) return 'null'
  return typeof value === 'object' ? 'an object' : `a ${typeof value}`
}
