#!/usr/bin/env bash
# Helpers the tests in this directory source.

_PASSED=0
_FAILED=0

get_real_project_dir() {
  cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd
}

test_start() {
  printf '[TEST] %s ... ' "$1"
}

test_pass() {
  _PASSED=$((_PASSED + 1))
  printf 'PASS\n'
}

test_fail() {
  _FAILED=$((_FAILED + 1))
  printf 'FAIL\n       -> %s\n' "${1:-Unknown reason}"
}

assert_contains() {
  if [[ "$1" != *"$2"* ]]; then
    test_fail "${3:-Expected '$1' to contain '$2'}"
    return 1
  fi
}

print_summary() {
  printf '\nTests: %d passed, %d failed\n' "$_PASSED" "$_FAILED"
  [ "$_FAILED" -eq 0 ]
}
