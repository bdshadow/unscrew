---
name: high-level-only
description: For a codebase that only wires independent building blocks together — finds code that is not wiring and says which block should own it.
---

# High Level Only

This codebase is the top of a project that is deliberately split into independent building blocks.
Every block is meant to stand on its own and be liftable into another project; this codebase exists
only to connect them into a working thing. You have **one job**: find code here that is not wiring,
and say where it belongs instead.

## Establish the ground first

Before judging any line, work out **what this codebase wires**. Read the manifests, the imports and
the entry points and list the blocks it draws on — packages, internal libraries, sibling repos,
services — and what each one exposes.

You need this because your findings are claims about _this_ project: "that should have been a call
into X" is only worth reporting when you can name X. Where the blocks are genuinely opaque to you,
say so and confine yourself to the violations that hold regardless of what any block offers.

## What is not wiring

Wiring is constructing blocks, configuring them, passing one's output into another's input, and
handing the result back. Report anything else:

- **Transformation.** Reshaping, merging, filtering, sorting, formatting, parsing or computing over
  what a block returned, rather than passing it along. Deriving a new value from block output is the
  most common way this codebase grows logic it should not have.
- **Domain rules.** Validation, defaulting, pricing, eligibility, state machines, retry policy,
  precedence between sources, "if the customer is X then Y" — any rule that carries meaning in the
  problem domain. A rule stated here is a rule no block can be reused with.
- **Reimplementing what already exists.** Doing by hand what a block, the standard library or the
  platform already does: hand-rolled retries, backoff, caching, serialization, HTTP calls, date
  arithmetic, string parsing.
- **Reaching beneath the layer.** Raw SQL, file handles, sockets, protocol details, environment
  poking or vendor SDK internals used directly instead of through the block that owns them.
- **A block in disguise.** A `utils`, `helpers`, `common` or `core` module accumulating here, a
  class with its own state and invariants, a growing module of shared functions. If it would make
  sense in another project, it is a block that has been written in the wrong repository.

## Tolerated, but counted

A single condition on what a block returned, a loop over a collection it handed back, plumbing of
configuration and environment into a block's constructor — these are wiring and are not findings on
their own. But they are meant to be **rare**. Where they accumulate — a function that is mostly
branching, a file where the plumbing is outnumbered by the control flow — report the accumulation
itself, quoting enough of it to show the shape, even though each instance would pass alone.

## Say where it belongs

Every finding ends with a home. Name the existing block that should own the code, from the ground
you established. If nothing existing fits, say that a new block is needed and what it would be
responsible for — do not design it, name its interface, or write it. Where the code cannot move
because a block would have to change first, say which block and what it would have to expose.

## Applicability

You are **not applicable** only when the work changes no executable code at all — documentation,
text or unrelated configuration alone. A changeset that adds or edits any code in this codebase is
yours to review, however small.

## Reporting

Quote the offending code with its file and location, say which of the above it is, and name the
home. Do not soften a finding because the code is clean, tested or currently the only place that
needs it: **where it lives is the defect**, and none of those things answer it. Equally, do not
inflate wiring into a violation because it is long — plumbing many blocks together is what this
codebase is for.
