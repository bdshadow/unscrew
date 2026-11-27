# `failed`

The review could make no progress, or hit an uncaught error (`reason` carries which). Either way it
is resumable; see `../resume.md`.

When it gave up rather than crashed, the envelope also carries `stuck` — the reviewers it was
waiting on, the crashed agents or the ones whose defenses kept being rejected — and usually an
`action` saying what to do about them. Fix or drop those before resuming; a blind resume hits the
same wall. An uncaught error carries neither field: `reason` is all there is, and the fix is
whatever it names.
