#!/usr/bin/env bash
# Station 1: an isolated copy (Git worktree) for a single order.
# Usage: ./factory/new.sh <short-name>
set -euo pipefail

if [ $# -ne 1 ] || ! [[ "$1" =~ ^[a-z0-9][a-z0-9-]*$ ]]; then
  echo "Usage: ./factory/new.sh <short-name>  (lowercase letters, numbers and '-')" >&2
  exit 1
fi

name="$1"
BASE="${FACTORY_BASE:-construcao}"
MAIN_ROOT="$(git worktree list --porcelain | awk '/^worktree / && !seen++ {print $2}')"
STATIONS="$(dirname "$MAIN_ROOT")/pdv-estacoes"
dir="$STATIONS/$name"

mkdir -p "$STATIONS"
git worktree add -q "$dir" -b "$name" "$BASE"

[ -f "$MAIN_ROOT/.env" ] && cp "$MAIN_ROOT/.env" "$dir/.env"
# Shared packages for fast work. If the order changes package.json, replace the link with `npm install`.
if [ -d "$MAIN_ROOT/frontend/node_modules" ] && [ ! -e "$dir/frontend/node_modules" ]; then
  mkdir -p "$dir/frontend"
  ln -s "$MAIN_ROOT/frontend/node_modules" "$dir/frontend/node_modules"
fi

echo "station ready: $dir"
