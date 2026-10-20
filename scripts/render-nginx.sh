#!/usr/bin/env bash
set -euo pipefail
. "$(dirname -- "${BASH_SOURCE[0]}")/lib/lifecycle.sh"
mrs_init
uploads="${UPLOAD_DIR:-data/uploads}"; [[ "$uploads" == /* ]] || uploads="$MRS_ROOT/$uploads"
uploads="$(realpath -m -- "$uploads")"
[[ "$uploads" == "$MRS_ROOT/"* ]] || mrs_die 'UPLOAD_DIR is outside the application.'
for value in "$MRS_ROOT" "$uploads"; do
  [[ "$value" != *'$'* && "$value" != *'"'* && "$value" != *'\'* && "$value" != *$'\n'* && "$value" != *$'\r'* ]] || mrs_die 'Path contains characters requiring manual Nginx escaping.'
done
template="$(cat "$MRS_ROOT/deploy/baota/nginx.conf.example")"
template="${template//__APP_ROOT__/"$MRS_ROOT"}"
template="${template//__UPLOAD_PUBLIC_DIR__/"$uploads/public"}"
template="${template//__HTTP_ADDR__/"$MRS_ADDR"}"
printf '%s\n' "$template" > "$MRS_ROOT/run/nginx.generated.conf"
printf 'Review %s/run/nginx.generated.conf and merge manually. No system configuration was changed.\n' "$MRS_ROOT"
