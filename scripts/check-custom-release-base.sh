#!/usr/bin/env bash
# Fails unless customReleaseBases.ts lists this custom version with an upstream nightly that the
# checkout contains. Later builds use that list to tell which fixes a running launcher has.
set -euo pipefail
cd "$(dirname "$0")/.."

file=apps/server/src/cloud/customReleaseBases.ts
version=$(sed -n 's/^  "version": "\(.*\)",$/\1/p' apps/server/package.json)
base=$(sed -n "s/^  \"$version\": \"\(.*\)\",\$/\1/p" "$file")
if [ -z "$base" ]; then
  echo "$file has no entry for $version. Run \`git fetch upstream --tags\`, then add the nightly" >&2
  echo "that \`git describe --tags --abbrev=0 --match 'v*-nightly.*'\` prints." >&2
  exit 1
fi
if ! git merge-base --is-ancestor "refs/tags/v$base" HEAD; then
  echo "$file says $version contains $base, but this checkout does not (or the tag is missing)." >&2
  exit 1
fi
