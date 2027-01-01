#!/bin/sh
# Limit heavy Vitest runs (tests/sim, tests/levels, full test:unit) machine-wide: several lanes share one Mac and parallel test runs
# saturate it. SIM_SLOTS (default 2) runs may proceed at once; the rest wait for a free slot.
# Wrap heavy sim/unit runs, never plain builds. Without lockf (e.g. Linux CI) just run.
# SIM_WAIT (seconds, default 0) queues on a slot instead of polling when validation is starved.
command -v lockf >/dev/null 2>&1 || exec "$@"
# Re-entrant: a command already running under this lock (e.g. verify inside an outer wrapper) must not take a second slot.
[ -n "${MI_SIM_LOCK_HELD:-}" ] && exec "$@"
export MI_SIM_LOCK_HELD=1
base="${SIM_LOCK:-/tmp/minor-incident-sim.lock}"
slots="${SIM_SLOTS:-2}"
# 1 January 2027: four lanes with two runs each and one over the cap filled 16 GB and ended the session. On a Mac nobody gets more
# than two slots, and a run only starts while SIM_FREE percent of the memory (default 35) are free.
[ "$slots" -gt 2 ] && slots=2
free() { memory_pressure -Q 2>/dev/null | awk -F': *' '/free percentage/ { print $2 + 0 }'; }
wait_started=$(node -p 'Date.now()')
export PATH="$PWD/node_modules/.bin:$PATH"
started=$(mktemp "${TMPDIR:-/tmp}/mi-sim-start.XXXXXX") || exit 1
trap 'rm -f "$started"' EXIT
while :; do
  i=0
  left=$(free)
  if [ -n "$left" ] && [ "$left" -lt "${SIM_FREE:-35}" ]; then sleep 5; continue; fi
  while [ "$i" -lt "$slots" ]; do
    # Keep the inode: unlinking a lock file splits queued and newly arriving users.
    : > "$started"
    lockf -k -t "${SIM_WAIT:-0}" "$base.$i" sh -c 'exec 2>&3; printf x > "$1"; shift; node tools/qa/log-wait.mjs sim "$1"; shift; exec "$@"' sh "$started" "$wait_started" "$@" 3>&2 2>/dev/null; rc=$?
    if [ -s "$started" ] || [ "$rc" -ne 75 ]; then exit "$rc"; fi   # 75 = slot busy (EX_TEMPFAIL); anything else is the command's result
    i=$((i + 1))
  done
  sleep 2
done
