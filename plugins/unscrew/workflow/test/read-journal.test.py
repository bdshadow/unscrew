#!/usr/bin/env python3
"""Contract test for reference/read-journal.py — the sole caller-facing result path.

Fixtures mirror the runtime's journal shape: a `result` record wrapping {round, verdicts|decisions}.
Run standalone or via workflow/verify.mjs.
"""

import json
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, "..", "..", "skills", "this", "reference", "read-journal.py")

FIXTURE = [
    json.dumps(
        {
            "type": "result",
            "agentId": "a1",
            "key": "k",
            "result": {
                "round": 1,
                "verdicts": [{"reviewer": "X", "findings": [{"title": "T"}]}],
            },
        }
    ),
    json.dumps(
        {
            "type": "result",
            "agentId": "a2",
            "key": "k",
            "result": {"round": 1, "verdicts": [{"reviewer": "X", "findings": [], "notes": "NOTES-TO-MY-FUTURE-SELF"}]},
        }
    ),
    json.dumps(
        {
            "type": "result",
            "agentId": "a3",
            "key": "k",
            "result": {
                "round": 1,
                "decisions": [{"reviewer": "Y", "findingTitle": "F", "accepted": True, "reason": "r"}],
            },
        }
    ),
    # a different round must not leak into the requested one
    json.dumps(
        {"type": "result", "agentId": "a4", "key": "k", "result": {"round": 2, "verdicts": [{"reviewer": "Z", "findings": []}]}}
    ),
    json.dumps(None),
    "{not valid json",
    json.dumps([1, 2, 3]),
    json.dumps(
        {
            "type": "result",
            "agentId": "a5",
            "key": "k",
            "result": {"round": 3, "verdicts": [{"findings": []}, None, {"reviewer": "V", "findings": []}]},
        }
    ),
    json.dumps(
        {
            "type": "result",
            "agentId": "a6",
            "key": "k",
            "result": {
                "round": 3,
                "decisions": ["str", {"findingTitle": "F2"}, {"reviewer": "W", "findingTitle": "F", "accepted": False}],
            },
        }
    ),
    json.dumps(
        {
            "type": "result",
            "agentId": "a7",
            "key": "k",
            "result": {
                "round": 5,
                "decisions": [
                    {"reviewer": "X", "findingTitle": "F1", "accepted": True, "reason": "r"},
                    {"reviewer": "X", "findingTitle": "F2", "accepted": False, "reason": "r"},
                ],
            },
        }
    ),
    json.dumps({"type": "result", "agentId": "a8", "key": "k", "result": {"round": 7, "verdicts": []}}),
    json.dumps({"type": "result", "agentId": "a9", "key": "k", "result": {"round": 11, "verdicts": None, "decisions": None}}),
    json.dumps({"type": "result", "agentId": "a10", "key": "k", "result": {"round": 11, "verdicts": 5}}),
    json.dumps(
        {
            "type": "result",
            "agentId": "a11",
            "key": "k",
            "result": {"round": 11, "verdicts": [{"reviewer": "OK", "findings": []}]},
        }
    ),
    json.dumps(
        {
            "type": "result",
            "agentId": "a12",
            "key": "k",
            "result": {
                "round": 13,
                "verdicts": [
                    {"reviewer": "P", "outcome": "approved", "findings": [{"title": "a"}, {"title": "b"}]},
                    {
                        "reviewer": "Q",
                        "outcome": "changes-requested",
                        "findings": [{"title": "d"}, {"title": "e"}, {"title": "f"}],
                    },
                    {"reviewer": "R", "outcome": "not-applicable", "findings": []},
                    {"reviewer": "S", "findings": [{"title": "g"}]},
                    {"reviewer": "T", "outcome": "failed", "findings": [], "technicalProblems": "NO-NETWORK"},
                ],
            },
        }
    ),
]


