#!/usr/bin/env bash
# Creates the disposable cluster `kayard-migration-rehearsal` (local only, trust auth on 127.0.0.1:54329, no production credentials).
# Needs PostgreSQL server binaries (tested: 16.15). Hosted is PG 17.6, see KAYARD-C-ENVIRONMENT-AND-REHEARSAL.md for the version caveat.
set -euo pipefail
B=${PGBIN:-/usr/lib/postgresql/16/bin}; R=${PGROOT:-/var/lib/kayard-migration-rehearsal}
mkdir -p "$R" /tmp/kayard-pgsock; chown postgres:postgres "$R" /tmp/kayard-pgsock; chmod 700 "$R"
runuser -u postgres -- "$B/initdb" -D "$R/data" -E UTF8 --locale=C.UTF-8 -A trust -U postgres
printf "listen_addresses='127.0.0.1'\nport=54329\nunix_socket_directories='/tmp/kayard-pgsock'\nfsync=off\ntimezone='UTC'\n" >> "$R/data/postgresql.conf"
runuser -u postgres -- "$B/pg_ctl" -D "$R/data" -l "$R/pg.log" -w start
