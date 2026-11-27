# Rigour options

Three independent dials. **Leave all three at their defaults unless the user asked for something
else** — the defaults are right for essentially all work, and each step up costs real rounds.

| Flag                  | Default | Range     | What it does                                                                                                                                                                                                                           |
| --------------------- | ------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--approval-guidance` | `""`    | any prose | Tells every reviewer when to approve. Empty (the default) says nothing, and each reviewer decides from its own role. A review kind may set its own default, which this overrides.                                                      |
| `--confirming-rounds` | `0`     | 0–5       | Extra rounds in which every reviewer runs and approves, required _after_ the first such round. `0` adds none: the first one ends the run. Entering a confirming round clears memory of the reviewers, only accepted defenses are kept. |
| `--batching`          | `1`     | 1–8       | Roles each agent carries. `1` is one agent per reviewer.                                                                                                                                                                               |

`--approval-guidance` moves where each reviewer draws its own line, and so when every reviewer
approves. It is **not** a filter on what gets reported: reviewers report findings whether or not
they approve, and you triage all of them. Telling reviewers to approve more readily does not license
ignoring what they still report — it only changes when they approve.

`--confirming-rounds` is the only way to get a second, independent look. From one round to the next
a reviewer carries context forward — its own notes, the findings it raised, and your change
summaries — so it is continuing a review rather than starting a new one. Raise the
`--confirming-rounds` and each extra round drops that carried context — a confirming round clears
memory of the reviewers and reads the work cold, seeing only the goal, the target and the defenses
it already accepted. This dial buys fresh eyes, not just a repeat.
