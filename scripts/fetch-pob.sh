#!/usr/bin/env bash
# Downloads the pinned Path of Building Community releases, keeping only what
# the headless engine needs: the Lua sources, data, the current passive tree
# (no images) and PoB's Lua libraries.
#   PoE1: src-tauri/pob-version.txt  → src-tauri/pob/  (about 210 MB instead of 1.1 GB)
#   PoE2: src-tauri/pob2-version.txt → src-tauri/pob2/ (about 45 MB)
# Skips a download when the folder already holds the pinned version.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# fetch <folder> <GitHub repository>
fetch() {
  local name="$1" github="$2"
  local version dest repo latest
  version="$(tr -d '[:space:]' < "$root/src-tauri/$name-version.txt")"
  dest="$root/src-tauri/$name"
  if [ -f "$dest/VERSION" ] && [ "$(cat "$dest/VERSION")" = "$version" ]; then
    echo "Path of Building $version already in src-tauri/$name"
    return
  fi

  # Fetch the tree without file contents, then check out only the paths we keep.
  repo="$work/$name"
  git clone --quiet --depth 1 --branch "$version" --filter=blob:none --no-checkout \
    "https://github.com/PathOfBuildingCommunity/$github.git" "$repo"
  latest="$(git -C "$repo" show HEAD:src/GameVersions.lua | sed -n 's/.*"\([0-9]*_[0-9]*\)" }$/\1/p' | tail -1)"
  if [ -z "$latest" ]; then
    echo "Could not read the latest tree version from GameVersions.lua" >&2
    exit 1
  fi
  git -C "$repo" ls-tree -r --name-only HEAD \
    | grep -E '^(LICENSE\.md|runtime/lua/.*|src/.*)$' \
    | grep -vE '^src/(Export|Assets)/' \
    | grep -vE '^src/TreeData/|\.dds\.zst$' > "$work/keep"
  git -C "$repo" ls-tree -r --name-only HEAD \
    | grep -E "^src/TreeData/(${latest}/[^/]+\.lua|3_19/Assets\.lua|legion/[^/]+\.lua|[^/]+\.lua)$" >> "$work/keep" || true
  git -C "$repo" -c gc.auto=0 -c maintenance.auto=false checkout --quiet HEAD --pathspec-from-file="$work/keep"

  rm -rf "$dest"
  mkdir -p "$dest"
  cp -R "$repo/src" "$repo/runtime" "$repo/LICENSE.md" "$dest/"
  # Written last: a folder without it is fetched again.
  echo "$version" > "$dest/VERSION"
  echo "Path of Building $version (tree $latest) → src-tauri/$name ($(du -sh "$dest" | cut -f1))"
}

fetch pob PathOfBuilding
fetch pob2 PathOfBuilding-PoE2
