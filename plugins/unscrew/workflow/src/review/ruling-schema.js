// See verdict-schema.js for why `round` is carried at all.
function rulingSchema({ round, slugs }) {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['round', 'decisions'],
    properties: {
      round: { type: 'number', const: round, description: 'The round these decisions belong to.' },
      decisions: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['reviewer', 'findingTitle', 'accepted', 'reason'],
          // `path` is unused, but kept on purpose; without it the judge could forget to create the defense file.
          oneOf: [
            { properties: { accepted: { const: true } }, required: ['path'] },
            { properties: { accepted: { const: false } } },
          ],
          properties: {
            reviewer: { type: 'string', enum: slugs, description: 'Which reviewer the defended finding belongs to.' },
            findingTitle: { type: 'string', description: 'Must match the defended finding title verbatim.' },
            accepted: { type: 'boolean' },
            reason: {
              type: 'string',
              description:
                `Why the defense holds, or why it fails and exactly what stronger evidence would change your ` +
                `mind. On a rejection the author is shown this.`,
            },
            path: {
              type: 'string',
              minLength: 1,
              description:
                `The absolute path of the defense file you wrote for this acceptance. Leave it out when you ` +
                `reject — a rejection writes no file.`,
            },
          },
        },
      },
    },
  }
}
