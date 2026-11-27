#!/usr/bin/env python3
"""Extract one round's verdicts and rulings from a run's journal.jsonl, or the counts of every round.

Usage: read-journal.py <transcriptDir>/journal.jsonl <round-number>
       read-journal.py <transcriptDir>/journal.jsonl --history
"""

import argparse
import json
import sys


def main():
    parser = argparse.ArgumentParser(
        prog="read-journal.py",
        usage="read-journal.py <transcriptDir>/journal.jsonl (<round-number> | --history)",
    )
    parser.add_argument("journal")
    parser.add_argument("round", nargs="?", type=round_number)
    parser.add_argument("--history", action="store_true", help="one line of counts per round, oldest first")
    opts = parser.parse_args()
    if opts.history:
        print(json.dumps(history(opts.journal), indent=2))
        return
    if opts.round is None:
        parser.error("give a round number, or --history for every round")

    verdicts, rulings, records_found = collect_round(opts.journal, opts.round)
    if records_found == 0:
        # An empty result on stdout is otherwise indistinguishable from a genuinely clean round.
        print(f"read-journal: no records for round {opts.round} in {opts.journal}", file=sys.stderr)
    print(json.dumps({"counts": counts_of(verdicts), "verdicts": verdicts, "rulings": rulings}, indent=2))


def collect_round(journal, target_round):
    """(verdicts by reviewer, rulings by reviewer, how many journal records were for this round)."""
    verdicts, rulings = {}, {}
    records_found = 0
    for parsed in records(journal):
        result = parsed.get("result")
        if not isinstance(result, dict) or result.get("round") != target_round:
            continue
        records_found += 1
        for verdict in as_list(result.get("verdicts")):
            if isinstance(verdict, dict) and "reviewer" in verdict:
                verdicts[verdict["reviewer"]] = verdict_for_caller(verdict)
        for decision in as_list(result.get("decisions")):
            if isinstance(decision, dict) and "reviewer" in decision:
                rulings.setdefault(decision["reviewer"], []).append(decision_for_caller(decision))
    return verdicts, rulings, records_found


def verdict_for_caller(verdict):
    kept = {"outcome": verdict.get("outcome"), "findings": as_list(verdict.get("findings"))}
    for flag in ("agentFailed", "skipped"):
        if verdict.get(flag):
            kept[flag] = True
    if verdict.get("technicalProblems"):
        kept["technicalProblems"] = verdict["technicalProblems"]
    return {k: v for k, v in kept.items() if v is not None}


def decision_for_caller(decision):
    return {k: decision[k] for k in ("findingTitle", "accepted", "reason") if k in decision}


def records(journal):
    """Every journal line that parsed into a dict — a partial line from a journal still being appended
    costs itself, not the round."""
    with open(journal, encoding="utf-8") as f:
        for line in f:
            try:
                parsed = json.loads(line)
            except ValueError:
                continue
            # `null`/array/number lines parse fine but have no `.get`, so dict-guard before reading it.
            if isinstance(parsed, dict):
                yield parsed


def history(journal):
    """The counts of each round, oldest first — the rounds line, computed rather than recalled.

    A round with no verdict record is left out rather than counted as zero: a round in which a defense
    was rejected never runs review, and an all-zero line for it reads exactly like a perfect round.
    """
    rounds = {}
    for parsed in records(journal):
        result = parsed.get("result")
        # `True` is an `int` to isinstance, and would sort in beside round 1 and print as `true`.
        if not isinstance(result, dict) or type(result.get("round")) is not int:
            continue
        if "verdicts" not in result:
            continue
        seen = rounds.setdefault(result["round"], {})
        for verdict in as_list(result.get("verdicts")):
            if isinstance(verdict, dict) and "reviewer" in verdict:
                seen[verdict["reviewer"]] = verdict
    return [{"round": n, **counts_of(rounds[n])} for n in sorted(rounds)]


BY_OUTCOME = {
    "approved": "approved",
    "changes-requested": "changesRequested",
    "not-applicable": "notApplicable",
    "failed": "failed",
}


def counts_of(verdicts):
    counts = dict.fromkeys(("reviewers", *BY_OUTCOME.values(), "unreadable", "findings"), 0)
    for v in verdicts.values():
        counts["reviewers"] += 1
        counts["findings"] += len(as_list(v.get("findings")))
        key = BY_OUTCOME.get(v.get("outcome"))
        counts[key or "unreadable"] += 1
    return counts


def as_list(value):
    # A present-but-null or non-list container (`"verdicts": null` / `5`) would raise TypeError on
    # iteration; treat it as empty. `value or []` is not enough — a truthy non-list like 5 still crashes.
    return value if isinstance(value, list) else []


def round_number(value):
    try:
        return int(value)
    except ValueError:
        raise argparse.ArgumentTypeError(f"round must be an integer, got {value!r}")


if __name__ == "__main__":
    main()
