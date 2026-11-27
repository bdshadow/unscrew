#!/usr/bin/env bash
# Tests for plugins/unscrew/workflow/style.mjs
#
# Every case that writes a file or runs --fix does so against a throwaway copy of the plugin, never
# the real one: style.mjs resolves the tree it covers from its own location, and --fix rewrites
# whatever it finds there. Whether the committed tree is clean is style.test.mjs's case, which
# verify.mjs runs.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
source "$SCRIPT_DIR/lib.sh"

REAL_PROJECT_DIR=$(get_real_project_dir)
PLUGIN="$REAL_PROJECT_DIR/plugins/unscrew"
STYLE="$PLUGIN/workflow/style.mjs"

SANDBOX=$(mktemp -d)
trap 'rm -rf "$SANDBOX"' EXIT

# The gate walks these directories and prettier is handed the globs by name, so each has to exist
# even where this test has nothing to put in it.
mkdir -p "$SANDBOX/workflow/src" "$SANDBOX/workflow/test" "$SANDBOX/skills/this/reference"
cp "$STYLE" "$SANDBOX/workflow/style.mjs"
cp "$PLUGIN/.prettierrc.json" "$PLUGIN/ruff.toml" "$SANDBOX/"
printf 'export const meta = {}\n' > "$SANDBOX/workflow/meta.js"
printf "export const seed = { a: 1 }\n" > "$SANDBOX/workflow/src/_seed.js"
printf "export const seed = { a: 1 }\n" > "$SANDBOX/workflow/test/_seed.mjs"
printf 'seed = {"a": 1}\n' > "$SANDBOX/workflow/test/_seed.py"
printf '# Sandbox\n\nOne already-formatted file per glob, so a glob that matches nothing shows up as a dead gate.\n' > "$SANDBOX/README.md"
# The generated artifact must stay outside every gate: --fix would rewrite the one file that may
# never be hand-edited. Left deliberately unformatted, so an exclusion that lapses fails a case.
printf 'export const generated =  {a:1,   b:2}\n' > "$SANDBOX/workflow/unscrew.js"

SANDBOX_STYLE="$SANDBOX/workflow/style.mjs"
PROBE_JS="$SANDBOX/workflow/test/_style_probe.mjs"
PROBE_PY="$SANDBOX/workflow/test/_style_probe.py"
PROBE_MD="$SANDBOX/_style_probe.md"

test_start "every gate reports that it ran, over a clean tree holding an unformatted generated script"
out=$(node "$SANDBOX_STYLE" 2>&1) && rc=0 || rc=$?
missing=$(for gate in "prettier (js)" "prettier (markdown)" "ruff (python)" "line width"; do
  grep -q "^ok     $gate" <<<"$out" || echo "$gate"
done)
if [[ $rc -eq 0 && -z $missing ]]; then
  test_pass
else
  test_fail "expected every gate to report ok; rc=$rc, gates not reporting ok: ${missing:-none}. Output: $out"
fi

# Leaves the run's output in $out for the caller to grep.
reports_the_probe() {
  local probe=$1 unformatted=$2
  printf '%b' "$unformatted" > "$probe"
  out=$(node "$SANDBOX_STYLE" 2>&1) && rc=0 || rc=$?
  rm -f "$probe"
  [[ $rc -ne 0 ]] && grep -q "$(basename "$probe")" <<<"$out"
}

test_start "unformatted javascript is reported, with the command that fixes it"
if reports_the_probe "$PROBE_JS" 'export const probe =  {a:1,   b:2}\n' && grep -q -- "--fix" <<<"$out"; then
  test_pass
else
  test_fail "expected a non-zero exit naming the file and the fix command, got rc=$rc: $out"
fi

test_start "a misaligned markdown table is reported"
if reports_the_probe "$PROBE_MD" '| a | bbb |\n| --- | --- |\n| 1 | 2 |\n'; then
  test_pass
else
  test_fail "expected a non-zero exit naming the markdown probe, got rc=$rc: $out"
fi

test_start "unformatted python is reported"
if reports_the_probe "$PROBE_PY" 'x   =    {"a":1}\n'; then
  test_pass
else
  test_fail "expected a non-zero exit naming the python probe, got rc=$rc: $out"
fi

test_start "--fix rewrites rather than reporting"
printf 'x   =    {"a":1}\n' > "$PROBE_PY"
node "$SANDBOX_STYLE" --fix >/dev/null 2>&1
if node "$SANDBOX_STYLE" >/dev/null 2>&1 && grep -q '^x = {"a": 1}$' "$PROBE_PY"; then
  test_pass
else
  test_fail "--fix did not leave the tree clean: $(cat "$PROBE_PY")"
fi
rm -f "$PROBE_PY"

test_start "--fix leaves the generated workflow script byte-for-byte alone"
GENERATED="$SANDBOX/workflow/unscrew.js"
printf 'export const generated =  {a:1,   b:2}\n' > "$GENERATED"
before=$(cksum < "$GENERATED")
node "$SANDBOX_STYLE" --fix >/dev/null 2>&1
after=$(cksum < "$GENERATED")
if [[ $before == "$after" ]]; then
  test_pass
else
  test_fail "--fix rewrote the generated script: $(cat "$GENERATED")"
fi

# String(): console.log of a bare number goes through util.inspect, which colourises on a TTY.
width=$(node -e 'console.log(String(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).printWidth))' "$PLUGIN/.prettierrc.json")

test_start "an over-long line is reported whatever is on it, against the width in .prettierrc.json"
missed=""
for kind in comment string; do
  case $kind in
    comment) python3 -c "open('$PROBE_JS','w').write('// ' + 'x '*$width + '\n')" ;;
    string) python3 -c "open('$PROBE_JS','w').write(\"export const s = '\" + 'y'*$width + \"'\n\")" ;;
  esac
  out=$(node "$SANDBOX_STYLE" 2>&1) && rc=0 || rc=$?
  if [[ $rc -eq 0 ]] || ! grep -q "line(s) over $width" <<<"$out"; then
    missed="$missed $kind(rc=$rc)"
  fi
done
rm -f "$PROBE_JS"
if [[ -z $missed ]]; then
  test_pass
else
  test_fail "an over-long line must fail the gate at the .prettierrc.json width; not reported for:$missed"
fi

test_start "--tools prints a pinned version for each formatter"
tools=$(node "$STYLE" --tools)
if grep -qE '^prettier@[0-9]+\.[0-9]+\.[0-9]+ ruff==[0-9]+\.[0-9]+\.[0-9]+$' <<<"$tools"; then
  test_pass
else
  test_fail "--tools must print pinned versions CI can install, got: $tools"
fi

test_start "a formatter that cannot run skips by default but fails under --strict"
# The trimmed PATH is what removes ruff. Both runs name ruff, so a different gate going dark cannot
# satisfy this case in its place.
trimmed=/usr/bin:/bin:"$(dirname "$(command -v node)")"
lenient=$(PATH=$trimmed node "$SANDBOX_STYLE" 2>&1) && lrc=0 || lrc=$?
strict=$(PATH=$trimmed node "$SANDBOX_STYLE" --strict 2>&1) && src=0 || src=$?
if [[ $lrc -eq 0 && $src -ne 0 ]] &&
  grep -q "WARNING: ruff (python) not available" <<<"$lenient" &&
  grep -q "ruff (python) could not run" <<<"$strict" &&
  grep -q "never ran" <<<"$strict"; then
  test_pass
else
  test_fail "expected ruff to skip leniently and fail under --strict, got lenient=$lrc strict=$src: $strict"
fi

print_summary
