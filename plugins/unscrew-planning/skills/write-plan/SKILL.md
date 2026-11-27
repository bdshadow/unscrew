---
name: write-plan
description: >
  How to write the implementation plan a human reads and approves — what it carries, what it must
  leave out, and how long it is allowed to be. It is the approval document, not the executor
  breakdown: with superpowers installed it becomes the spec `superpowers:writing-plans` expands;
  without it, it is implemented directly. Use when you are about to write, rewrite, or review a
  plan, spec, or design doc that someone else (or later you) will implement from.
disable-model-invocation: false
---

# write-plan

A plan is a spec for implementing work, written to be **read and approved by a human**. That reader
is the constraint the whole document answers to: their attention is finite, and a plan they skim
because it is long is worse than a shorter plan they actually check.

## What it carries

Only what an implementer needs to build the right thing:

- **Goal** — what this is for, in a sentence or two.
- **Constraints** — what the solution must or must not do, including anything non-obvious the
  implementer would otherwise get wrong.
- **Steps** — the work, in the order it happens.
- **Files touched** — where the change lands.
- **Risks** — what could go wrong, and what to watch.
- **Verification** — how anyone knows it worked.

Nothing else.

## Where it lives

Write the plan to a temporary path, not into the tracked tree — a plan is an approval artifact, not
a deliverable. Use `tmp/plans/<feature-name>.md` under the repository root, and put the notes file
beside it as `tmp/plans/<feature-name>-notes.md`. Pick a `<feature-name>` that names the work. If
git does not ignore that path in this repository, say so to the human before writing there.

## What stays out

Keep all of this out of the plan itself:

- That a review happened, what was found, and how you addressed it.
- What changed between drafts, and why.
- Alternatives you considered and rejected, and the reasoning behind the current shape.
- Anything a competent implementer already knows.
- Justifications for the plan's own choices, added to make it feel more defensible.

None of that is missing information — it is information with a different reader. Put it in a
**separate notes file** alongside the plan. That file is where design rationale, rejected options
and open questions belong, and it can be as long as it needs to be.

The test: would an implementer build something different without this line? If not, it belongs in
the notes.

## Length

Length itself is not the defect — a plan that is long because the work is genuinely large is fine.
But if the plan is still long after everything failing the test above is gone, the work is too big
for one plan and should be split into stages that can be approved separately.

## When the plan is under review

A plan being reviewed should **shrink or hold steady** across rounds, never grow. A reviewer asking
for more completeness, more explicitness, or more self-justification is asking for something a plan
is not supposed to carry — defend the omission rather than absorb it.

Rewrite the plan file in place each round rather than appending to it. Reviewers re-read the current
file every round, so anything left in it is review input, including material you only meant as a
record of what you changed.

## With superpowers

If `superpowers:writing-plans` is among your available skills, this plan is the **spec** that skill
expands into an executor plan, and the two are different documents for different readers. Nothing
above changes: write the plan here, run the `plan` review kind on it, get the human's approval.
Then invoke `superpowers:writing-plans` with this plan file as its `Spec:` and the notes file beside
it as further reading. The approved plan stays the binding authority; the executor plan is its
argument.

One preference overrides that skill's default: the executor plan is written next to this one, as
`tmp/plans/<feature-name>-executor.md`, not under `docs/superpowers/plans/`.

Never hand the executor plan to the `plan` review kind. Its format — code in every step, a
test/run/implement/run/commit cadence per task — is what the executor needs and what the `plan`
reviewers exist to cut.

Without superpowers, the approved plan is implemented directly.
