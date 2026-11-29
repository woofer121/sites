#!/usr/bin/env bash
# Read-only production: stage the two public static sites outside the live web root.
set -euo pipefail
umask 077
base="$HOME/o2switch-migration"
mkdir -p "$base"
repo="$base/sites"
if [[ ! -d "$repo/.git" ]]; then
  git clone --no-checkout https://github.com/woofer121/sites.git "$repo"
fi
git -C "$repo" fetch --prune origin main rvx-guide
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
release="$(mktemp -d "$base/release-$stamp-XXXXXX")"
mkdir -p "$release/dasoco" "$release/rvx"
git -C "$repo" archive origin/main dasoco | tar -x -C "$release"
git -C "$repo" archive origin/rvx-guide | tar -x -C "$release/rvx"
test -s "$release/dasoco/index.html"
test -s "$release/rvx/index.html"
printf '%s\n' "$(git -C "$repo" rev-parse origin/main)" > "$release/DASOCO_COMMIT"
printf '%s\n' "$(git -C "$repo" rev-parse origin/rvx-guide)" > "$release/RVX_COMMIT"
printf 'Staged release: %s\nNo production files were changed. Review files, external URLs and cPanel document roots before publishing.\n' "$release"
