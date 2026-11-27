---
name: create-reviewer
description: >
  Use when creating, rewriting or debugging a reviewer or a reviewable rule for the unscrew review
  system: a `reviewers/<slug>.md` or `rules/<slug>.reviewable.md` file, where it goes, what it has
  to say, and how to make a review use it.
disable-model-invocation: false
---

# unscrew:create-reviewer

A reviewer is one markdown file. In every round of a review, the workflow starts a new agent and
tells it to read that file. The file says what the agent has to check. This skill is about writing
that file and making a review use it.

This skill does not say what a reviewer should check. Decide that with the person who asked for it.
Ask them when it is not clear what to report, what to leave alone, or which work the reviewer is
for.

## Read these first

Read all of them before you write anything. They are the source of truth, and this skill does not
repeat them. The paths are under `${CLAUDE_PLUGIN_ROOT}`.

- `README.md`
- `skills/this/reference/review-kinds.md`
- every file in `workflow/src/prompts/`
- `workflow/src/review/verdict-schema.js`

## Words used here

- **Reviewer**: a file `reviewers/<slug>.md`. Its text is the job of one reviewing agent.
- **Reviewable rule**: a file `rules/<slug>.reviewable.md`. Its text is one rule. A reviewing agent
  checks the work against that rule and nothing else.
- **Slug**: the file name without `.md` or `.reviewable.md`. Every other place uses the slug as the
  name of the reviewer or rule.
- **Category**: a name that a reviewer puts in its frontmatter. Reviewers with the same category can
  be selected together.
- **Review kind**, or kind: a file `review-kinds/<slug>.json`. It lists the reviewers and categories
  that run for one sort of work.
- **Root**: a directory that holds `reviewers/`, `rules/` and `review-kinds/`.

## 1. Choose what to write

Most of the time, write a reviewer. It is fine when the agent that does the work gets a complex
thing wrong, because the review tells it to fix it. A reviewable rule is only for very simple
things.

| What you have                                                                                                                                       | What to write                                                                                                                           |
| --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| How to do something that is not obvious. Example: to regenerate the API schema, run `npm run generate-api-schema`.                                  | A normal rule. It is not part of the review system.                                                                                     |
| A simple thing to follow. Example: do not use an `else` branch, return early.                                                                       | A reviewable rule. Agents follow it while they work, and the review checks it.                                                          |
| A complex thing to follow. Example: only necessary comments are allowed.                                                                            | A short normal rule that states it, and a reviewer with the detail: how to recognise a necessary comment, and what to do with the rest. |
| A complex thing that the working agent already agrees with, or a different view of the work. Example: assume something is wrong and try to find it. | A reviewer alone.                                                                                                                       |

The short rule in the third row matters. Without it, the working agent may think its own way is
better and argue with the reviewer's findings.

Last time we checked, Claude Code loaded a rule for the working agent only from `.claude/rules/` of
the user or the project. Unless that has changed, a reviewable rule in a plugin is checked by the
review, and the working agent does not see it.

## 2. Choose where it goes

- **User**: under `~/.claude/`. The reviewer is yours, on every project you work on.
- **Project**: under the repository's `.claude/`. The reviewer is for everyone who works on that
  project.
- **Plugin**: at the root of a plugin. The reviewer goes wherever the plugin is enabled. The plugin
  must register itself with the review system through a hook. `README.md` has the hook in "Make a
  reviewer plugin". The hook runs when a session starts, so the review system sees a new plugin only
  in a new session. This skill does not cover how to create a plugin.

## 3. Write the file

`review-kinds.md` has the frontmatter. Also:

- Write the slug in lowercase kebab-case.
- A `name:` line in the frontmatter does nothing. To rename a reviewer, rename its file.
- `description` has to fit on **one line**.
- For `model`, pick the lowest tier that can do the job.

The body of a **reviewable rule** is the rule itself, written for the one who has to follow it. It
says nothing about reviewing.

The body of a **reviewer** talks to the reviewing agent as "you". Do not repeat anything the prompt
or the output schema already says. These are the parts a reviewer can have. Write the ones this
reviewer needs:

- **What to check and report.** The agent reports only what the file covers.
- **What counts as a finding.** What proof a finding needs, and what is too small to report.
- **What not to report.** Things that look like a finding and are not.
- **When the reviewer does not apply.** Say it so that the agent can check it against the work: "the
  work changes no X".
- **How to check**, when it is not obvious: what to run, what to compare with.
- **When to withhold approval.** A reviewer can report findings and still approve. Say which
  findings must send the work back.
- **Which defenses to accept**, when this reviewer has its own view on that.

Keep in mind how a reviewer runs:

- It must not change the work. Do not ask it to format, fix or regenerate anything there.
- The work can be a plan or a document, and it can be in another directory. Write "the work", not a
  fixed path.
- Last time we checked, a workflow agent had no `Agent` or `Task` tool. Unless that has changed, the
  only way for a reviewer to start another agent is `claude -p` through the `Bash` tool.

## 4. Make a review use it

A reviewer that nothing selects never runs. Choose one:

- **Give it a category.** It runs in every kind that lists that category. A new category is only a
  new name in the frontmatter. No kind lists it until you add it to one.
- **List its slug in a kind.** It runs in that kind and no other.
- **Neither.** It runs when the caller asks for it with `--include`. Start its `description` with
  the work that calls for it ("For work that touches …").

`review-kinds.md` has the format of a kind file, and how to add a reviewer to a kind that another
root defines. A new kind is a new file.

A reviewer and a reviewable rule with the same slug in one root, or a slug that is also the name of
a category, stops **every** review from starting.

## 5. Check it

List what the review system sees:

```bash
python3 ${CLAUDE_PLUGIN_ROOT}/skills/this/reference/make-workflow.py list --project-root ${CLAUDE_PROJECT_DIR}/.claude
```

Check that the slug is where you meant it to be. Run the same command before you choose a slug or a
category, to see which ones exist.

Then try the reviewer on real work with `unscrew:this`. If you added or changed a kind file, launch
that kind with `--kind <kind>`. If not, launch with no `--kind` and `--include <slug>`. Read what
the reviewer reports and what it misses, and change the file until it does its job.

## Example

An invented reviewer that shows the parts in place. Do not copy its content or its category.

```markdown
---
description: Every change to the public API has a matching changelog entry that says what a consumer must do.
model: sonnet
categories: [release]
---

# Changelog Reviewer

Check that the changelog tells a consumer of this project about every change the work makes to the
public API: an exported symbol, a CLI flag, a config key or an HTTP endpoint that was added,
removed, renamed, or changed in behaviour.

Find the public API changes first, from the work itself. Then read the changelog entry the work
adds and match the two.

## What counts as a finding

- A public API change with no changelog entry. Name the changed symbol and where it changed.
- An entry that describes a change the work does not make.
- An entry for a breaking change that does not say what a consumer has to do.

Wording and style of an entry are not findings. An internal change needs no entry; do not ask for
one.

## When to withhold approval

Withhold it for a breaking change that is missing from the changelog. Report everything else and
approve.

Accept a defense that shows the changed symbol is not reachable by a consumer.

## Applicability

You are not applicable when the work changes nothing a consumer can reach, or when the project
keeps no changelog.
```
