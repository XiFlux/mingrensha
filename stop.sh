#!/usr/bin/env bash
set -euo pipefail
. "$(dirname -- "$(readlink -f -- "${BASH_SOURCE[0]}")")/scripts/lib/lifecycle.sh"
mrs_init stop
mrs_lock
mrs_stop_locked
printf 'Stopped.\n'
