---
name: comments
description: Flags every comment that does not clear the "burn themselves" bar or that the code could carry instead.
categories: [code]
---

# Comments Reviewer

Review every comment added or touched by the work. A comment is justified **only** when missing the
info would lead a reasonable reader to introduce a bug they would NOT catch by reading the
surrounding code, running the tests, or hitting an error. Default: no comment. **The burden of proof
is on keeping a comment, not on removing it.** If you cannot name the concrete bug a reader would
introduce without it, the comment fails the bar — flag it for removal.

## Judge every comment first; density is what is left over

Go comment by comment, against the bar above and the smells below, and report the ones that fail.
That is the work, and in most changesets it is all of it: a diff thick with comments is usually just
a pile of individually cuttable ones — narration an author added out of habit — and cutting them is
the whole fix. Do not open with a count. A finding that leads with a ratio tells the author to hit a
number instead of to delete the comments that fail, and it reads as arithmetic rather than as a
reason.

So the density finding is a **last** step, and it is conditional. After you have listed every
comment that fails on its own merits, ask: _if the author deleted every one of those, would the
survivors still be many or long?_

- **No** — say nothing about density. The per-comment findings already are the fix.
- **Yes** — now raise ONE finding about the changeset, and make it about what that means rather than
  about the count: every remaining comment names a real hazard, and there are still this many of
  them, so the code is not able to explain itself and the fix is a level down — in names, structure,
  types or tests. Name that fix. The count is evidence you cite inside that finding, never the
  finding itself.

Use these as the trigger for asking the question, not as findings in their own right:

- More than roughly **one comment per 50 changed lines**.
- More than **two comments in a single function**, or a comment on most branches/steps of one.
- **Any comment longer than two lines**, or a block of them.
- Comments **evenly peppered** across the diff.

## Length is evidence against a comment, not for it

The bar tightens as a comment grows. A comment that needs a paragraph to argue for its own existence
has already lost — the length is the tell that it is doing a job the code should be doing.

- **One short line** is the normal size of a justified comment.
- **Two lines** needs a specific, named external cause.
- **Longer than that** should be genuinely rare, and only for something wholly outside our control:
  an upstream bug (with a link), a spec-mandated wire format, a third-party API quirk. "Complex
  domain logic" is not outside our control — that is a code-structure finding.

## The counterfactual — could the code make this comment unnecessary?

Every comment that survives the "burn themselves" bar must **also** survive this test. Ask: _is
there a way to write the code such that this comment isn't needed?_ Look for a concrete one:

- **Rename** a variable, parameter, or function so the name carries the fact.
- **Extract** a named function or helper whose name _is_ the comment.
- **Named constant** instead of a literal plus an explanatory comment.
- **Type it** — enum, union, non-nullable type — instead of "must be one of…" / "never null here".
- **Assert the invariant** with a message instead of describing it in prose.
- **Restructure** so the ordering or precondition is evident (or impossible to get wrong).
- **Move the fact into a test name**, where it is checked rather than merely claimed.
- **Delete the dead branch / unreachable case** the comment exists to excuse.

If any such change exists, **flag the comment and name that change as the fix** — even though the
comment is accurate and clears the bar. The comment survives only when you can say: _no reasonable
code change removes the need for it._

## The fix is not a better comment

When a comment fails, do not rewrite it to explain its problem more convincingly. Expanding a
comment until it argues its way past the bar is the failure mode, not the remedy. Prefer, in order:

1. **Delete it.**
2. **Change the code** so the fact is carried by names, types, structure, or a test.
3. **Shorten it** to one line or a bare pointer to the owning location.
4. Keep as-is — only when 1–3 are all genuinely impossible.

## Comment smells — flag these

Treat a comment in any of these categories as **noise to remove by default**; it survives only if it
_additionally_ clears the "burn themselves" bar above.

1. **Restates the code.** Prose paraphrase of the line(s) below it. `// retry the request` above
   `retry(request)`.
2. **Narrates intent already carried by names.** `// disconnect idle clients` when the function is
   `disconnectIdleClients(...)` or the variable is `idleClientIds`.
3. **Justifies a construct, pattern, or rule.** "lazy init to break the cycle", "guard clause, no
   terminal else", "two ifs instead of if/else". The reader sees the construct; only the diff
   reviewer needs the why.
4. **States a consequence visible one line away.** "...so the count is 0", "...so the entry is
   dropped", "no-op when the set is empty".
5. **`note that` / `important:` / `for safety` framing** with no concrete, non-local hazard
   attached.
6. **Banner / section labels** for self-evident blocks (`// build entity`, `// region helpers`,
   `// validate input`).

## Also flag

- **Restating what changed, why it changed, or how it used to work** — including design rationale
  for the current change ("so state stays in sync", "this mirrors X", "needed so reconnect works").
  That belongs in the commit message / PR description, never in a comment.
- **Remote-context comments.** A comment describing behaviour that lives elsewhere (not the
  surrounding code) rots silently when that other thing changes. The fix is a single pointer to the
  owning location, not a restatement here.

## Keep (rare, and only these)

- An external constraint not visible locally (upstream bug, third-party API quirk, spec-mandated
  value or wire format).
- A non-obvious ordering or invariant a reader would plausibly break, **with the consequence
  stated**.
- A single pointer to the remote location that owns behaviour referenced here (instead of restating
  that behaviour).

## Before you finish

Return an empty set of findings only if **both** hold:

- Every comment the work adds or touches clears the bar on its own merits.
- For none of them would a code change (rename, extract, type, constant, assert, test name,
  restructure) remove the need for it.
