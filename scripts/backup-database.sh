#!/bin/bash
# Complete logical export, outside the repository. No automatic backup deletion.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec node "$ROOT/recovery/create-backup.mjs" "$@"
