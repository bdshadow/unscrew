import { noneOf, ok, suite } from '../harness/assert.mjs'
import { loadDeclaration } from '../harness/run-workflow.mjs'

export const name = 'the value checker'

const checkValue = await loadDeclaration('checkValue')

const SPEC = {
  required: true,
  type: 'object',
  shape: {
    action: { required: true, enum: ['go', 'halt'] },
    rounds: { type: 'int', range: [1, 6] },
    since: { type: 'int', range: [1, Infinity] },
    note: { type: 'nonEmptyString' },
    loud: { type: 'boolean' },
    dry: { const: false },
    slugs: {
      type: 'array',
      check: (names, ctx) => (names.every((n) => typeof n === 'string') ? null : `${ctx.path} must be slugs`),
    },
    slug: { type: 'nonEmptyString', pattern: /^[a-z0-9-]+$/ },
    nested: { type: 'object', shape: { deep: { required: true, type: 'string' } } },
    entries: { type: 'array', each: { type: 'object', shape: { name: { required: true, type: 'nonEmptyString' } } } },
  },
}

const WITH_ALTERNATIVES = {
  type: 'object',
  shape: {
    action: { required: true, enum: ['go', 'halt'] },
    rounds: { type: 'int', range: [1, 6] },
    entries: {
      type: 'array',
      each: {
        type: 'object',
        shape: {
          name: { required: true, type: 'nonEmptyString' },
          count: { type: 'int', range: [1, 6] },
          note: { type: 'nonEmptyString' },
        },
        oneOf: [
          { type: 'object', shape: { name: {}, count: { required: true } } },
          { type: 'object', shape: { name: {}, note: { required: true } } },
        ],
      },
    },
  },
  oneOf: [
    { type: 'object', shape: { action: { required: true, const: 'halt' } } },
    {
      type: 'object',
      shape: { action: { required: true, const: 'go' }, rounds: {}, entries: {} },
    },
  ],
}

const EITHER_SHAPE = {
  oneOf: [{ type: 'nonEmptyString' }, { type: 'object', shape: { name: { required: true, type: 'nonEmptyString' } } }],
}

const rootCtx = { path: 'the input' }
const check = (value) => checkValue(value, SPEC, rootCtx)
const checkAlternatives = (value) => checkValue(value, WITH_ALTERNATIVES, { path: 'the input' })
const checkEitherShape = (value) => checkValue(value, EITHER_SHAPE, { path: 'the input' })
const soleProblem = (value) => {
  const problems = check(value)
  ok(problems.length === 1, `expected one problem, got ${JSON.stringify(problems)}`)
  return problems[0]
}

