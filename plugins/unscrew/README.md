# unscrew

The review system itself: the skills you run and the workflow that runs the review. It ships no
reviewers. Those come from reviewer plugins such as
[`unscrew-opinionated-reviewers`](../unscrew-opinionated-reviewers/README.md) and
[`unscrew-planning`](../unscrew-planning/README.md), and from your own `.claude`.

The [quick start](../../README.md#quick-start) installs it together with our reviewers. To install
it alone:

```
/plugin install unscrew --marketplace tolgee/claude-plugins
```

## Running a review

- **`/unscrew:this`** — a full review.
- **`/unscrew:this-lightly`** — the same review with reviewers that approve more easily and several
  reviewers sharing one agent: cheaper and less thorough.
- **`/unscrew:this-deeply`** — the same review with one extra round in which the reviewers re-read
  the work from scratch before it finishes: slower and costs more.

Say what to review and, if it matters, how: what sort of work it is, which reviewers to add and
which to leave out. Without that, your agent picks the reviewers that fit the work. A **review
kind** is a ready-made set of reviewers for one sort of work, such as code changes, documentation or
a plan; the reviewer plugins describe the kinds they ship.

```
/unscrew:this the uncommitted changes, and leave out the performance reviewer
/unscrew:this-deeply the plan in docs/plans/billing.md
```

The reviewers keep coming back, round after round, until all of them approve the work as it is now.
An approval from an earlier round does not count once the work has changed since.

A run keeps its files (replies, notes, the generated workflow) in the session's scratchpad, a
temporary directory Claude Code keeps for each session.

## Your own reviewers

A reviewer is a Markdown file with the instructions its agent follows. Reviewers are read from three
places. When two of them have a file with the same name, the later one overrides the first one:

1. reviewer plugins,
2. your `~/.claude`, for reviewers you want in every repository,
3. the repository's `.claude`, for reviewers specific to it.

- **Add a reviewer**: put `reviewers/<name>.md` in `.claude`.
- **Replace a plugin's reviewer**: add a file with the same name.
- **Turn off a plugin's reviewer**: add an empty file with the same name.
- **Extend a review kind**: add `review-kinds/<name>.json` listing only your extra reviewers.
- **Make a rule reviewable**: rename a rule in `.claude/rules/` to `<name>.reviewable.md`. Your
  agent still follows it, and reviews check the work against it.

The easiest way to write one is to ask your agent: `/unscrew:create-reviewer`. The file formats and
how kinds merge are in
[`skills/this/reference/review-kinds.md`](skills/this/reference/review-kinds.md).

### Publishing reviewers as a plugin

A plugin becomes a reviewer plugin by holding `reviewers/`, `rules/` or `review-kinds/` at its root,
laid out as in `.claude`, and by registering that root with a `SessionStart` hook in
`hooks/hooks.json`:

```json
{
  "hooks": {
    "SessionStart": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "echo \"export UNSCREW_PLUGIN_ROOTS=\\\"\\${UNSCREW_PLUGIN_ROOTS:+\\$UNSCREW_PLUGIN_ROOTS:}${CLAUDE_PLUGIN_ROOT}\\\"\" >> \"$CLAUDE_ENV_FILE\""
          }
        ]
      }
    ]
  }
}
```

## Development

Check [`skills/internals/SKILL.md`](skills/internals/SKILL.md) before changing the system. To run
the plugins from a clone:

```bash
claude --plugin-dir plugins/unscrew --plugin-dir plugins/unscrew-opinionated-reviewers --plugin-dir plugins/unscrew-planning
```

### How a run is built

A review is a workflow script. The skill never launches it directly: a generator scans the reviewer
locations and writes a small wrapper workflow with the reviewers and every argument inlined, and the
skill launches that. The workflow runtime has no filesystem access, so this is how a run learns what
exists. Each reviewer gets one agent per round, which decides whether its role applies, gathers its
own context, reviews, and returns a verdict with its findings.

Nothing about _what_ gets reviewed is hardcoded. A review kind is a JSON file naming the reviewers,
or categories of reviewers, to run and describing that sort of work, so adding one is adding a file.

### Changing the workflow

`workflow/unscrew.js` is **build output**.

```bash
cd workflow
# edit a file under src/
node build.mjs        # regenerate unscrew.js
node verify.mjs       # drift check + behavioral suite, formatting included
node style.mjs --fix  # prettier for the js and the markdown, ruff for the python (both pinned in style.mjs)
```

`verify.mjs` refuses to run its behavioral cases until the committed script matches a fresh compile
of `src/`, so a hand edit or a stale build fails there instead of in a live run. Commit the sources
and the regenerated script together.

`src/` is a tree, one directory per concern, and every `.js` file under it is concatenated into the
artifact. **Where a file sits does not matter**, and no file under `src/` is special: the sort only
makes the artifact reproducible. The two fixed positions are outside it: `meta.js` sits beside
`build.mjs` because the runtime requires the meta literal to be the script's first statement, and
the build appends the single `return await main()` that starts the run.

For that to hold, a fragment may only declare things: functions, and `const`s whose initializer
reads nothing another fragment declares. No code runs until `main()` is called, so a function may
call anything defined anywhere.

### Layout

| Path                                                              | What it is                                                                                                            |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `skills/this/SKILL.md`                                            | Running a review: launch, rounds, replies                                                                             |
| `skills/this/reference/`                                          | Rigor, envelopes, resume, kind format                                                                                 |
| `skills/this/reference/read-journal.py`                           | Reads one round's verdicts out of a run's journal, or `--history` for the counts of every round                       |
| `skills/this/reference/make-workflow.py`                          | Scans the reviewer locations, mints the run's paths, and builds the wrapper workflow that starts — or resumes — a run |
| `skills/create-reviewer/SKILL.md`                                 | Writing a reviewer or a reviewable rule and getting it selected                                                       |
| `skills/internals/`                                               | Changing the system: settled decisions and known footguns                                                             |
| `workflow/unscrew.js`                                             | Build output — the script a review runs                                                                               |
| `workflow/src/`                                                   | Workflow sources, one directory per concern                                                                           |
| `workflow/meta.js`                                                | The meta literal the artifact has to open with                                                                        |
| `workflow/build.mjs`                                              | The compiler (`--check` for drift)                                                                                    |
| `workflow/verify.mjs`                                             | Drift gate plus the case runner                                                                                       |
| `workflow/style.mjs`                                              | Formatting gate for js, markdown and python (`--fix` to rewrite, `--strict` for CI)                                   |
| `workflow/relay/wait-for-reply.sh`                                | The wait the relay agent runs: decides SEND / REPING / WAIT / REPLY / UNREACHABLE / GIVE-UP                           |
| `workflow/test/harness/`                                          | Stubbed workflow globals, assertions, schema gate                                                                     |
| `workflow/test/cases/`                                            | One file per behavior under test                                                                                      |
| `workflow/test/*.test.py`, `workflow/test/wait-for-reply.test.sh` | The python and shell suites `verify.mjs` runs alongside the cases                                                     |

Inside `src/`: `config/` (launch args and the resume contract), `state/` (what a run mutates),
`discovery/` (roots → the reviewers that run), `review/` (a round: judge, review, decide whether the
review is done), `handoff/` (the ping, reply and envelope the caller sees), `check-value/` (the
shape checker the launch args, the reply and every review kind file are validated with), `prompts/`,
with `main.js` wiring them together.
