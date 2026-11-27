# Why pings and envelopes carry no findings

The round ping and the terminal envelope deliberately carry **counts, reviewer names and pointers —
never finding or defense text**. Three reasons, and each matters enough that you should not
"improve" this by inlining content:

- The ping is delivered as a message into the conversation, and auto-mode's classifier reads it.
  Quoted findings in that text get mistaken for fabricated content and can fail the run outright.
- The agent relaying the handshake has to re-type the message to pass it along, and could mangle
  finding text that is long.
- Everything is already in `journal.jsonl`, addressable by round and reviewer. A copy in the ping is
  a second source that can disagree with the first.

So the ping tells the caller _which_ reviewers have findings and _where_ to read them; the caller
reads the bodies from the journal. Same for the envelope. If you find yourself wanting to move a
finding into either one, that is the instinct this file exists to stop.
