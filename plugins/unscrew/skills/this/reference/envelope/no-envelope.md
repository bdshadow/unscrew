# No envelope at all

A task failure whose message begins `unscrew:` is a **refusal, not a dead run** — the launch was
rejected before any reviewer ran, so nothing was lost. Fix what the message names (a launch arg, a
config root, a review kind), regenerate the wrapper and launch it again.

If instead of any envelope you get a **bare task-failure notification** (the workflow process died
outright and could not return anything), nothing is lost either: the run's sidecar, journal and
reply files hold everything a resume needs. Follow `../resume.md` with the `replyPath` from your
notes and the journal of the run that died. There is nothing to save from the ping and nothing to
retype.
