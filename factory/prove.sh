#!/usr/bin/env bash
# Station 3: prove a test fails on the base line (red) and passes here (green).
# Usage: ./factory/prove.sh <test-file>   (path from the repository root)
set -uo pipefail

if [ $# -ne 1 ] || [ ! -f "$1" ]; then
  echo "Usage: ./factory/prove.sh <test-file>" >&2
  exit 1
fi

t="$1"
BASE="${FACTORY_BASE:-construcao}"
ROOT="$(git rev-parse --show-toplevel)"
MAIN_ROOT="$(git worktree list --porcelain | awk '/^worktree /{print $2; exit}')"
base="$(git merge-base "$BASE" HEAD)"
old="$(mktemp -d)"
OUT="$ROOT/.factory"
mkdir -p "$OUT"
: > "$OUT/proof"

cleanup() {
  # Interrupted: the suites still running would keep the test database locked and the site's port busy.
  # INT and not TERM: it is the one that makes Playwright turn its server off.
  for job in $(jobs -p); do kill -INT -- "-$job" 2>/dev/null; done
  for _ in $(seq 50); do [ -z "$(jobs -pr)" ] && break; sleep 0.2; done
  for job in $(jobs -pr); do kill -KILL -- "-$job" 2>/dev/null; done
  git worktree remove --force "$old" >/dev/null 2>&1 || echo "note: temporary copy left at $old" >&2
}
trap cleanup EXIT
trap 'exit 130' INT TERM

no() {
  echo "REFUSED: $1"
  exit 1
}

# Makes a copy able to run its tests: Python packages for the API, shared Node packages for the site.
prepare() {
  if [ -f "$1/backend/pyproject.toml" ]; then
    (cd "$1/backend" && uv sync -q --python 3.13) || return 1
  fi
  if [ -f "$1/frontend/package.json" ] && [ ! -e "$1/frontend/node_modules" ] && [ -d "$MAIN_ROOT/frontend/node_modules" ]; then
    ln -s "$MAIN_ROOT/frontend/node_modules" "$1/frontend/node_modules"
  fi
}

# run <copy> <test-file, or a whole suite: "api", "unidade" or "telas">
run() {
  local dir="$1" file="$2" status=0 only=()
  if [ "$file" = "api" ] || [[ "$file" == backend/tests/* ]]; then
    [ "$file" = "api" ] || only=("${file#backend/}")
    if [ -f "$dir/backend/pyproject.toml" ]; then
      (cd "$dir/backend" && uv run -q pytest -q "${only[@]}") || status=1
    elif [ "$file" != "api" ]; then echo "no API project in this copy"; return 1; fi
  fi
  if [ "$file" = "unidade" ] || [[ "$file" == frontend/tests/unidade/* ]]; then
    [ "$file" = "unidade" ] || only=("${file#frontend/}")
    if [ -x "$dir/frontend/node_modules/.bin/vitest" ] && [ -f "$dir/frontend/package.json" ]; then
      (cd "$dir/frontend" && ./node_modules/.bin/vitest run "${only[@]}") || status=1
    elif [ "$file" != "unidade" ]; then echo "no site project in this copy"; return 1; fi
  fi
  if [ "$file" = "telas" ] || [[ "$file" == frontend/tests/telas/* ]]; then
    [ "$file" = "telas" ] || only=("${file#frontend/}")
    if [ -f "$dir/frontend/playwright.config.ts" ]; then
      (cd "$dir/frontend" && ./node_modules/.bin/playwright test "${only[@]}") || status=1
    elif [ "$file" != "telas" ]; then echo "no screen tests in this copy"; return 1; fi
  fi
  return $status
}

case "$t" in
  backend/tests/*|frontend/tests/unidade/*|frontend/tests/telas/*) ;;
  *) no "unknown kind of test: $t" ;;
esac

git worktree add -q --detach "$old" "$base"
mkdir -p "$old/$(dirname "$t")"
cp "$ROOT/$t" "$old/$t"
prepare "$old" > "$OUT/before.txt" 2>&1
prepare "$ROOT" > "$OUT/after.txt" 2>&1

# The old copy uses its own test database, so it never touches the data of this one.
PDV_TEST_DB=pdv_teste_antes run "$old" "$t" >> "$OUT/before.txt" 2>&1
before=$?
run "$ROOT" "$t" >> "$OUT/after.txt" 2>&1
after=$?

[ "$before" -eq 0 ] && no "test passes without your change"
[ "$after" -ne 0 ] && no "test still fails (see .factory/after.txt)"
# The three suites do not depend on each other, so they run at the same time.
# With `set -m` each one is a group of its own, which `cleanup` can end whole.
set -m
declare -A suites
for suite in api unidade telas; do
  run "$ROOT" "$suite" < /dev/null > "$OUT/all-$suite.txt" 2>&1 &
  suites[$suite]=$!
done
broken=""
for suite in "${!suites[@]}"; do
  wait "${suites[$suite]}" || broken+=" .factory/all-$suite.txt"
done
[ -n "$broken" ] && no "you broke another test (see$broken)"

echo "red before, for this reason:"
grep -vE '^\s*$' "$OUT/before.txt" | tail -4 | cut -c1-160 | sed 's/^/  | /'
# The merge step checks this file, so the proof always belongs to the final commit.
printf '%s %s %s\n' "$(git rev-parse HEAD)" "$(git status --porcelain | grep -vc '^?? \.factory/')" "$t" > "$OUT/proof"
echo "PROVED: red before, green after"
