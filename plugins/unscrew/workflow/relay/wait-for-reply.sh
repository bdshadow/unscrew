#!/bin/sh
# The relay's waiting protocol. One invocation is one poll window; the relay agent runs it again and again
# and does what it says, so nothing about the wait is left to the agent's judgement or memory.
#
#   wait-for-reply.sh <replyFile> <ackFile> <isFirstPingOfTheRun>
#
# Prints one verdict on the first line — SEND, REPING, WAIT, REPLY, UNREACHABLE or GIVE-UP. What the
# agent does with each is relayPrompt's to say (src/handoff/relay.js); after REPLY the reply itself
# follows on the lines below the verdict.
#
# Every counter lives in a state file next to the ack, NOT in the agent, so a relay that dies mid-wait
# costs nothing: its replacement runs the same command and carries on at the same window, stride and budget.
set -eu

REPLY_FILE=${1:?reply file}
ACK_FILE=${2:?ack file}
FIRST_PING=${3:?1 if this is the first ping of the run, else 0}

POLL_INTERVAL_S=${POLL_INTERVAL_S:-3}
# One window must finish well inside the runtime's 600 s ceiling for a single call — see
# reference/workflow-runtime.md in the internals skill.
POLLS_PER_WINDOW=${POLLS_PER_WINDOW:-180}
REPING_STRIDE=${REPING_STRIDE:-3}
ACK_DEADLINE_WINDOWS=${ACK_DEADLINE_WINDOWS:-3}
MAX_WAIT_SECONDS=${MAX_WAIT_SECONDS:-28800}

STATE="$ACK_FILE.relay-state"

# First run of the round: clear what a dead run left behind, then start the state. The sweep comes before
# the state file exists and before anything has been sent, which is the only moment it cannot destroy a
# live ack or reply — that is why the ping is sent on the NEXT invocation rather than this one.
if [ ! -f "$STATE" ]; then
  mkdir -p "$(dirname "$REPLY_FILE")" "$(dirname "$ACK_FILE")"
  rm -f "$REPLY_FILE"* "$ACK_FILE"*
  printf 'started=%s\nwindows=0\nacked=0\n' "$(date +%s)" > "$STATE"
  echo SEND
  exit 0
fi

. "$STATE"

# A relay is cut off while its poll command keeps running, so two of these can briefly overlap on one
# state file.
save_state() {
  printf 'started=%s\nwindows=%s\nacked=%s\n' "$started" "$windows" "$acked" > "$STATE.writing"
  mv "$STATE.writing" "$STATE"
}

: "${started:=$(date +%s)}"
: "${windows:=0}"
: "${acked:=0}"

i=0
while [ "$i" -lt "$POLLS_PER_WINDOW" ]; do
  if [ -s "$REPLY_FILE" ]; then
    echo REPLY
    cat "$REPLY_FILE"
    exit 0
  fi
  if [ -f "$ACK_FILE" ]; then acked=1; fi
  i=$((i + 1))
  sleep "$POLL_INTERVAL_S"
done

windows=$((windows + 1))
save_state

if [ "$acked" = 0 ] && [ "$FIRST_PING" = 1 ] && [ "$windows" -ge "$ACK_DEADLINE_WINDOWS" ]; then
  echo UNREACHABLE
  exit 0
fi

if [ $(($(date +%s) - started)) -ge "$MAX_WAIT_SECONDS" ]; then
  echo GIVE-UP
  exit 0
fi

if [ "$acked" = 0 ] && { [ "$windows" -lt "$REPING_STRIDE" ] || [ $((windows % REPING_STRIDE)) -eq 0 ]; }; then
  echo REPING
  exit 0
fi

echo WAIT