ROUND_RETRIED_VERDICT = 1
ROUND_MALFORMED_ELEMENTS = 3
ROUND_TWO_DECISIONS_FOR_ONE_REVIEWER = 5
ROUND_REVIEWED_BUT_CLEAN = 7
ROUND_NOT_IN_THE_JOURNAL = 9
ROUND_NULL_CONTAINERS = 11
ROUND_EVERY_OUTCOME = 13


# --history reads a journal end to end, so it needs a fixture whose rounds relate to each other.
HISTORY_FIRST_ROUND = 4
HISTORY_RULINGS_ONLY_ROUND = 5
HISTORY_SECOND_ROUND = 6

HISTORY_FIXTURE = [
    json.dumps(
        {
            "type": "result",
            "result": {
                "round": HISTORY_SECOND_ROUND,
                "verdicts": [{"reviewer": "P", "outcome": "approved", "findings": []}],
            },
        }
    ),
    json.dumps(
        {
            "type": "result",
            "result": {
                "round": HISTORY_FIRST_ROUND,
                "verdicts": [
                    {"reviewer": "P", "outcome": "changes-requested", "findings": [{"title": "a"}, {"title": "b"}]},
                    {"reviewer": "Q", "outcome": "approved", "findings": [{"title": "c"}]},
                ],
            },
        }
    ),
    # a round that never ran review — every defense was rejected, so it filed decisions and no verdicts
    json.dumps(
        {
            "type": "result",
            "result": {
                "round": HISTORY_RULINGS_ONLY_ROUND,
                "decisions": [{"reviewer": "P", "findingTitle": "a", "accepted": False}],
            },
        }
    ),
    json.dumps({"type": "result", "result": {"round": "not-a-round", "verdicts": [{"reviewer": "Z", "findings": []}]}}),
    json.dumps({"type": "result", "result": {"round": True, "verdicts": [{"reviewer": "Z", "findings": []}]}}),
    "{not valid json",
]


def run(round_no, lines):
    return run_argv([str(round_no)], lines)


def run_argv(argv_tail, lines):
    with tempfile.NamedTemporaryFile("w", suffix=".jsonl", delete=False) as f:
        f.write("\n".join(lines) + "\n")
        path = f.name
    try:
        p = subprocess.run([sys.executable, SCRIPT, path, *argv_tail], capture_output=True, text=True)
        assert p.returncode == 0, f"read-journal.py exited {p.returncode}: {p.stderr}"
        return json.loads(p.stdout), p.stderr
    finally:
        os.unlink(path)


def run_raw(argv_tail):
    p = subprocess.run([sys.executable, SCRIPT, *argv_tail], capture_output=True, text=True)
    return p.returncode, p.stderr


def a_bad_round_argument_and_a_missing_one_are_both_refused():
    code, err = run_raw(["/nonexistent/journal.jsonl", "notaround"])
    assert code != 0 and "must be an integer" in err, (code, err)

    code, err = run_raw(["/nonexistent/journal.jsonl"])
    assert code != 0 and "usage" in err, (code, err)

    code, err = run_raw(["--history"])
    assert code != 0 and "usage" in err, (code, err)


def a_retried_agent_supersedes_the_verdict_the_earlier_attempt_filed():
    out, _ = run(ROUND_RETRIED_VERDICT, FIXTURE)
    assert set(out["verdicts"]) == {"X"}, out
    assert out["verdicts"]["X"]["findings"] == [], out
    assert list(out["rulings"]) == ["Y"], out
    assert len(out["rulings"]["Y"]) == 1 and out["rulings"]["Y"][0]["accepted"] is True, out


def a_reviewers_notes_never_reach_the_caller():
    """They are written to its own next-round self, so printing them only spends the caller's context."""
    out, _ = run(ROUND_RETRIED_VERDICT, FIXTURE)
    assert "NOTES-TO-MY-FUTURE-SELF" not in json.dumps(out), out
    assert set(out["verdicts"]["X"]) <= {"outcome", "findings", "agentFailed", "skipped"}, out


def a_malformed_element_costs_itself_and_not_the_round():
    tol, _ = run(ROUND_MALFORMED_ELEMENTS, FIXTURE)
    assert set(tol["verdicts"]) == {"V"}, tol
    assert list(tol["rulings"]) == ["W"], tol


