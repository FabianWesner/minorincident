# Cleanup lane rules (every cleanup lane reads this first)

1. Read docs/process/cleanup-program.md (target layout, waves) and the audit file(s) for your area in
   docs/process/audit-2026-11-30/. Your scope is exactly the items named in your brief; touch nothing outside your
   owned paths except call-site updates that your change forces (list them in the report).
2. No gameplay, tuning, content or visual changes. A neutral lane must keep the simulation byte-identical:
   `sh tools/remote/run.sh $PWD -- npx tsx tools/sim-runner/fingerprint.ts --compare tests/fixtures/sim-fingerprint/base.json`
   must print "N/N cases identical" (committed baseline).
   It takes ~20 min for all levels. Locally run `npm run sim:fingerprint` to compare both strict halves in parallel.
   Each invocation prints a unique evidence directory with a `summary.json` that starts as `running`/`ok: false`
   and becomes `complete` only after both children exit. Inspect that invocation's final summary and both exit codes;
   never read a previous run's shared log paths as the current result. The command fails when either half fails and never retries.
   The baseline was recorded on the Linux runners; since wave 3 K0 (src/core/deterministicMath.ts, lint rule
   `determinism/no-host-math`) the Mac gives the same hashes, so the compare may also run locally. The runner queue is
   shared: never kill other jobs.
   Run it before you commit (not after every edit: use the quick local check `--levels L1,L4,L8 --inputs empty` while iterating). If you find a bug, report it; do not fix it inside a neutral commit.
3. Prettier formatting (.prettierrc.json) applies to every file you touch: `npx prettier --write <files>`.
4. Prefer deleting over keeping, one implementation over two, and the most obvious location for code over clever
   structure. A new module gets a one-paragraph header comment saying what it owns. Incident history does not belong
   in code comments (move it to docs/process/lessons-learned.md if it still matters, else drop it).
5. Checks before every commit: `npx tsc --noEmit -p .`, `npm run lint`, focused tests remotely
   (`sh tools/remote/run.sh $PWD -- npx vitest run <files>`), and the fingerprint compare. The orchestrator runs the
   full gate after merging.
6. Commit in small, named steps (one logical move per commit), explicit `git add <paths>`, never `-a`, never
   `git stash pop`. Trailer:
   Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
7. RUN EVERYTHING IN THE FOREGROUND and wait for it; never end your turn while a check runs. Headless only, no GPU
   browser unless your brief says so. Time box ~3 h; at the end commit, write what is open, and stop.
8. Report: what moved where (old → new paths), what was deleted (files/lines), fingerprint result, tests, open items,
   final commit hash.