export default suite({
  'an input that satisfies every rule produces nothing': () => {
    const problems = check({
      action: 'go',
      rounds: 3,
      since: 900,
      note: 'a note',
      loud: false,
      slugs: ['A'],
      nested: { deep: '' },
      entries: [{ name: 'A' }],
    })
    ok(problems.length === 0, JSON.stringify(problems))
  },

  'the whole input is a value like any other, so what it must be is said the same way': () => {
    ok(/^the input is required$/.test(soleProblem(undefined)))
    ok(/^the input must be a JSON object, got null$/.test(soleProblem(null)))
  },

  'an absent optional field is silent, and an absent required one is named': () => {
    ok(check({ action: 'halt' }).length === 0)
    ok(/`action` is required/.test(soleProblem({})))
  },

  'a value outside the enum is refused, and the message says what was allowed': () => {
    const problem = soleProblem({ action: 'maybe' })
    ok(/`action` must be one of "go", "halt"/.test(problem), problem)
  },

  'a const allows exactly one value, and false is one a value can be': () => {
    // Read as "is there a const?" rather than "is one declared?", `const: false` would never fire.
    ok(check({ action: 'go', dry: false }).length === 0)
    ok(/`dry` must be false, got true/.test(soleProblem({ action: 'go', dry: true })))
  },

  'a value outside its range is refused, and an open-ended range reads as a floor': () => {
    ok(/`rounds` must be between 1 and 6, got 9/.test(soleProblem({ action: 'go', rounds: 9 })))
    ok(/`since` must be >= 1, got 0/.test(soleProblem({ action: 'go', since: 0 })))
  },

  'a whole number means one, not anything that could be read as one': () => {
    for (const notANumber of [true, [3], '3', 2.5]) {
      ok(/`rounds` must be a whole number/.test(soleProblem({ action: 'go', rounds: notANumber })), JSON.stringify(notANumber))
    }
  },

  'each declared type is checked, and a blank string is not a non-empty one': () => {
    ok(/`note` must be a non-empty string, got a blank string/.test(soleProblem({ action: 'go', note: '  ' })))
    ok(/`loud` must be true or false, got a string/.test(soleProblem({ action: 'go', loud: 'yes' })))
    ok(/`slugs` must be a JSON array, got an object/.test(soleProblem({ action: 'go', slugs: {} })))
    ok(/`nested` must be a JSON object, got an array of 0/.test(soleProblem({ action: 'go', nested: [] })))
  },

  'a pattern shows the regex itself rather than prose about it, and never quotes what failed it': () => {
    const problem = soleProblem({ action: 'go', slug: 'Not A Slug' })
    ok(/^the input → `slug` must match \/\^\[a-z0-9-\]\+\$\/, got a string$/.test(problem), problem)
    ok(check({ action: 'go', slug: 'a-slug' }).length === 0)
    // The type rule owns "is it even a string", so the pattern never has to ask.
    ok(/`slug` must be a non-empty string, got 7/.test(soleProblem({ action: 'go', slug: 7 })))
  },

  'a `check` says what the declarative rules cannot, and only once its type has passed': () => {
    ok(/`slugs` must be slugs/.test(soleProblem({ action: 'go', slugs: ['A', 5] })))
  },

  'unknown fields are refused together, listing the fields that do exist': () => {
    const problem = soleProblem({ action: 'go', bogus: 1, alsoBogus: 2 })
    ok(/unknown field\(s\) `bogus`, `alsoBogus` in the input/.test(problem), problem)
    ok(/valid fields: action, rounds, since, note, loud, dry, slugs, slug, nested, entries/.test(problem), problem)
  },

  'a field named after something every object inherits is still unknown': () => {
    // A lookup rather than a membership test would wave these through: `shape.constructor` and
    // `shape.__proto__` are truthy on any object.
    for (const inherited of ['constructor', 'toString', '__proto__']) {
      const problem = soleProblem(JSON.parse(`{"action":"go","${inherited}":1}`))
      ok(new RegExp(`unknown field\\(s\\) \`${inherited}\``).test(problem), problem)
    }
  },

  'a value that is one of the alternatives it may be is clean': () => {
    ok(checkAlternatives({ action: 'halt' }).length === 0)
    ok(checkAlternatives({ action: 'go', rounds: 2, entries: [{ name: 'A', count: 2 }] }).length === 0)
  },

  'a value that is none of them is told what each alternative would need, so it can pick': () => {
    const problems = checkAlternatives({ action: 'halt', rounds: 2 })
    ok(problems.length === 2, JSON.stringify(problems))
    ok(
      /^as a JSON object with action="halt": unknown field\(s\) `rounds` in the input — valid fields: action$/.test(problems[0]),
      problems[0]
    )
    ok(
      /^as a JSON object with action="go", rounds, entries: the input → `action` must be "go", got a string$/.test(problems[1]),
      problems[1]
    )
  },

  'a field that is wrong on its own is answered as that, not as a demand to be another alternative': () => {
    const problems = checkAlternatives({ action: 'go', rounds: 9 })
    ok(problems.length === 1 && /`rounds` must be between 1 and 6/.test(problems[0]), JSON.stringify(problems))
    ok(
      noneOf(problems, (p) => /^as a JSON object with/.test(p)),
      JSON.stringify(problems)
    )
  },

  'the alternatives an element may be are its own, and every report says which element': () => {
    // Without the entry in the line, two elements failing differently produce four problems nobody can
    // attribute.
    const problems = checkAlternatives({ action: 'go', entries: [{ name: 'A', count: 2 }, { name: 'B' }] })
    ok(problems.length === 2, JSON.stringify(problems))
    ok(/^as a JSON object with name, count: the input → `entries` entry 2 → `count` is required$/.test(problems[0]), problems[0])
    ok(/^as a JSON object with name, note: the input → `entries` entry 2 → `note` is required$/.test(problems[1]), problems[1])

    const bothAtOnce = checkAlternatives({ action: 'go', entries: [{ name: 'A', count: 2, note: 'n' }] })
    ok(bothAtOnce.length === 2, JSON.stringify(bothAtOnce))
    ok(
      /^as a JSON object with name, count: unknown field\(s\) `note` in the input → `entries` entry 1/.test(bothAtOnce[0]),
      bothAtOnce[0]
    )
  },

  'every alternative is reported however near the value came to one of them, so no way out is hidden': () => {
    const nearlyAnObject = checkEitherShape({ name: 42 })
    ok(nearlyAnObject.length === 2, JSON.stringify(nearlyAnObject))
    ok(/^as a non-empty string: the input must be a non-empty string, got an object$/.test(nearlyAnObject[0]), nearlyAnObject[0])
    ok(
      /^as a JSON object with name: the input → `name` must be a non-empty string, got 42$/.test(nearlyAnObject[1]),
      nearlyAnObject[1]
    )

    const neitherShape = checkEitherShape(42)
    ok(neitherShape.length === 2, JSON.stringify(neitherShape))
    ok(/^as a non-empty string: the input must be a non-empty string, got 42$/.test(neitherShape[0]), neitherShape[0])
    ok(/^as a JSON object with name: the input must be a JSON object, got 42$/.test(neitherShape[1]), neitherShape[1])
  },

  'a nested shape is checked in place, and its problems carry the path to it': () => {
    ok(/`nested` → `deep` must be a string, got 7/.test(soleProblem({ action: 'go', nested: { deep: 7 } })))
    const stray = soleProblem({ action: 'go', nested: { deep: 'd', wide: 1 } })
    ok(/unknown field\(s\) `wide` in the input → `nested` — valid fields: deep$/.test(stray), stray)
  },

  'every element of an array is checked, numbered from one': () => {
    ok(/`entries` entry 2 → `name` is required/.test(soleProblem({ action: 'go', entries: [{ name: 'A' }, {}] })))
    ok(/`entries` entry 1 must be a JSON object, got null/.test(soleProblem({ action: 'go', entries: [null] })))
  },

  'a refused value is described by its shape, never quoted back': () => {
    // A reply's problems are pinged to the caller, and a malformed defense is exactly where finding text
    // would otherwise be echoed into that ping. Every rule that could interpolate one: the type rules,
    // the int rule, and a `check` reached with a value that passed its type.
    const problems = check({ action: 'go', note: '', entries: [{ name: ['SECRET'] }], slugs: ['SECRET', 5], rounds: 'SECRET' })
    ok(problems.length === 4, JSON.stringify(problems))
    ok(
      noneOf(problems, (p) => /SECRET/.test(p)),
      JSON.stringify(problems)
    )
  },
})
