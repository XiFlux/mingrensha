#!/usr/bin/env bash
set -euo pipefail
. "$(dirname -- "$(readlink -f -- "${BASH_SOURCE[0]}")")/scripts/lib/lifecycle.sh"
mrs_init
mrs_lock
mrs_start_locked
