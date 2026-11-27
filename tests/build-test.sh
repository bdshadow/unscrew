#!/usr/bin/env bash
# Tests for plugins/unscrew/workflow/build.mjs

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
source "$SCRIPT_DIR/lib.sh"

REAL_PROJECT_DIR=$(get_real_project_dir)
BUILD_DIR="$REAL_PROJECT_DIR/plugins/unscrew/workflow"

# Throwaway copy: a broken drift guard would otherwise rewrite the committed script.
sandbox_with() {
  local sandbox
  sandbox=$(mktemp -d)
  cp -R "$BUILD_DIR/." "$sandbox/"
  "$@" "$sandbox"
  printf '%s' "$sandbox"
}

hand_edit_script() { printf '\n// HAND-EDIT-MARKER\n' >> "$1/unscrew.js"; }

test_start "the committed script matches the sources"
if (cd "$BUILD_DIR" && node build.mjs --check >/dev/null 2>&1); then test_pass; else test_fail "build.mjs --check reported drift"; fi

test_start "--check reports drift on a hand-edited script"
sandbox=$(sandbox_with hand_edit_script)
if (cd "$sandbox" && node build.mjs --check >/dev/null 2>&1); then
  test_fail "build.mjs --check passed over a hand-edited script"
else
  out=$( (cd "$sandbox" && node build.mjs --check 2>&1) || true )
  assert_contains "$out" "DRIFT" "--check should name the drift" && test_pass
fi
rm -rf "$sandbox"

test_start "verify.mjs refuses to run its cases on a hand-edited script"
sandbox=$(sandbox_with hand_edit_script)
out=$( (cd "$sandbox" && node verify.mjs 2>&1) || true )
if grep -q "all green" <<<"$out"; then
  test_fail "verify.mjs reported all green over a hand-edited script"
else
  assert_contains "$out" "does not match the sources" "verify.mjs should stop at the drift gate" && test_pass
fi
rm -rf "$sandbox"

# verify.mjs imports compile() to diff the sources against the committed script. If importing
# build.mjs also wrote that script, the diff would compare the file against itself and every gate
# above would report success over a hand-edit.
test_start "importing build.mjs does not rewrite the script"
sandbox=$(sandbox_with hand_edit_script)
(cd "$sandbox" && node --input-type=module -e 'await import("./build.mjs")' >/dev/null 2>&1) || true
if grep -q "HAND-EDIT-MARKER" "$sandbox/unscrew.js"; then
  test_pass
else
  test_fail "importing build.mjs overwrote unscrew.js, which would make the drift check self-confirming"
fi
rm -rf "$sandbox"

print_summary
