#!/usr/bin/env bash
set -euo pipefail
. "$(dirname -- "${BASH_SOURCE[0]}")/lib/lifecycle.sh"
mrs_init; mrs_lock
if [[ -n "${1:-}" ]]; then
  [[ "$1" =~ ^[a-zA-Z0-9._-]+$ ]] || mrs_die 'Invalid release ID.'
  release="$(mrs_release "$MRS_ROOT/releases/$1")" || mrs_die 'Backup candidate is incomplete.'
else
  release="$(mrs_release "$MRS_ROOT/current")" || mrs_die 'Use backup.sh <candidate-release-id> for the first upgrade.'
fi
uploads="${UPLOAD_DIR:-data/uploads}"; [[ "$uploads" == /* ]] || uploads="$MRS_ROOT/$uploads"
uploads="$(realpath -m -- "$uploads")"
[[ "$uploads" == "$MRS_ROOT/"* ]] || mrs_die 'UPLOAD_DIR is outside the application.'
running=false; [[ -z "$(mrs_pids)" ]] || running=true
if "$running"; then mrs_stop_locked; fi
trap 'if "$running"; then mrs_start_locked; fi' EXIT
stamp="$(date -u +%Y%m%dT%H%M%SZ)-$$"
destination="$MRS_ROOT/backups/$stamp"
mkdir -p -- "$destination"
"$release/bin/mingrensha" backup --file "$destination/database.dump" 9>&-
if [[ -d "$uploads" ]]; then tar -C "$uploads" -czf "$destination/uploads.tar.gz" .; fi
packages="${CHARACTER_PACKAGE_DIR:-data/character-packages}"; [[ "$packages" == /* ]] || packages="$MRS_ROOT/$packages"
packages="$(realpath -m -- "$packages")"
[[ "$packages" == "$MRS_ROOT/"* ]] || mrs_die 'CHARACTER_PACKAGE_DIR is outside the application.'
if [[ -d "$packages" ]]; then tar -C "$packages" -czf "$destination/character-packages.tar.gz" .; fi
cp -- "$release/release.json" "$destination/release.json"
printf 'Securely copy .env separately; it is intentionally not bundled here.\n' > "$destination/README.txt"
(cd -- "$destination"; sha256sum database.dump release.json > SHA256SUMS; if [[ -f uploads.tar.gz ]]; then sha256sum uploads.tar.gz >> SHA256SUMS; fi; if [[ -f character-packages.tar.gz ]]; then sha256sum character-packages.tar.gz >> SHA256SUMS; fi)
printf 'Consistent backup: %s\n' "$destination"
