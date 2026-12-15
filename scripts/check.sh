#!/usr/bin/env bash
# Every check that needs no network and no browser: the unit tests, the
# content checks and build drift, and a syntax check of every runtime script.
# Run before each commit; CI runs it first.
set -euo pipefail
cd "$(dirname "$0")/.."

node --test scripts/test/*.test.mjs
node scripts/build.mjs --check
for file in js/*.js js/*/*.js scripts/*.mjs scripts/lib/*.mjs; do
  node --check "${file}"
done
echo "check.sh: all passed"
