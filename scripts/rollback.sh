#!/usr/bin/env bash
set -euo pipefail
. "$(dirname -- "${BASH_SOURCE[0]}")/lib/lifecycle.sh"
mrs_init; mrs_lock
[[ -z "$(mrs_pids)" ]] || mrs_die 'Stop the backend before rollback.'
old="$(mrs_release "$MRS_ROOT/previous")" || mrs_die 'Previous release is unavailable.'
current_release="$(mrs_release "$MRS_ROOT/current")" || mrs_die 'Current release is unavailable.'
# Operators must establish database compatibility; never silently restore or downgrade the database.
[[ "${1:-}" == --schema-compatible ]] || mrs_die 'Confirm database compatibility first; then pass --schema-compatible. No database changes are made.'
mrs_switch current "$old"; mrs_switch previous "$current_release"
printf 'Program/static rollback completed. Database and uploads unchanged.\n'
