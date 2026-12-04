<p align="center">
  <img src="assets/icon.svg" width="96" alt="unscrew" />
</p>

<h1 align="center">unscrew</h1>

<p align="center"><b>Rules get ignored. Reviewers don't.</b></p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue" alt="License: Apache-2.0" /></a>
  <a href="https://github.com/tolgee/unscrew/actions/workflows/tests.yml"><img src="https://github.com/tolgee/unscrew/actions/workflows/tests.yml/badge.svg" alt="tests" /></a>
  <img src="https://img.shields.io/badge/Claude%20Code-plugin-d97757" alt="Claude Code plugin" />
  <img src="https://img.shields.io/badge/PRs-welcome-brightgreen" alt="PRs welcome" />
</p>

Instead of adding another rule to `CLAUDE.md`, write a reviewer: an agent that checks finished work
for one thing and sends it back until it's right.

Built at [Tolgee](https://tolgee.io) for [Claude Code](https://claude.com/claude-code). We use it
every day.

## Why reviewers

You've seen it happen. The rule is right there in `CLAUDE.md`, and the agent ignores it anyway. It
read the rule at the start, then got busy with the task.

A reviewer doesn't get busy. It looks at the finished work with that one concern in mind. That also
frees your rules: the detail and edge cases live in the reviewer, not in every session, and fuzzy
things like "only necessary comments" become something you can actually hold your agent to.

Our [`comments` reviewer](plugins/unscrew-opinionated-reviewers/reviewers/comments.md) is a good
example. The rule is one sentence; the reviewer knows the rest.

## Turning rules into reviewers

A simple rule just needs a rename: `no-else.md` becomes `no-else.reviewable.md`. Your agent still
follows it, and now every review checks it.

For anything that takes judgement, keep a one-line rule and put the detail in a reviewer.
`/unscrew:create-reviewer` writes it with you.

## Quick start

In Claude Code:

```
/plugin marketplace add tolgee/claude-plugins
/plugin install unscrew@tolgee
/plugin install unscrew-opinionated-reviewers@tolgee
/plugin install unscrew-planning@tolgee
```

Restart Claude Code, make a change, and run:

```
/unscrew:this
```

> [!NOTE]
> `/reload-plugins` is not enough. Reviewer plugins register with unscrew when a session starts, so
> a session that was already running does not see them.

## How a review runs

Say what to review: a change, a plan, docs. Each reviewer reports what it found, your agent fixes
it or pushes back, and the reviewers look again, until every one of them approves.

## What to expect

- **It takes a while and uses a lot of tokens.** A full review runs many reviewers over several
  rounds. `/unscrew:this-lightly` is cheaper and quicker; `/unscrew:this-deeply` adds a final round
  for work where a missed problem is expensive.
- **It needs to run unattended.** Reviewers run many commands and start `claude` themselves when
  they need a helper. Run it in auto mode, or with permission checks off, in an isolated
  environment.
- **Reviewers are instructions.** unscrew also reads reviewers from the `.claude` directory of the
  repository under review and hands them to agents that run commands. Review only repositories
  whose `.claude` you trust.
- **It needs** a Claude Code version with the `Workflow` tool, plus `python3` and `node`.

## Going further

- [Running reviews and writing your own reviewers](plugins/unscrew/README.md)
- [Our opinionated reviewers](plugins/unscrew-opinionated-reviewers/README.md)
- [Writing and reviewing plans](plugins/unscrew-planning/README.md)

## Compatibility

unscrew runs on Claude Code only for now, and we welcome PRs that add other agentic systems. Most of
what ties it to Claude Code is the workflow runtime the review runs on.

## Contributing

Issues and PRs are welcome. Check your change with:

```bash
node plugins/unscrew/workflow/verify.mjs
```

## License

[Apache-2.0](LICENSE)
