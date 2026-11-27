// `round` looks redundant next to a const that pins it — it stays because read-journal.py selects a
// round's records by this field.
function verdictSchema({ round, slugs }) {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['round', 'verdicts'],
    properties: {
      round: { type: 'number', const: round, description: 'The round this review belongs to.' },
      verdicts: {
        type: 'array',
        description:
          `One entry per role you were given — including every role you found nothing for. Never merge ` +
          `two roles into one verdict.`,
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['reviewer', 'outcome', 'findings'],
          oneOf: [
            { properties: { outcome: { const: 'changes-requested' }, findings: { minItems: 1 } } },
            { properties: { outcome: { const: 'approved' } } },
            { properties: { outcome: { const: 'not-applicable' }, findings: { maxItems: 0 } } },
            { properties: { outcome: { const: 'failed' } }, required: ['technicalProblems'] },
          ],
          properties: {
            reviewer: { type: 'string', enum: slugs, description: 'Which of your roles this verdict is for.' },
            outcome: {
              type: 'string',
              enum: ['approved', 'changes-requested', 'not-applicable', 'failed'],
              description:
                `"approved" — you are satisfied the work can go ahead; you may still report findings. ` +
                `"changes-requested" — the work must come back to you for another round. ` +
                `"not-applicable" — your role does not apply to this target at all. ` +
                `"failed" — a technical problem kept you from doing your review; you may still report findings.`,
            },
            findings: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['title'],
                properties: {
                  title: {
                    type: 'string',
                    description:
                      `A specific name for the problem, saying what it is and where. The author reads it, quotes it ` +
                      `back verbatim to defend the finding, and you are shown it again next round as what you raised.`,
                  },
                  detail: {
                    type: 'string',
                    description:
                      `The evidence behind the title: what is wrong, where, and how you know. Leave it out when ` +
                      `the title already says everything there is to say.`,
                  },
                  suggestedFix: { type: 'string', description: 'How to fix it — only when you have one.' },
                },
              },
            },
            technicalProblems: {
              type: 'string',
              description:
                `Only a technical problem someone has to act on: one you could not get past that left part of ` +
                `your review undone or unreliable — say which part — or one you got past that still needs fixing ` +
                `for the next review. Whatever your outcome. A problem you resolved yourself, or one that only ` +
                `blocked something the review did not need, does not belong here. Rare.`,
            },
            notes: {
              type: 'string',
              description:
                `A compact handoff to yourself for the next round: what you read and need not re-read, what you ` +
                `concluded, and what you are still unsure about. Written for you, not for the author — nobody ` +
                `else acts on it. Include everything your future self will need: if you were given notes from your ` +
                `past self above, what you write here REPLACES them rather than being added to them.`,
            },
          },
        },
      },
    },
  }
}
