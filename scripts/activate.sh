#!/usr/bin/env bash
set -euo pipefail
. "$(dirname -- "${BASH_SOURCE[0]}")/lib/lifecycle.sh"
mrs_init; mrs_lock
[[ $# -eq 1 && "$1" =~ ^[a-zA-Z0-9._-]+$ ]] || mrs_die 'Usage: activate.sh <release-directory-name>'
next="$(mrs_release "$MRS_ROOT/releases/$1")" || mrs_die 'Candidate release is incomplete.'
[[ -z "$(mrs_pids)" ]] || mrs_die 'Stop the backend before activating a release.'
chmod 755 "$MRS_ROOT/releases" "$next" "$next/bin"
chmod 755 "$next/bin/mingrensha"
if [[ -f "$next/bin/packctl" ]]; then chmod 755 "$next/bin/packctl"; fi
find "$next/web" -type d -exec chmod 755 {} +
find "$next/web" -type f -exec chmod 644 {} +
if [[ -L current ]]; then old="$(mrs_release "$MRS_ROOT/current")" || mrs_die 'Invalid current release.'; [[ "$old" != "$next" ]] || exit 0; mrs_switch previous "$old"; fi
mrs_switch current "$next"
printf 'Activated %s.\n' "$1"
