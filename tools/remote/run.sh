#!/bin/sh
# Run a command for a worktree on the Hetzner pool or an admitted CPU-only Mac slot (host alias `mi-runner`, see docs/tools/remote-runner.md).
#   sh tools/remote/run.sh <worktree> [--pull <path>]... [--with <path>]... [--env K=V]... -- <command...>
# Syncs tracked + untracked-not-ignored files (minus heavy dev-only dirs) into the worktree's cache dir on the runner,
# copies that cache into a private per-run job dir, installs node_modules on a package-lock change, waits for one of
# RUNNER_SLOTS (default 2) remote slots, streams output, pulls back results, deletes the job dir, exits with the remote code.
# Parallel runs of the same worktree each get their own job dir, so they never write into each other's files.
set -u
D=$(cd "$(dirname "$0")" && pwd)
KEY="${MI_RUNNER_KEY:-$HOME/.ssh/mi-runner}"
case "${RUNNER_SLOTS:-2}" in ''|*[!0-9]*|0) echo "run.sh: RUNNER_SLOTS must be a positive integer" >&2; exit 64;; esac
usage() { echo "usage: sh tools/remote/run.sh <worktree> [--pull <path>]... [--with <path>]... [--env K=V]... -- <command...>" >&2; exit 64; }
[ $# -ge 3 ] || usage
WT=$(cd "$1" 2>/dev/null && pwd -P) || { echo "run.sh: no such worktree: $1" >&2; exit 64; }
shift
PULL=""; WITH=""; ENVS=""
while [ $# -gt 0 ]; do
  case "$1" in
    --pull) [ $# -ge 2 ] || usage; PULL="$PULL
$2"; shift 2 ;;
    --with) [ $# -ge 2 ] || usage; WITH="$WITH
$2"; shift 2 ;;
    --env) [ $# -ge 2 ] || usage; ENVS="$ENVS
$2"; shift 2 ;;
    --) shift; break ;;
    *) usage ;;
  esac
