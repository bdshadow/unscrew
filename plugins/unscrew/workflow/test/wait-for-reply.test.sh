#!/bin/sh
# Contract test for relay/wait-for-reply.sh, which owns the whole waiting protocol. The window is collapsed
# to a single instant poll (POLLS_PER_WINDOW=1, POLL_INTERVAL_S=0) so a case costs nothing to run.
set -eu

SCRIPT="$(CDPATH='' cd -- "$(dirname -- "$0")/../relay" && pwd)/wait-for-reply.sh"
POLL_INTERVAL_S=0
POLLS_PER_WINDOW=1
REPING_STRIDE=3
ACK_DEADLINE_WINDOWS=2
MAX_WAIT_SECONDS=3600
export POLL_INTERVAL_S POLLS_PER_WINDOW REPING_STRIDE ACK_DEADLINE_WINDOWS MAX_WAIT_SECONDS

failures=0
SCRATCH=$(mktemp -d)
trap 'rm -rf "$SCRATCH"' EXIT
rounds=0

fresh_round() {
  rounds=$((rounds + 1))
  WORK="$SCRATCH/round$rounds"
  mkdir -p "$WORK"
  REPLY="$WORK/reply.r1.json"
  ACK="$WORK/reply.r1.ack"
}

# The two names are the script's third argument: only a run's FIRST ping carries the ack deadline.
firstPing() {
  sh "$SCRIPT" "$REPLY" "$ACK" 1
}

laterPing() {
  sh "$SCRIPT" "$REPLY" "$ACK" 0
}

verdictOfFirstPing() {
  firstPing | head -1
}

verdictOfLaterPing() {
  laterPing | head -1
}

past_the_sweep() {
  fresh_round
  verdictOfLaterPing > /dev/null
}

check() {
  if [ "$2" = "$3" ]; then
    echo "PASS $1"
  else
    echo "FAIL $1: expected '$3', got '$2'"
    failures=$((failures + 1))
  fi
}

a_first_run_clears_a_dead_runs_files_and_asks_for_the_ping() {
  fresh_round
  echo 'a dead run left this behind' > "$REPLY"
  touch "$ACK"
  check 'the first run asks for the ping' "$(verdictOfLaterPing)" 'SEND'
  check "and clears a dead run's reply first" "$([ -e "$REPLY" ] && echo present || echo gone)" 'gone'
  check "and its ack too" "$([ -e "$ACK" ] && echo present || echo gone)" 'gone'
  check 'and starts the state file' "$([ -f "$ACK.relay-state" ] && echo yes || echo no)" 'yes'
}

a_later_run_never_sweeps_again_and_hands_the_reply_back_whole() {
  past_the_sweep
  echo '{"action":"stop"}' > "$REPLY"
  check 'a later run never sweeps again' "$(verdictOfLaterPing)" 'REPLY'
  check 'and hands the reply back whole' "$(laterPing | tail -1)" '{"action":"stop"}'
}

silence_is_chased_every_window_at_first_then_once_per_stride() {
  past_the_sweep
  check 'window 1 unacked chases' "$(verdictOfLaterPing)" 'REPING'
  check 'window 2 unacked chases' "$(verdictOfLaterPing)" 'REPING'
  check 'window 3 unacked chases (the stride wraps)' "$(verdictOfLaterPing)" 'REPING'
  check 'window 4 stays quiet' "$(verdictOfLaterPing)" 'WAIT'
  check 'window 5 stays quiet' "$(verdictOfLaterPing)" 'WAIT'
  check 'window 6 chases again on the stride' "$(verdictOfLaterPing)" 'REPING'
}

an_ack_stops_the_chasing_for_good() {
  past_the_sweep
  touch "$ACK"
  check 'the window that sees the ack does not chase' "$(verdictOfLaterPing)" 'WAIT'
  check 'and neither does the stride window after it' "$(verdictOfLaterPing)" 'WAIT'
  check 'and the stride wrap stays quiet too' "$(verdictOfLaterPing)" 'WAIT'
}

the_first_ping_gives_up_when_nobody_acks_inside_the_deadline() {
  fresh_round
  verdictOfFirstPing > /dev/null
  check 'the ack deadline holds off for its first window' "$(verdictOfFirstPing)" 'REPING'
  check 'and gives up on the window it names' "$(verdictOfFirstPing)" 'UNREACHABLE'
}

