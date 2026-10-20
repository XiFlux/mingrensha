#!/usr/bin/env bash
# Sourced by entry points; never call start.sh/stop.sh recursively while holding fd 9.
set -euo pipefail
mrs_die() { printf 'mingrensha: %s\n' "$*" >&2; exit 1; }
mrs_init() {
  umask 077
  local source_root mode="${1:-run}"
  source_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd -P)"
  MRS_ROOT="$(realpath -e -- "${APP_ROOT:-$source_root}")"
  export APP_ROOT="$MRS_ROOT"
  cd -- "$MRS_ROOT"
  if [[ "$mode" != stop ]]; then
    [[ -f .env ]] || mrs_die 'Create the private .env from .env.example first.'
    set -a; . ./.env; set +a
  fi
  [[ "$APP_ROOT" == "$MRS_ROOT" ]] || mrs_die 'Set APP_ROOT before launching the script, not to a different directory in .env.'
  [[ "$(uname -s)" == Linux ]] || mrs_die 'These process scripts require Linux /proc.'
  [[ "$EUID" -ne 0 && "$(id -un)" == "${RUN_USER:-www}" ]] || mrs_die "Run as ${RUN_USER:-www}, not root."
  if [[ "$mode" != stop ]]; then
    : "${DATABASE_URL:?DATABASE_URL is required}"
    : "${PUBLIC_ORIGIN:?PUBLIC_ORIGIN is required}"
    : "${COOKIE_SECURE:?COOKIE_SECURE is required}"
    : "${REGISTRATION_OPEN:?REGISTRATION_OPEN is required}"
  fi
  local tool
  for tool in flock readlink realpath; do command -v "$tool" >/dev/null || mrs_die "Missing preinstalled command: $tool"; done
  mkdir -p run data/tmp
  chmod 755 data
  chmod 700 run data/tmp
  export TMPDIR="$MRS_ROOT/data/tmp"
  MRS_PIDFILE="$MRS_ROOT/run/api.pid"
  [[ "$mode" != stop ]] || return 0
  for tool in setsid ss curl; do command -v "$tool" >/dev/null || mrs_die "Missing preinstalled command: $tool"; done
  MRS_ADDR="${HTTP_ADDR:-127.0.0.1:${PORT:-8080}}"
  MRS_PORT="${MRS_ADDR##*:}"
  [[ "$MRS_ADDR" == "127.0.0.1:$MRS_PORT" || "$MRS_ADDR" == "[::1]:$MRS_PORT" ]] || mrs_die 'HTTP_ADDR must be 127.0.0.1:<port> or [::1]:<port>.'
  [[ "$MRS_PORT" =~ ^[0-9]+$ && "$MRS_PORT" -ge 1 && "$MRS_PORT" -le 65535 ]] || mrs_die 'Invalid port.'
  [[ -z "${PORT:-}" || "$PORT" == "$MRS_PORT" ]] || mrs_die 'HTTP_ADDR and PORT disagree.'
  export HTTP_ADDR="$MRS_ADDR"
}
mrs_lock() { exec 9>"$MRS_ROOT/run/lifecycle.lock"; flock -x -w 60 9 || mrs_die 'Lifecycle lock timeout.'; }
mrs_release() {
  local path
  path="$(realpath -e -- "$1")" || return 1
  [[ "$path" == "$MRS_ROOT/releases/"* && "$(dirname -- "$path")" == "$MRS_ROOT/releases" && -f "$path/bin/mingrensha" && ! -L "$path/bin/mingrensha" && -f "$path/web/index.html" && -f "$path/web/admin/index.html" ]] || return 1
  printf '%s\n' "$path"
}
mrs_proc_path() { readlink -- "/proc/$1/exe" 2>/dev/null || true; }
mrs_is_ours() {
  local pid="$1" exe; local -a argv=()
  [[ "$pid" =~ ^[0-9]+$ ]] || return 1
  exe="$(mrs_proc_path "$pid")"; exe="${exe% (deleted)}"
  [[ "$exe" == "$MRS_ROOT/releases/"*/bin/mingrensha ]] || return 1
  [[ "$(dirname -- "$(dirname -- "$(dirname -- "$exe")")")" == "$MRS_ROOT/releases" ]] || return 1
  mapfile -d '' -t argv < "/proc/$pid/cmdline" 2>/dev/null || return 1
  [[ "${argv[1]:-serve}" == serve ]]
}
mrs_pids() {
  local entry pid
  for entry in /proc/[0-9]*/exe; do pid="${entry#/proc/}"; pid="${pid%/exe}"; if mrs_is_ours "$pid"; then printf '%s\n' "$pid"; fi; done
}
mrs_start_tick() {
  local stat; local -a fields
  stat="$(cat "/proc/$1/stat" 2>/dev/null)" || return 1
  read -r -a fields <<< "${stat##*) }"
  printf '%s\n' "${fields[19]}"
}
mrs_record() { local pid="$1"; printf '%s\n%s\n%s\n' "$pid" "$(mrs_start_tick "$pid")" "$(mrs_proc_path "$pid")" > "$MRS_PIDFILE.pending"; mv -f -- "$MRS_PIDFILE.pending" "$MRS_PIDFILE"; }
mrs_stop_locked() {
  local pid tick exe now deadline; local -a pids=()
  if [[ -f "$MRS_PIDFILE" ]]; then
    pid="$(sed -n '1p' "$MRS_PIDFILE")"; tick="$(sed -n '2p' "$MRS_PIDFILE")"; exe="$(sed -n '3p' "$MRS_PIDFILE")"
    if mrs_is_ours "$pid" && [[ "$(mrs_start_tick "$pid")" == "$tick" && "$(mrs_proc_path "$pid")" == "$exe" ]]; then pids+=("$pid"); fi
  fi
  while IFS= read -r pid; do [[ -z "$pid" ]] || pids+=("$pid"); done < <(mrs_pids)
  for pid in "${pids[@]}"; do if mrs_is_ours "$pid"; then kill -TERM "$pid" 2>/dev/null || true; fi; done
  deadline=$((SECONDS + 14))
  while [[ -n "$(mrs_pids)" && "$SECONDS" -lt "$deadline" ]]; do sleep 0.1; done
  while IFS= read -r pid; do if [[ -n "$pid" ]] && mrs_is_ours "$pid"; then kill -KILL "$pid" 2>/dev/null || true; fi; done < <(mrs_pids)
  for now in {1..10}; do [[ -z "$(mrs_pids)" ]] && break; sleep 0.1; done
  [[ -z "$(mrs_pids)" ]] || mrs_die 'Backend processes remain after stop.'
  rm -f -- "$MRS_PIDFILE"
}
mrs_listener() { ss -H -ltnp "sport = :$MRS_PORT"; }
mrs_live() { curl --noproxy '*' --silent --fail --max-time 2 "http://$MRS_ADDR/health/live" >/dev/null; }
mrs_start_locked() {
  local release binary listener pid deadline; local -a owners=()
  release="$(mrs_release "$MRS_ROOT/current")" || mrs_die 'current is not a complete release; run activate.sh first.'
  binary="$release/bin/mingrensha"
  [[ -x "$binary" ]] || mrs_die 'Backend is not executable; activate the release first.'
  listener="$(mrs_listener)"
  if [[ -n "$listener" ]]; then
    mapfile -t owners < <(printf '%s\n' "$listener" | grep -oE 'pid=[0-9]+' | cut -d= -f2 | sort -u)
    [[ "${#owners[@]}" -gt 0 ]] || mrs_die 'Port is occupied by an unidentified process.'
    for pid in "${owners[@]}"; do mrs_is_ours "$pid" || mrs_die 'Port is occupied by another application; refusing to kill it.'; done
    if [[ "${#owners[@]}" -eq 1 && "$(mrs_proc_path "${owners[0]}")" == "$binary" ]] && mrs_live; then mrs_record "${owners[0]}"; printf 'Already running.\n'; return 0; fi
  fi
  mrs_stop_locked
  # stdout/stderr remain attached to the panel's existing log collector. The daemon must not inherit the lock.
  setsid -- "$binary" serve </dev/null 9>&- &
  deadline=$((SECONDS + ${START_TIMEOUT:-60}))
  while (( SECONDS < deadline )); do
    listener="$(mrs_listener)"
    if [[ -n "$listener" ]] && mrs_live; then
      mapfile -t owners < <(printf '%s\n' "$listener" | grep -oE 'pid=[0-9]+' | cut -d= -f2 | sort -u)
      if [[ "${#owners[@]}" -eq 1 && "$(mrs_proc_path "${owners[0]}")" == "$binary" ]]; then mrs_record "${owners[0]}"; printf 'Started on %s.\n' "$MRS_ADDR"; return 0; fi
    fi
    sleep 0.25
  done
  mrs_stop_locked
  mrs_die 'Startup failed; check the panel stdout/stderr log.'
}
mrs_switch() {
  local name="$1" release="$2"
  if [[ -L "$MRS_ROOT/run/$name.pending" ]]; then rm -f -- "$MRS_ROOT/run/$name.pending"; fi
  ln -s -- "${release#"$MRS_ROOT/"}" "$MRS_ROOT/run/$name.pending"
  mv -Tf -- "$MRS_ROOT/run/$name.pending" "$MRS_ROOT/$name"
}