def a_null_or_non_list_container_is_tolerated_rather_than_crashing():
    """Reds without the as_list guard; the well-formed record beside it must still survive."""
    container, _ = run(ROUND_NULL_CONTAINERS, FIXTURE)
    assert set(container["verdicts"]) == {"OK"}, container


def two_decisions_for_one_reviewer_accumulate_rather_than_overwriting():
    acc, _ = run(ROUND_TWO_DECISIONS_FOR_ONE_REVIEWER, FIXTURE)
    assert len(acc["rulings"]["X"]) == 2, acc
    assert {d["findingTitle"] for d in acc["rulings"]["X"]} == {"F1", "F2"}, acc


def a_round_the_journal_never_recorded_says_so_on_stderr():
    empty, err = run(ROUND_NOT_IN_THE_JOURNAL, FIXTURE)
    assert empty["verdicts"] == {} and empty["rulings"] == {}, empty
    assert empty["counts"] == {
        "reviewers": 0,
        "approved": 0,
        "changesRequested": 0,
        "notApplicable": 0,
        "failed": 0,
        "unreadable": 0,
        "findings": 0,
    }, empty
    assert f"no records for round {ROUND_NOT_IN_THE_JOURNAL}" in err, err


def a_round_that_ran_and_came_back_clean_is_not_reported_as_missing():
    clean_round, clean_err = run(ROUND_REVIEWED_BUT_CLEAN, FIXTURE)
    assert clean_round["verdicts"] == {} and clean_round["rulings"] == {}, clean_round
    assert "no records" not in clean_err, clean_err


def the_counts_span_every_outcome_and_counts_findings_whatever_the_outcome():
    """An approving reviewer's two findings count toward the total like any other."""
    cen, _ = run(ROUND_EVERY_OUTCOME, FIXTURE)
    assert cen["counts"] == {
        "reviewers": 5,
        "approved": 1,
        "changesRequested": 1,
        "notApplicable": 1,
        "failed": 1,
        "unreadable": 1,
        "findings": 6,
    }, cen


def a_reviewers_technical_problems_reach_the_caller_and_only_when_it_wrote_some():
    out, _ = run(ROUND_EVERY_OUTCOME, FIXTURE)
    assert out["verdicts"]["T"] == {"outcome": "failed", "findings": [], "technicalProblems": "NO-NETWORK"}, out
    assert "technicalProblems" not in out["verdicts"]["P"], out


def history_prints_the_counts_of_each_round_oldest_first():
    """A non-integer round (`True` included) is no round, and a round that filed only decisions is left
    out rather than counted as a clean one."""
    hist, _ = run_argv(["--history"], HISTORY_FIXTURE)
    assert [line["round"] for line in hist] == [HISTORY_FIRST_ROUND, HISTORY_SECOND_ROUND], hist
    assert hist[0]["reviewers"] == 2 and hist[0]["findings"] == 3 and hist[0]["changesRequested"] == 1, hist
    assert hist[1]["reviewers"] == 1 and hist[1]["findings"] == 0 and hist[1]["approved"] == 1, hist


def main():
    a_bad_round_argument_and_a_missing_one_are_both_refused()
    a_retried_agent_supersedes_the_verdict_the_earlier_attempt_filed()
    a_reviewers_notes_never_reach_the_caller()
    a_malformed_element_costs_itself_and_not_the_round()
    a_null_or_non_list_container_is_tolerated_rather_than_crashing()
    two_decisions_for_one_reviewer_accumulate_rather_than_overwriting()
    a_round_the_journal_never_recorded_says_so_on_stderr()
    a_round_that_ran_and_came_back_clean_is_not_reported_as_missing()
    the_counts_span_every_outcome_and_counts_findings_whatever_the_outcome()
    a_reviewers_technical_problems_reach_the_caller_and_only_when_it_wrote_some()
    history_prints_the_counts_of_each_round_oldest_first()
    print("read-journal.test.py: ok")


main()
