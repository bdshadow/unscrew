# What the workflow runtime allows

Observed by probing the live runtime, not read off documentation. Only what was seen directly is
recorded here — where the cause is unknown, it is left unknown.

## A Bash call cannot run longer than 600 s

Passing a larger `timeout` is neither rejected nor honoured. At 600 s the harness takes the command
away, moves it to the background with its own task id and an output file, and tells the agent it
will be notified when the command completes.

## An agent cannot be relied on to receive that notification

Three agents were asked to launch a background command and wait for its completion notification.
None received one; all three ended their turn first, whether they polled, armed a `Monitor`, or
simply waited. Treat background jobs as unavailable: whatever an agent must observe, it has to
observe inside a call it makes itself.

## An agent can be stopped before it has finished

An agent may receive a `[structured-output-enforce]` instruction requiring it to produce its final
answer immediately, part-way through its work. It is not a fixed time limit — one agent worked for
1032 s across six calls untouched, while another was stopped at roughly 700 s. What triggers it is
not known.

Any agent may therefore return at any moment, having done only part of what it was asked, so work
that must survive that has to be recoverable from outside the agent.

## A bare `sleep` is refused; a sleep inside other work is not

`sleep 300` on its own is blocked, with advice to use `Monitor` or a background task instead.
`date +%s && sleep 170 && date +%s` runs, as does a `sleep` inside a polling loop.

## A `scriptPath` loads only from the working directory, an added one, or the session scratchpad

Launching a wrapper whose `workflow({scriptPath})` names a file anywhere else fails before any agent
runs: "scriptPath must be a script path this tool returned, or a file you can already read (the
working directory or a directory you have added)". Reading the first lines of the file with `Read`
beforehand does not lift it. This is why the generator copies the workflow script beside the
wrapper.

The session scratchpad, `<temp>/claude-<uid>/<project>/<session id>/scratchpad`, is not named by
that message but loads, for the wrapper and for the script it calls, also when the directory had to
be created first. Its parent `<temp>/claude-<uid>` and the system temporary directory are both
refused. Measured on Claude Code 2.1.332 on macOS with files a script wrote. It is where a run's
files go by default; `session_scratchpad` in `make-workflow.py` finds it from
`CLAUDE_CODE_SESSION_ID`.

## A tool schema may not carry a combinator at its TOP level

The API refuses the call outright when a schema's top level carries a `oneOf`, `anyOf` or `allOf`,
and refuses it on every attempt rather than intermittently. Nested one level down is fine, which is
why `RELAY_SCHEMA` puts its discriminated outcome under `relayed` rather than at the root.

## `parallel` resolves a thunk that threw to `null`

The call itself never rejects. A thunk that throws — or whose `agent` errors terminally — leaves a
falsy slot in the result array in its place, so a caller that drops falsy slots silently loses
everything that thunk was going to return.

## A schema-bearing agent is told the schema is the contract

An agent given a `schema` receives a system prompt requiring it to call `StructuredOutput` exactly
once and naming that tool's input schema as the definition of the shape it must return. The schema
reaches it whole, every `description` intact, so a field's description is instruction the agent
actually reads — which is why a prompt never restates one.

What the schema says beats what the prompt says: a `oneOf` of const-discriminated branches is
honoured, while an agent told in prose to return `changes-requested` with no findings returns
findings anyway.

A branch's own `required` is honoured too, and so is `minLength` on the field it names. Probed by
ordering an agent in prose to omit a branch-required field, then to send it empty: on sonnet and
opus alike it could do neither. The guarantee is structural only — asked for a non-empty string it
did not want to give, sonnet answered with a single space. A schema can make a field impossible to
leave out; it cannot make the value mean anything.
