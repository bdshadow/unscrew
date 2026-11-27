// The outcome sits one level down: see workflow-runtime.md on top-level combinators.
const RELAY_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['relayed'],
  properties: {
    relayed: {
      type: 'object',
      additionalProperties: false,
      required: ['outcome'],
      oneOf: [
        { properties: { outcome: { const: 'reply' }, replyJson: { type: 'string', minLength: 1 } }, required: ['replyJson'] },
        { properties: { outcome: { const: 'unreachable' } } },
        { properties: { outcome: { const: 'gave-up' } } },
        { properties: { outcome: { const: 'still-waiting' } } },
      ],
      properties: {
        outcome: {
          type: 'string',
          enum: ['reply', 'unreachable', 'gave-up', 'still-waiting'],
          description: "What the wait script last told you or 'still-waiting' if you were cut off before it said any of those.",
        },
        replyJson: {
          type: 'string',
          description: 'Everything the script printed after the REPLY line, verbatim.',
        },
      },
    },
  },
}
