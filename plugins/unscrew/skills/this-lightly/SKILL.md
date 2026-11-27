---
name: this-lightly
description: >
  A lighter `unscrew:this`: the same review, set up to cost less and be less thorough. Use it for
  lower-stakes work, when you want an independent review but not the full rigour.
disable-model-invocation: false
---

# unscrew:this-lightly

This is an alias. **Read the `unscrew:this` skill now and follow it in full.** Everything there
applies unchanged.

The only difference: when you generate the wrapper workflow, pass these two dials explicitly instead
of omitting them:

- `--approval-guidance "Approve unless the work contains an actual problem — something incorrect, unsafe, or at odds with your role. Do not withhold approval for polish, taste or preference; report those as findings and approve anyway."`
- `--batching 4`

Pass every other flag exactly as `unscrew:this` describes.

These two are just the alias's defaults — a user's explicit request overrides them.
