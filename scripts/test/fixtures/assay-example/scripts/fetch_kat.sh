#!/usr/bin/env bash
#
# Fetch the reference's known-answer tests into kat/reference/ (data only; nothing from the
# reference is built or run). Pin the reference by commit, never by branch.
set -euo pipefail

REFERENCE_URL=""      # e.g. https://github.com/<team>/<scheme>
REFERENCE_COMMIT=""   # a full commit hash
KAT_SUBDIR=""         # the directory of .rsp files in the reference

if [ -z "$REFERENCE_URL" ]; then
  echo "no reference pinned yet: set REFERENCE_URL, REFERENCE_COMMIT and KAT_SUBDIR"
  exit 0
fi
if ! [[ "$REFERENCE_COMMIT" =~ ^[0-9a-f]{40}$ ]]; then
  echo "error: REFERENCE_COMMIT must be a full commit hash" >&2
  exit 1
fi

dest="kat/reference"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
git -C "$work" init -q
git -C "$work" remote add origin "$REFERENCE_URL"
git -C "$work" fetch -q --depth=1 origin "$REFERENCE_COMMIT"
git -C "$work" checkout -q FETCH_HEAD
rm -rf "$dest"
mkdir -p "$dest"
cp -R "$work/$KAT_SUBDIR/." "$dest/"
echo "fetched $(find "$dest" -name '*.rsp' | wc -l) .rsp files at $REFERENCE_COMMIT"
