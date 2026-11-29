#!/usr/bin/env bash
# Read-only production: stage the DASOCO site outside the live web root.
set -euo pipefail
umask 077
base="$HOME/o2switch-migration"
mkdir -p "$base"
repo="$base/sites"
if [[ ! -d "$repo/.git" ]]; then
  git clone --no-checkout https://github.com/woofer121/sites.git "$repo"
fi
git -C "$repo" fetch --prune origin main
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
release="$(mktemp -d "$base/release-$stamp-XXXXXX")"
mkdir -p "$release/dasoco"
git -C "$repo" archive origin/main dasoco | tar -x -C "$release"
test -s "$release/dasoco/index.html"
printf '%s\n' "$(git -C "$repo" rev-parse origin/main)" > "$release/DASOCO_COMMIT"
printf 'Staged DASOCO release: %s\nNo production files were changed. Review the origin, API endpoints and cPanel document root before publishing.\n' "$release"
