// This script has no filesystem: every path it is handed is already absolute and expanded by the generator.
const EXPANDED_ABSOLUTE_PATH = /^\//

function discoverySpec() {
  return {
    required: true,
    type: 'object',
    shape: {
      roots: { required: true, type: 'array', each: discoveryRootSpec(), check: rootSetProblem },
    },
  }
}

function discoveryRootSpec() {
  return {
    type: 'object',
    shape: {
      key: { required: true, enum: CONFIG_ROOTS_LOW_TO_HIGH_PRECEDENCE },
      name: { type: 'nonEmptyString' },
      root: { required: true, type: 'nonEmptyString', pattern: EXPANDED_ABSOLUTE_PATH },
      exists: { required: true, type: 'boolean' },
      kindFiles: {
        type: 'array',
        each: {
          type: 'object',
          shape: { slug: { required: true, type: 'nonEmptyString' }, text: { required: true, type: 'string' } },
        },
      },
      files: {
        type: 'array',
        each: {
          type: 'object',
          shape: {
            path: { required: true, type: 'nonEmptyString', pattern: EXPANDED_ABSOLUTE_PATH },
            categories: { required: true, type: 'array', each: { type: 'nonEmptyString' } },
            model: { enum: Models.choices() },
            masked: { required: true, type: 'boolean' },
          },
        },
      },
    },
    oneOf: [
      {
        type: 'object',
        shape: {
          key: {},
          name: {},
          root: {},
          exists: { const: true },
          kindFiles: { required: true },
          files: { required: true },
        },
      },
      {
        type: 'object',
        shape: { key: {}, name: {}, root: {}, exists: { const: false } },
      },
    ],
  }
}

function rootSetProblem(roots, ctx) {
  const keys = roots.map((entry) => entry.key)
  const unique = keys.filter((key) => key !== 'plugin')
  if (new Set(unique).size !== unique.length) {
    return (
      `${ctx.path} has the same root key twice (${keys.join(', ')}), so one root's reviewers would ` +
      `override the other's by accident`
    )
  }
  const ranks = keys.map((key) => CONFIG_ROOTS_LOW_TO_HIGH_PRECEDENCE.indexOf(key))
  if (ranks.some((rank, i) => i > 0 && rank < ranks[i - 1])) {
    return (
      `${ctx.path} is out of precedence order (${keys.join(', ')}); they must be ` +
      `${CONFIG_ROOTS_LOW_TO_HIGH_PRECEDENCE.join(' then ')}, lowest first. Order is what decides which ` +
      `root's copy of a reviewer wins`
    )
  }
  return null
}