done
# Wrappers sometimes supply their own separator after ours. Normalize before
# enqueueing so admission and execution see the same actual executable.
while [ $# -gt 0 ] && [ "$1" = -- ]; do shift; done
[ $# -ge 1 ] || usage
git -C "$WT" rev-parse --git-dir >/dev/null 2>&1 || { echo "run.sh: $WT is not a git worktree" >&2; exit 64; }

sq() { printf "'%s'" "$(printf '%s' "$1" | sed "s/'/'\\\\''/g")"; }
SLUG="$(basename "$WT" | tr -c 'A-Za-z0-9_.\n-' '_')-$(printf '%s' "$WT" | shasum | cut -c1-6)"
CACHE="/srv/mi/ws/$SLUG"                    # per-worktree sync cache: only rsync and the manifest write here, under the sync lock
JOB="/srv/mi/jobs/$SLUG-$$-$(date +%s)"     # private per-run copy of the cache: the job runs here and is deleted afterwards
T0=$(date +%s)
LIST=$(mktemp "${TMPDIR:-/tmp}/mi-remote-list.XXXXXX")
LOCK="${TMPDIR:-/tmp}/mi-remote-sync-$SLUG.lock"
LOCKED=""
JOB_STARTED=""
RUN="$JOB.run"                              # detached-run state on the runner: log, pid, exit (deleted with the job dir)
CHUNK=$(mktemp "${TMPDIR:-/tmp}/mi-remote-chunk.XXXXXX")
LAUNCHED=""
LOCAL_PID=""
SSHO=""; HOST=""
cleanup() {
  rm -f "$LIST" "$CHUNK"
  [ -n "$LOCKED" ] && rmdir "$LOCK" 2>/dev/null
  [ -n "$JOB_STARTED" ] && ssh $SSHO "$HOST" "rm -rf -- $JOB $RUN" >/dev/null 2>&1
  return 0
}
# kill_remote: TERM the detached job's process group on the runner (the job runs under setsid, so pgid = pid).
kill_remote() {
  [ -n "$LAUNCHED" ] && ssh $SSHO "$HOST" "p=\$(cat $RUN/pid 2>/dev/null); [ -n \"\$p\" ] && kill -TERM -- -\$p 2>/dev/null; true" >/dev/null 2>&1
  return 0
}
trap cleanup EXIT
trap '[ -z "$LOCAL_PID" ] || { kill -TERM "$LOCAL_PID" 2>/dev/null; wait "$LOCAL_PID"; }; kill_remote; exit 130' INT TERM HUP

# File list: tracked + untracked-not-ignored, minus deleted files and dev-only heavy paths (override with --with <path>).
MI_WITH="$WITH" python3 -I - "$WT" > "$LIST" <<'PY'
import os, subprocess, sys
wt = sys.argv[1]
def git(*a):
    return subprocess.run(["git", "-C", wt, *a], check=True, capture_output=True).stdout.decode("utf-8", "surrogateescape").split("\0")[:-1]
files = set(git("ls-files", "-z", "-c", "-o", "--exclude-standard")) - set(git("ls-files", "-z", "-d"))
skip_dirs = ("test-results/", "initial-drafts/", "experiment/", "references/", "drafts-pipeline/", "epics-pipeline/", "folio-2025/", ".claude/", ".git/")
with_ = [w.strip("/") + "/" for w in os.environ.get("MI_WITH", "").split("\n") if w.strip()]
def keep(f):
    if any(f.startswith(w) or f == w[:-1] for w in with_): return True
    if f.startswith(skip_dirs) or (f + "/") in skip_dirs: return False
    if f.startswith("assets/") and f.rsplit(".", 1)[-1] in ("blend", "wav", "ogg", "mp3", "webm", "mp4"): return False
    return True
# Dangling symlinks (e.g. a removed sibling checkout) would make rsync fail.
out = sorted(f for f in files if keep(f) and os.path.exists(os.path.join(wt, f)))
sys.stdout.buffer.write(b"".join(f.encode("utf-8", "surrogateescape") + b"\0" for f in out))
PY
[ -s "$LIST" ] || { echo "run.sh: empty file list" >&2; exit 70; }

# Every lane takes a machine-wide FIFO ticket before choosing either slot type.
TICKET=$(python3 -I "$D/local-slot.py" enqueue "$$" "$WT") || exit 70
ticket_cleanup() { [ -z "${TICKET:-}" ] || python3 -I "$D/local-slot.py" remove "$TICKET"; }
trap 'ticket_cleanup; cleanup' EXIT
echo "[runner] queued FIFO $(basename "$TICKET"); remote preferred, eligible Mac CPU fallback"
while :; do
  SELECTED=$(python3 -I "$D/local-slot.py" choose "$TICKET" "$WT" -- "$@")
  if [ -n "$SELECTED" ]; then
    if [ "$SELECTED" = unavailable ]; then
      echo "run.sh: no healthy Hetzner runner (none running/provisioned; 'sh tools/remote/scale.sh add' creates one) and this command cannot run in the local Mac slot (only plain vitest/test:* commands can, on macOS with MI_LOCAL_FALLBACK != 0)" >&2
      exit 69
    fi
    if [ "$SELECTED" = local ]; then
      echo "[remote] runners full or unreachable; trying FIFO local Mac slot"
      MI_LOCAL_ENVS="$ENVS" python3 -I "$D/local-slot.py" run "$TICKET" "$WT" -- "$@" &
      LOCAL_PID=$!
      wait "$LOCAL_PID"; RC=$?; LOCAL_PID=""
      # 75 is an admission race only while the ticket still exists. The actual
      # command may also exit 75; it must never be executed twice.
      if [ "$RC" -eq 75 ] && [ -f "$TICKET" ]; then sleep 2; continue; fi
      echo "[local] done exit=$RC (results already in $WT)"
      exit "$RC"
    fi
    IP=$SELECTED
    break
  fi
  sleep 3
done
TQ=$(date +%s)   # admitted by the Mac FIFO: queue wait = TQ - T0, sync = T1 - TQ
HOST="runner@$IP"
SSHO="-i $KEY -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=no -o UserKnownHostsFile=$HOME/.ssh/known_hosts_mi-runner -o LogLevel=ERROR -o ControlMaster=auto -o ControlPath=$HOME/.ssh/cm-mir-%C -o ControlPersist=5m -o ServerAliveInterval=15 -o ServerAliveCountMax=8"

# retry <cmd...>: re-run up to 3 times when it fails with 255 (ssh connection failure). Other exit codes return at once.
retry() {
  n=0
  while :; do
    "$@"; rc=$?
    [ "$rc" -ne 255 ] && return "$rc"
    n=$((n + 1))
    [ "$n" -gt 3 ] && return "$rc"
    echo "[remote] connection failed (exit 255), retry $n/3" >&2
    sleep $((n * 3))
  done
}

# Serialize cache updates (sync, manifest, copy to job dir) across parallel runs of this worktree. mkdir lock, stale after 10 min.
i=0
until mkdir "$LOCK" 2>/dev/null; do
  if [ -n "$(find "$LOCK" -maxdepth 0 -mmin +10 2>/dev/null)" ]; then rmdir "$LOCK" 2>/dev/null; continue; fi
  i=$((i + 1)); [ "$i" -gt 600 ] && { echo "run.sh: sync lock busy: $LOCK" >&2; exit 70; }
  sleep 1
done
LOCKED=1

echo "[remote] sync $WT -> $IP:$CACHE"
# Garbage-collect stale sync caches before creating or updating this cache. A cache is
# protected while a job copied from it still has a process whose cwd is in that job dir.
GC='base=/srv/mi/ws; current='"$(sq "$CACHE")"'; dry='"${MI_GC_DRY:-0}"'; deleted=""; now=$(date +%s); free_gb() { df -Pk / | awk "NR==2{print int(\$4/1048576)}"; }; protected() { cache=$1; prefix=${cache##*/}; for gc_job in /srv/mi/jobs/$prefix-*; do [ -d "$gc_job" ] || continue; for c in /proc/[0-9]*/cwd; do t=$(readlink "$c" 2>/dev/null) || continue; case $t in "$gc_job"|"$gc_job"/*) return 0;; esac; done; done; return 1; }; remove_cache() { d=$1; [ "$d" = "$current" ] && return; protected "$d" && return; if [ "$dry" = 1 ]; then deleted="$deleted ${d##*/}(dry-run)"; else rm -rf -- "$d" && deleted="$deleted ${d##*/}"; fi; }; for d in "$base"/*; do [ -d "$d" ] || continue; [ "$d" = "$current" ] && continue; m=$(stat -c %Y "$d" 2>/dev/null) || continue; [ $((now-m)) -gt 7200 ] && remove_cache "$d"; done; if [ "$(free_gb)" -lt 15 ]; then for d in $(ls -tdr "$base"/*/ 2>/dev/null); do [ -d "$d" ] || continue; [ "$d" = "$current" ] && continue; [ "$(free_gb)" -ge 15 ] && break; remove_cache "${d%/}"; done; fi; [ -n "$deleted" ] && echo "[remote] cache-gc deleted:$deleted" || echo "[remote] cache-gc deleted:none"'
retry ssh $SSHO "$HOST" "$GC" || { echo "run.sh: cache cleanup failed" >&2; exit 69; }
# The cache is seeded once from the newest existing cache (hardlinks; rsync replaces changed files via rename, so no cross-talk).
# node_modules is never kept in the cache: each job gets it from /srv/mi/nm (see exec.sh).
retry ssh $SSHO "$HOST" "mkdir -p /srv/mi/queue /srv/mi/ws /srv/mi/jobs; find /srv/mi/jobs -mindepth 1 -maxdepth 1 -mmin +1440 -exec rm -rf {} + 2>/dev/null; if [ ! -d $CACHE ]; then src=\$(ls -td /srv/mi/ws/*/ 2>/dev/null | head -1); if [ -n \"\$src\" ]; then cp -al \"\$src\" $CACHE; else mkdir -p $CACHE; fi; fi; rm -rf $CACHE/node_modules $CACHE/.mi-nmhash" \
  || { echo "run.sh: cannot reach $HOST" >&2; exit 69; }
retry rsync -a --no-perms --chmod=ugo=rwX -z --from0 --files-from="$LIST" -e "ssh $SSHO" "$WT/" "$HOST:$CACHE/" \
  || { echo "run.sh: rsync failed" >&2; exit 70; }
# The cache is also a (commit-less) git repo whose index lists the synced files: some tests call `git ls-files`.
# Remove every file the cache holds that this sync did not send (files gone since the last run, and strays a
# seed copied from another lane's cache); keep the manifest for the next run.
retry scp -q $SSHO "$LIST" "$HOST:$CACHE/.mi-manifest.new" \
  && retry ssh $SSHO "$HOST" "cd $CACHE && find . -path ./.git -prune -o -path ./node_modules -prune -o \\( -type f -o -type l \\) -print | sed 's|^\\./||' | grep -v '^\\.mi-' | sort > .o; tr '\\0' '\\n' < .mi-manifest.new | sort > .n; comm -23 .o .n | while IFS= read -r f; do rm -f -- \"\$f\"; done; rm -f .o .n; mv .mi-manifest.new .mi-manifest; [ -d .git ] || git init -q; rm -f .git/index; git update-index --add --info-only -z --stdin < .mi-manifest" \
  || { echo "run.sh: manifest update failed" >&2; exit 70; }
# Private job dir: a full copy (about 270 MB of source), so parallel jobs never write into each other's files or into the cache.
JOB_STARTED=1
# Prune first: job dirs older than 3 h whose run is not alive (no process has its cwd inside) are left by interrupted runs.
PRUNE='for d in $(find /srv/mi/jobs -mindepth 1 -maxdepth 1 -mmin +180); do live=; for c in /proc/[0-9]*/cwd; do t=$(readlink "$c" 2>/dev/null) || continue; case $t in "$d"|"$d"/*) live=1; break;; esac; done; [ -n "$live" ] || rm -rf -- "$d"; done; avail=$(df -Pk /srv/mi | awk "NR==2{print int(\$4/1048576)}"); [ "$avail" -ge 8 ] || echo "[remote] WARNING: $(hostname) has ${avail} GB free after prune (under 8 GB)" >&2'
retry ssh $SSHO "$HOST" "$PRUNE; rm -rf -- $JOB && cp -a $CACHE $JOB" || { echo "run.sh: cannot create job dir" >&2; exit 70; }
rmdir "$LOCK" 2>/dev/null; LOCKED=""
# The caller owns the scheduler protocol even when the target is another lane.
retry scp -q $SSHO "$D/exec.sh" "$HOST:$JOB/tools/remote/exec.sh" || exit 70
T1=$(date +%s)

# Remote side: slot + node_modules cache + run (tools/remote/exec.sh travels with the worktree).
ARGS=""; for a in "$@"; do ARGS="$ARGS $(sq "$a")"; done
ENVARGS=""; OLDIFS=$IFS; IFS='
'; for e in $ENVS; do [ -n "$e" ] && ENVARGS="$ENVARGS $(sq "$e")"; done; IFS=$OLDIFS
echo "[remote] queue $((TQ - T0))s, sync $((T1 - TQ))s, $(tr -cd '\0' < "$LIST" | wc -c | tr -d ' ') files; job $JOB; queueing for a slot"
# The job is started detached (own session, output to $RUN/log, exit code to $RUN/exit), so a dropped ssh cannot kill it.
# Launch is idempotent (skipped when $RUN/pid exists), so ssh retries cannot start the job twice.
MI_QUEUE_ID="$SLUG-$$-$(date +%s)"
INNER="cd $JOB && MI_SLUG=$SLUG MI_QUEUE_ID=$MI_QUEUE_ID MI_SLOT_ACK=$RUN/slot RUNNER_SLOTS=${RUNNER_SLOTS:-2} MI_ENVS=$(sq "$ENVARGS") bash tools/remote/exec.sh --$ARGS; echo \$? > $RUN/exit.tmp && mv $RUN/exit.tmp $RUN/exit"
LAUNCH="mkdir -p $RUN && { [ -f $RUN/pid ] || { nohup setsid sh -c $(sq "$INNER") > $RUN/log 2>&1 < /dev/null & echo \$! > $RUN/pid.tmp && mv $RUN/pid.tmp $RUN/pid; }; } && echo started"
retry ssh $SSHO -T "$HOST" "$LAUNCH" >/dev/null || { echo "run.sh: could not start remote job" >&2; exit 70; }
LAUNCHED=1
# Once the detached job exists, the host owns admission order through exec.sh's
# per-host FIFO. Release the Mac ticket now so a busy host cannot block the pool.
python3 -I "$D/local-slot.py" record "$TICKET" remote
python3 -I "$D/local-slot.py" remove "$TICKET"
TICKET=""

# Follow the log with a reconnecting loop. Each poll reads the job state, then the log from the last byte offset,
# so a dropped connection resumes exactly where it stopped (no duplicated or missing output). Gives up after 10 failed polls.
off=0; fails=0; RC=""
while [ -z "$RC" ]; do
  ssh -o ServerAliveInterval=15 -o ServerAliveCountMax=4 -o ConnectTimeout=15 $SSHO "$HOST" "p=\$(cat $RUN/pid 2>/dev/null); if [ -n \"\$p\" ] && kill -0 \"\$p\" 2>/dev/null && [ \"\$(ps -o stat= -p \"\$p\" 2>/dev/null | cut -c1)\" != Z ]; then echo MI_STATE running; elif [ -f $RUN/exit ]; then echo MI_STATE \"\$(cat $RUN/exit)\"; else echo MI_STATE lost; fi; tail -c +$((off + 1)) $RUN/log 2>/dev/null" > "$CHUNK" 2>/dev/null
  st=$(head -n 1 "$CHUNK" 2>/dev/null)
  case "$st" in
    "MI_STATE "*)
      fails=0
      hl=$(head -n 1 "$CHUNK" | wc -c)
      total=$(wc -c < "$CHUNK")
      tail -c +$((hl + 1)) "$CHUNK"
      off=$((off + total - hl))
      state=${st#MI_STATE }
      case "$state" in
        running) sleep 3 ;;
        lost) echo "[remote] job process vanished without an exit code" >&2; RC=255 ;;
        *) RC=$state ;;
      esac ;;
    *)
      fails=$((fails + 1))
      if [ "$fails" -gt 10 ]; then
        echo "[remote] lost the connection to $HOST for too long; killing the remote job" >&2
        kill_remote; RC=255; break
      fi
      echo "[remote] connection lost, reconnect $fails/10 (log offset $off)" >&2
      d=$((fails * 5)); [ "$d" -gt 60 ] && d=60; sleep "$d" ;;
  esac
