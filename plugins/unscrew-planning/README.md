# unscrew-planning

Write an implementation plan a human approves, and review it before anyone builds from it.

Needs the [`unscrew`](../unscrew/README.md) plugin. Restart Claude Code after installing: the
reviewers register with unscrew when a session starts.

```
/plugin install unscrew-planning --marketplace tolgee/claude-plugins
```

## What is in it

- **The `write-plan` skill.** Teaches your agent to write a plan you will actually read in full:
  goal, constraints, steps, files touched, risks and verification, and nothing else. Rationale,
  rejected options and review history go to a notes file beside it.
- **The `plan` review kind.** Runs every reviewer in the `plan` category. Reviewers treat the plan's
  length as a hard constraint and withhold approval only when an implementer would build the wrong
  thing, miss a real risk or be unable to proceed.
- **The `plan-hygiene` reviewer.** Flags review history, changelogs, rejected alternatives and other
  padding the implementer does not need.

## Using it

Ask your agent for a plan, or run `/unscrew-planning:write-plan`. Then review it:

```
/unscrew:this the plan you just wrote
```

With [`unscrew-opinionated-reviewers`](../unscrew-opinionated-reviewers/README.md) installed, its
reviewers in the `plan` category join in: both devil's advocates, `architecture-guardian`,
`reinvented-wheel` and `test-advocate`.

If you use [superpowers](https://github.com/obra/superpowers), the approved plan becomes the spec
that `superpowers:writing-plans` expands into a step-by-step plan for the implementing agent.
