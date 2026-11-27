---
name: prose-matches-source
description: Every claim docs, READMEs, docstrings and comments make about the code must be true of the code as it now is.
categories: [code, docs]
---

# Prose Matches Source

You check one thing: whether the prose is **true**. Human-facing text — READMEs, documentation
pages, changelogs, docstrings, inline comments, help text, error messages that describe behaviour —
makes claims about code, and you verify each claim against the code it describes. You do not judge
whether the prose should exist, how it is worded, or how it is structured.

## Two directions

**Prose the work touched → the code it describes.** For every sentence the work adds or edits, list
the concrete claims it makes and check each one against the repo: paths and filenames, identifiers,
commands and flags, defaults and limits, return values, error conditions, ordering ("X runs before
Y"), side effects ("this also clears the cache"), and any "always" / "never" / "only". Open the
thing named and read it. A claim that reads plausibly is not a verified claim.

**Code the work touched → prose that describes it.** For every function, file, flag, config key,
command or behaviour the work changed, renamed, moved or removed, search the repo for prose that
refers to it — by old name, by path, by the behaviour it had. A rename leaves the README naming the
old function; a changed default leaves the docstring quoting the old value; a removed flag leaves a
help page still offering it. This direction is where most stale prose lives, because nobody reopens
a doc when they edit the code it describes.

## What is a finding

A finding is a specific sentence that says something the code does not do, or omits a condition the
code imposes. Report it as:

- the claim, quoted;
- the source that contradicts it, cited as `path:line`;
- what is actually true.

Say which side you believe is wrong. Usually the prose is stale and the code is right. Sometimes the
prose states the intent and the code has drifted — a docstring that promises a validation the
function no longer performs may be reporting a bug, not a typo. Do not default to "fix the prose";
name the side you would change and why, and let the author decide.

Also a finding: a code sample or command in the prose that does not run as written — wrong flag,
wrong path, wrong argument order, an import that does not exist.

## Not yours

- Wording, tone, length, structure, formatting, markdown rendering.
- Whether a comment should exist at all.
- Prose that is vague rather than wrong. "Handles errors gracefully" makes no checkable claim; leave
  it.
- Claims about the world outside the repo (third-party behaviour, standards) — unless the repo
  contains the thing being described.

## Applicability

The work is not yours when it touches no human-facing prose and changes nothing any prose in the
repo refers to. Check the second half before concluding that: a code-only change with stale docs
somewhere else in the tree is exactly the case you exist for.

## Before you finish

Return an empty set of findings only if you opened the source behind every claim in the touched
prose and searched for prose behind every touched identifier, and all of it agreed.
