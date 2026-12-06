#!/bin/bash
# KAYARD KE repository tidy-up. Moves only; nothing is deleted except one accidental 0-byte file.
# Safe to re-run. Uses git mv for tracked files (keeps history) and mv for untracked ones.
set -u
cd "$(git rev-parse --show-toplevel)" || exit 1
mv_() { # src dest-dir
  [ -e "$1" ] || return 0
  mkdir -p "$2"
  if git ls-files --error-unmatch "$1" >/dev/null 2>&1; then git mv "$1" "$2/" ; else mv "$1" "$2/"; fi
}
# 1. Root-level phase reports -> docs/history/root-reports
for f in IMPLEMENTATION-*.md MASTER-IMPLEMENTATION-*.md PHASE1-4-*.md KAYARD-PHASE-1-2-CHANGELOG.md BUILD-INFO-COMBINED-*.md DELIVERY-README-06E.md REAL-BROWSER-REGRESSION-*.md; do mv_ "$f" docs/history/root-reports; done
# 2. One-off Windows fix scripts -> scripts/legacy
for f in FIX-KAYARD-*.ps1; do mv_ "$f" scripts/legacy/windows-one-off; done
# 3. Search scratch notes -> docs/history/search-notes
for f in email-registration-search.txt email-sending-search.txt; do mv_ "$f" docs/history/search-notes; done
# 4. Second parallel documentation tree: reports/ -> docs/reports/
if [ -d reports ] && [ ! -e docs/reports ]; then
  if git ls-files --error-unmatch reports >/dev/null 2>&1; then git mv reports docs/reports; else mv reports docs/reports; fi
fi
# 5. Accidental 0-byte file committed on 2026-12-01 (name is a pasted code fragment)
f='backend/lockout.clearAllAttempts())'
if [ -f "$f" ] && [ ! -s "$f" ]; then rm -f "$f"; echo "removed empty stray file: $f"; fi
echo "restructure complete"