a_later_ping_carries_no_deadline_and_waits_the_same_silence_out() {
  past_the_sweep
  check 'with no deadline the same silence keeps waiting' "$(verdictOfLaterPing)" 'REPING'
  check 'and keeps waiting' "$(verdictOfLaterPing)" 'REPING'
}

a_spent_budget_ends_the_wait_even_while_the_caller_is_acked_and_quiet() {
  past_the_sweep
  touch "$ACK"
  check 'a spent budget gives up' "$(MAX_WAIT_SECONDS=0 sh "$SCRIPT" "$REPLY" "$ACK" 0 | head -1)" 'GIVE-UP'
}

the_window_count_survives_the_process_that_incremented_it() {
  past_the_sweep
  verdictOfLaterPing > /dev/null
  verdictOfLaterPing > /dev/null
  verdictOfLaterPing > /dev/null
  # Every call is its own process, so reaching the quiet side of the stride proves the count survived them.
  check 'a fresh process picks up the window count where the last one died' "$(verdictOfLaterPing)" 'WAIT'
}

an_unreadable_state_file_costs_a_window_rather_than_the_round() {
  past_the_sweep
  verdictOfLaterPing > /dev/null
  : > "$ACK.relay-state"
  check 'an empty state file is started over rather than aborting the round' "$(verdictOfLaterPing)" 'REPING'
  check 'and the round keeps going from there' "$(verdictOfLaterPing)" 'REPING'
}

no_half_written_state_file_is_left_where_a_reader_could_source_it() {
  past_the_sweep
  # Checked after a window, because the first run writes the state directly and only later windows re-save it.
  verdictOfLaterPing > /dev/null
  check 'no half-written state file is left where a reader could source it' \
    "$(ls "$WORK" | grep -c writing || true)" '0'
}

a_reply_file_that_is_written_but_still_empty_is_not_an_answer() {
  past_the_sweep
  : > "$REPLY"
  check 'an empty reply file is still waiting' "$(verdictOfLaterPing)" 'REPING'
}

default_of() {
  sed -n "s/^$1=\${$1:-\([0-9]*\)}.*/\1/p" "$SCRIPT"
}

the_shipped_window_fits_one_call_and_the_shipped_budget_is_hours() {
  # Every case above retunes the window to keep itself instant, so the shipped defaults are read here on
  # their own. A window that overran the runtime's 600 s ceiling for one call would be taken away mid-wait.
  window_s=$(($(default_of POLLS_PER_WINDOW) * $(default_of POLL_INTERVAL_S)))
  check 'a window fits inside one call' "$([ "$window_s" -lt 600 ] && echo yes || echo no)" 'yes'
  check 'and is long enough not to multiply calls' "$([ "$window_s" -ge 540 ] && echo yes || echo no)" 'yes'
  check 'the wait budget is hours, not minutes' \
    "$([ "$(default_of MAX_WAIT_SECONDS)" -ge 3600 ] && echo yes || echo no)" 'yes'
}

a_fresh_round_does_not_give_up_on_its_first_window_under_the_shipped_budget() {
  # Run with the shipped budget rather than the test's, so a collapsed default cannot pass unnoticed.
  fresh_round
  (unset MAX_WAIT_SECONDS; sh "$SCRIPT" "$REPLY" "$ACK" 0 > /dev/null)
  check 'a fresh round does not give up on its first window' \
    "$(unset MAX_WAIT_SECONDS; sh "$SCRIPT" "$REPLY" "$ACK" 0 | head -1)" 'REPING'
}

a_first_run_clears_a_dead_runs_files_and_asks_for_the_ping
a_later_run_never_sweeps_again_and_hands_the_reply_back_whole
silence_is_chased_every_window_at_first_then_once_per_stride
an_ack_stops_the_chasing_for_good
the_first_ping_gives_up_when_nobody_acks_inside_the_deadline
a_later_ping_carries_no_deadline_and_waits_the_same_silence_out
a_spent_budget_ends_the_wait_even_while_the_caller_is_acked_and_quiet
the_window_count_survives_the_process_that_incremented_it
an_unreadable_state_file_costs_a_window_rather_than_the_round
no_half_written_state_file_is_left_where_a_reader_could_source_it
a_reply_file_that_is_written_but_still_empty_is_not_an_answer
the_shipped_window_fits_one_call_and_the_shipped_budget_is_hours
a_fresh_round_does_not_give_up_on_its_first_window_under_the_shipped_budget

if [ "$failures" -gt 0 ]; then
  echo "$failures FAILURE(S)"
  exit 1
fi
echo 'wait-for-reply.sh: all green'
