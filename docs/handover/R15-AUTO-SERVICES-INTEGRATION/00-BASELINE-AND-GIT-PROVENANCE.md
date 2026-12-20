# 00 — Baseline and Git provenance (R15)

## Baseline used
`KAYARD-KE-AUTO-SERVICES-TWO-CANONICAL-MODELS-CERTIFIED-20261129.zip` — SHA-256 `00168762da88f3cd254e61376f2f4c261e5a9aa3ae682325c0addb6473173670`, 219,459,941 bytes, 5,457 files. It was verified (hash, integrity, extraction) and extracted to a clean directory; all R15 work is a diff against that tree. The Auto Services ZIP was itself built on the R14 tree (R14 ZIP SHA `c80bd869…3343`, 5,422 files).

## Git provenance — status: BLOCKED
| Item | Status | Evidence / reason |
|---|---|---|
| ZIP contains `.git` | NO | By design (secrets/size policy). |
| Canonical repository | NOT VERIFIED | The prompt names `Themugo/KAYARD`; the owner's pushes have gone to `Themugo/KAYARD`. Confirm with `git remote -v` which is canonical. |
| R14 commit `faa36da70` | NOT VERIFIED here | Known only from the owner's pasted log, on branch `feat/r14-release-certification`, which was accidentally based on the R13 branch and conflicts with `main` (`773b29c0d`, R13 squash #279). |
| Cherry-pick of R14 commits | BLOCKED | No Git history or GitHub access in this workspace. No commit hash has been invented. |

The working tree already **contains** the R14 code (the Auto Services ZIP was built on it), so R14 content is present; what is missing is its *Git representation*. That is done on the owner's machine:

```
cd /d C:\Users\hp\Desktop\KAYARD-KE
git fetch origin
git log --oneline -5 origin/main
git log --oneline -5 origin/feat/r14-release-certification
```
Then, only if R14 is not yet on `main`: `git checkout main`, `git pull`, `git checkout -b feat/r14-clean`, `git cherry-pick faa36da70`, push, PR, **Squash and merge**. Because R15 files extracted on top include all R14 changes, an alternative is to skip the cherry-pick and commit R15 on a fresh branch from `main` (the diff will then include R14 + Auto Services + R15 together). Either way the result is the same tree.

## Files changed by R15 relative to baseline
See `11-CHANGE-LEDGER.md` (4 modified source files, 1 modified test, 1 modified `run.sh`, 3 new files: migration + journeys 46 and 47).
