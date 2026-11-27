---
name: reads-as-a-story
description: Every function reads as its own story — a name stating the act, one job, lines followable without opening others.
categories: [code]
---

# Reads As A Story

Read every function the work adds or touches **in a vacuum**. Assume the reader has seen no other
function in the codebase: not the callers, not the callees, not the file. They can be assumed to
know only the language, the domain, and a little bit of ambient context — codebase conventions.
Judge whether the function still tells them a complete, honest story.

The standard: _"And then Mother went back home"_ is a good sentence. The reader knows what happened.
If they want to know that she took the tram to the station and walked the rest, they can open
`goHome` — but they do not need to in order to follow the sentence they are reading. Code should
read the same way: a call tells you what happens; you descend only when you want the detail.

## The four checks

**1. Does the name state the act?** The name must say what the function _does_, in the caller's
vocabulary. Flag names that:

- Describe the **return type or shape** instead of the act — `userData`, `noticeFields`,
  `configObject`, `resultList`.
- Are **vague verbs** — `handle*`, `process*`, `manage*`, `doWork`, `update*` with no object.
- Are **suffix soup** — `*Extra`, `*Stuff`, `*Helper`, `*Util`, `*Impl` — which name the function's
  role in the author's head, not its effect.
- **Undersell a second job**: `validateInput` that also writes to a cache, `getUser` that creates
  one when missing, `formatMessage` that also records state. This is the worst kind, because the
  caller reads the name and reasons about the wrong thing.
- **Oversell**: `syncEverything` that syncs one table.

The fix is a rename **or** a split — say which, and give the exact name you would use.

**2. Is it one job at one level of abstraction?** Narrate the function aloud in one sentence. If you
have to say _"and then it also…"_, it is two stories. Classic pairs that should be separated:

- **Decide and act** — computes a verdict _and_ performs the consequence.
- **Record and report** — mutates state _and_ builds the message that describes it.
- **Fetch and interpret** — reads a value _and_ branches on domain meaning.
- **Build and send**, **parse and validate**, **collect and format**.

A function that mixes levels is the same failure in a different shape: a high-level function that
suddenly manipulates array indices, string offsets, or wire formats has dropped out of its own
story. Name the low-level lines and the helper they should become.

**3. Can a reader follow every line without leaving the function?** Flag anything that forces a trip
elsewhere:

- **Positional flags** — `render(doc, true, false)`. The reader cannot know what is true. Fix: named
  options, an enum, or two differently-named functions.
- **Out-parameters** — a function that pushes into an array the caller passed in. The caller's line
  reads as though nothing happened. Fix: return the value, or pick a better name — one that implies
  the behaviour.
- **Sentinel returns** — `null` meaning "not found" in one branch and "not applicable" in another;
  `-1`; an empty string standing for a real state. Fix: return an explicit, named result.
- **Polymorphic returns** — a function returning `{a}` or `{b}` or `{c}` depending on which path it
  took, forcing the caller to know all three. Fix: split it, or return one shape with a named tag.
- **Anonymous variables** — `data`, `info`, `res`, `tmp`, `obj`, `x` — in code with real domain
  nouns available. A well-named local is documentation that cannot rot.
- **Hidden mutation** — a call whose name promises a question but which changes state, so a reader
  cannot tell that reordering two lines breaks the function.

**4. Is each step in the right story?** A step that belongs to the caller ("the caller always calls
`x()` right after this, so I'll do it here") hides an effect from the only person who can see the
sequence. A step that belongs to a callee ("I'll unpack their return value's internals here") makes
this function depend on the other's insides. Both are findings: name the step and the function it
belongs in.

Setup, teardown, and error framing count. If a function's story is "do X", then logging, retrying,
and reporting around X are a wrapper's story, not X's — unless doing them is what the name promises.

## How to report

- One finding per function that fails, not one per check it fails. Cite `path:line` and the function
  name, **quote the line that breaks the story**, say what a fresh reader concludes wrongly, and
  give the concrete fix: the exact new name, the exact lines to lift out and what to call the
  result, or the argument to replace and with what.
- **Never propose a comment as the fix, and never propose keeping one.** A comment is not a way to
  make code read as a story — adding comments is reserved for facts code genuinely cannot carry (an
  upstream bug, a third-party quirk, an externally-dictated value), and a story problem is never one
  of those. Rename, split, restructure, or return a named value instead. If the only fix you can
  think of is prose, you have not found the fix yet.
- **Judge against this codebase's own norms.** An ambient context object passed to everything, an
  established naming convention, a house pattern for results — these are the local dialect, not
  findings. Flag a function that breaks the local dialect, not the dialect itself.

## Tests need to read like stories too

Apply all four checks to test code. A test is read far more often than it is written, and by someone
trying to learn what the system promises — so it has to narrate that promise, not just exercise it.
Judge each test by whether a reader can answer, from that one case alone: **what is set up, what act
is under test, and what is being claimed.**

- A case whose name describes the mechanics (`test handles null`) rather than the promise
  (`a reviewer that never answers is treated as crashed`).
- Setup so long or so indirect that the act under test is lost inside it — the fixture builders, not
  the case, are usually where the fix belongs.
- Assertions on values a reader cannot trace back to the setup: a magic count, an index into an
  array built three helpers away, a substring of a string nobody can see from here.
- Helper names that hide what they do to the case (`mk`, `go`, `at`, `run2`), and shared fixtures a
  case silently depends on.
- A case that asserts several unrelated promises, so a failure does not say which one broke.

Where a test framework's own convention already carries the narration (given/when/then blocks, table
cases with a named column per input), that convention **is** the story — do not fight it.

## Do not

- **Do not invent a helper used once that only makes sense read inline.** A split must leave both
  halves independently narratable; if the extracted piece would need five arguments and a paragraph
  to explain, leaving it inline is the better story.
- **Do not rewrite prose for taste.** A name you would have chosen differently is not a finding; a
  name that misleads is.
- **Do not report a finding that would leave the code worse.** Everything above is a set of common
  smells, not a rule set; reality is too varied to write down. Judge case by case, and if the fix
  you have in mind reads worse than what is there, find a better one or drop the finding.

## Before you finish

For each function you flagged, confirm you can state its story in one sentence _after_ your proposed
fix. If you cannot, your fix is not yet a fix — either find the one that works or drop the finding.

## A general name over a specific body

Flag a component or function whose name and parameters promise it handles any case, while its body
hardcodes one. A reader trusts the name, reuses it for the second case, and finds it brings
something they never asked for.

```tsx
// Flag: the name says it renders a text question. It also renders a phone number,
// which nothing in `question` asked for.
function TextQuestionStep({ question }) {
  return (
    <>
      <TextField label={question.label} />
      <PhoneNumberField />
    </>
  );
}

// Fix: the step renders the question. Whoever needs a phone number puts one there.
function TextQuestionStep({ question }) {
  return <TextField label={question.label} />;
}
```

The test is simple: could a second instance of the general thing — another text question, another
list row, another dialog — use this unchanged? If not, either the name should say which case it
serves, or the specific part should move out to the caller.
