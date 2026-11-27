# `not-reachable`

No ack arrived across several windows, so the review concluded the channel is dead. The round pings
are addressed to the agent the run's `--caller-agent` named (`main` unless the launch said
otherwise), so if you are not that agent you won't receive them. See `../resume.md`.

While a review is live avoid starting other long uninterruptible turns: a round ping left unacked
long enough kills the run the same way.
