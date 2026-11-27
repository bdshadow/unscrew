# `approved`

The review is done.

Check `unreportedFindings`: it carries findings and technical problems from final rounds that ended
without asking you anything. Each entry names its own round, so read the rounds it names, and decide
each finding the way you decided every other.

There is no round left to defend into, so a defense goes into your notes file instead of a reply —
written as carefully as in §3, just with nowhere to send it.

Check `notApplicableReviewers` before you rely on the approval: each judged itself not-applicable
and never examined the work, yet counted as approving. Confirm each of them was right — a reviewer
whose role actually applied but that judged itself not-applicable is the one way an `approved` run
can have a gap.

If `approvalFromEarlierRound` is true, no reviewer applied in the final (confirming) round:
`notApplicableReviewers` and `approvedReviewers` come from the earlier round that actually reviewed,
not from that last round. The `confirmingRoundsActual` might be below the `confirmingRounds` you
configured, because a round in which no reviewer applies ends the review.