done
case "$RC" in ''|*[!0-9]*) RC=255 ;; esac
T2=$(date +%s)

# Results are pulled from the job dir before cleanup (the EXIT trap deletes the job dir).
OLDIFS=$IFS; IFS='
'
for p in $PULL; do
  [ -n "$p" ] || continue
  mkdir -p "$(dirname "$WT/$p")"
  rsync -a -z -e "ssh $SSHO" "$HOST:$JOB/$p" "$(dirname "$WT/$p")/" 2>/dev/null && echo "[remote] pulled $p" || echo "[remote] could not pull $p (missing?)" >&2
done
IFS=$OLDIFS
python3 -I "$D/pool.py" reap >/dev/null 2>&1 &
# exec.sh writes the epoch of its slot admission to $RUN/slot: split runner-side queueing from the command's run time.
SLOT_AT=$(ssh $SSHO "$HOST" "cat $RUN/slot 2>/dev/null" 2>/dev/null | tr -cd '0-9')
if [ -n "$SLOT_AT" ] && [ "$SLOT_AT" -ge "$T1" ] 2>/dev/null; then
  RUNNER_SPLIT="runner queue $((SLOT_AT - T1))s, run $((T2 - SLOT_AT))s"
else
  RUNNER_SPLIT="remote total $((T2 - T1))s"
fi
echo "[remote] done exit=$RC (runner $IP, queue $((TQ - T0))s, sync $((T1 - TQ))s, $RUNNER_SPLIT)"
exit $RC
