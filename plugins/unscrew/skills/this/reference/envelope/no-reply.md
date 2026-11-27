# `no-reply`

A ping got no usable reply inside the time the review waits — you acked it but your reply never
arrived, or every attempt at it was unusable (invalid JSON, or a malformed field that gets the whole
reply rejected), or on a later round the ping was never acked at all (the first ping never being
acked is `not-reachable` instead), or the relay agent carrying the ping kept crashing. Recover with
`resume` — see `../resume.md`.

If the pings named the problems with your reply, fix those before resuming: the resumed run enforces
the same rules, so an unchanged reply lands here again.
