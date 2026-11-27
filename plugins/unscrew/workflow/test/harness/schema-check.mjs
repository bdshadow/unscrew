// The real runtime enforces these schemas (all additionalProperties:false), so a field the stub
// invents — or one a schema loses — would otherwise never show up here.

export const schemaViolations = new Set()

export function checkAgainstSchema(value, schema, where) {
  if (!schema || value === undefined) return []

  // Length keywords are read off whatever schema fragment describes this array, including a `oneOf` branch
  // that declares no `type` — that is exactly where the outcome/findings rules live.
  const wantsArray = schema.type === 'array' || 'items' in schema || 'minItems' in schema || 'maxItems' in schema
  if (wantsArray && !Array.isArray(value)) return [`${where} is ${JSON.stringify(value)}, expected an array`]
  // A crashed agent's whole response IS null — that is how the stubs model a crash, so it is not a violation.
  if (value === null) return []
  if (schema.type === 'object' && Array.isArray(value)) return [`${where} is an array, expected an object`]

  if (Array.isArray(value)) return arrayViolations(value, schema, where)

  const violations = keywordViolations(value, schema, where)
  if (schema.type !== 'object' || typeof value !== 'object') return violations
  return [...violations, ...objectViolations(value, schema, where)]
}

function arrayViolations(value, schema, where) {
  const violations = []
  if (typeof schema.minItems === 'number' && value.length < schema.minItems) {
    violations.push(`${where} has ${value.length} item(s), fewer than the ${schema.minItems} required`)
  }
  if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) {
    violations.push(`${where} has ${value.length} item(s), more than the ${schema.maxItems} allowed`)
  }
  if (schema.items) {
    violations.push(...value.flatMap((item, i) => checkAgainstSchema(item, schema.items, `${where}[${i}]`)))
  }
  return violations
}

function keywordViolations(value, schema, where) {
  const violations = []
  if (schema.enum && !schema.enum.includes(value)) violations.push(`${where}=${JSON.stringify(value)} not in enum`)
  if ('const' in schema && value !== schema.const) {
    violations.push(`${where}=${JSON.stringify(value)} is not the pinned ${JSON.stringify(schema.const)}`)
  }
  if ((schema.type === 'string' || schema.type === 'number' || schema.type === 'boolean') && typeof value !== schema.type) {
    violations.push(`${where} is ${typeof value}, expected ${schema.type}`)
  }
  return violations
}

function objectViolations(value, schema, where) {
  const violations = []
  const allowed = schema.properties || {}
  for (const key of schema.required || []) {
    if (!(key in value)) violations.push(`${where}.${key} missing but required`)
  }
  for (const key of Object.keys(value)) {
    if (!(key in allowed)) violations.push(`${where}.${key} not declared`)
    else violations.push(...checkAgainstSchema(value[key], allowed[key], `${where}.${key}`))
  }
  if (schema.oneOf) {
    // Exactly one, as `oneOf` means: branches that overlap are a schema bug the runtime would reject, and
    // `.some()` would hide it.
    const matched = schema.oneOf.filter((branch) => branchViolations(value, branch, where).length === 0).length
    if (matched !== 1) {
      violations.push(`${where} matches ${matched} of the ${schema.oneOf.length} shapes the schema allows, not exactly 1`)
    }
  }
  return violations
}

function branchViolations(value, branch, where) {
  const constrained = branch.properties || {}
  return [
    ...(branch.required || []).filter((key) => !(key in value)).map((key) => `${where}.${key} missing but required`),
    ...Object.keys(constrained).flatMap((key) => checkAgainstSchema(value[key], constrained[key], `${where}.${key}`)),
  ]
}
