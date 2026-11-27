<p align="center">
  <img src="assets/icon.svg" width="96" alt="unscrew" />
</p>

<h1 align="center">unscrew</h1>

<p align="center"><b>Define a target. unscrew iteratively improves it.</b></p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue" alt="License: Apache-2.0" /></a>
  <a href="https://github.com/tolgee/unscrew/actions/workflows/tests.yml"><img src="https://github.com/tolgee/unscrew/actions/workflows/tests.yml/badge.svg" alt="tests" /></a>
  <img src="https://img.shields.io/badge/Claude%20Code-plugin-d97757" alt="Claude Code plugin" />
  <img src="https://img.shields.io/badge/PRs-welcome-brightgreen" alt="PRs welcome" />
</p>

unscrew is an iterative review system for [Claude Code](https://claude.com/claude-code). Point it at
a code change, a plan, documentation or any other work your agent produced, and a team of reviewers
goes over it, each from its own angle. Your agent fixes what they find and they look again, until
every reviewer approves.

We built it at [Tolgee](https://tolgee.io) and use it every day.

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

## How it works

1. **Define a target.** Say what to review.
2. **unscrew reviews it.** Each reviewer reports what it found.
3. **The findings get fixed.** Your agent addresses each finding.
4. **Repeat.** The reviewers look again. The review finishes when every reviewer approves.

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
