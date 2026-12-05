# R17 audio lane report

## Changes

- The shared panic and facility bell cues now register into the shared `street-panic` sprite directly from their cue manifest. `cue()` assigns offsets and duration from registration order; no fixed offsets, synthetic sprite duration, cursor skip, or `offsets.delete('l1arc')` remain.
- L1's `l1arc` bank contains its 11 L1 cues only. Its offsets and duration are derived from those cues. Cue-owned bitrate metadata replaces the builder's `l1arc` branch.
- Moved `src/levels/L10/audio/synthesis.ts` to `src/levels/L10/views/synthesis.ts`; removed its individual determinism exemption. L10 derives the source path from the module URL.
- Rebuilt `l1arc` and `street-panic` as 32-bit float WAV assets and refreshed both audio license manifests.

## Decoded PCM evidence

The ignored `crowd_shouting_0.ogg` master is absent from both this worktree and the main checkout at:

`/Users/wesner/Workspace/minorincident/tmp/minor-incident-audio-masters/crowd-shoutingspeaking-ambience/crowd_shouting_0.ogg`

Following the orchestrator's fallback, FFmpeg decoded the checked-in `l1arc.webm` (SHA-256 `d91d19d56ecc613648b363ee4efbd9b21345c2277d7c2d6428971cc88bd0e3e1`) to mono Float32 PCM at 48 kHz. Each cue's prior slice was copied sample-for-sample to the offset derived from the new manifests. Before and after relayout hashes match for every moved cue and every remaining L1 cue. The table gives the identical SHA-256 and sample count for both buffers.

| Cue | SHA-256 (before = after) | Samples |
| --- | --- | ---: |
| l1.calm.chatter | `56f8dc2de8572dedbc29bed331713ecebb64d0dc54e80328c44d2b32163ec171` | 384000 |
| l1.calm.talk | `2d5cffea2182dce97b418af97360fc2e45cf7b6bc7c9cbbe845c2953389389b6` | 43200 |
| l1.calm.traffic | `0d2a3e675f94e3ff13626a8dfdc7d9bd62b98933fbdfd43f0337f16f4a58c0a1` | 57600 |
| l1.calm.bike-tick | `0b4ade52c6b2136d176e71fd63c27b09f25802a07cf459836bb25bed740f7c9f` | 12000 |
| l1.calm.birds | `02c06565404d08408d0c396a5e395d10329380de5bdde672c6aac2965ee3394f` | 24000 |
| l1.flicker.buzz | `6b071c93acca407ec7a6177559e98813f30e08f09449589b0153aaaa83015984` | 72000 |
| l1.blast | `c30868f986b1fec50e23c2be856e62d968eeecd9a7aad41f15af8a3f2cd81ca8` | 43200 |
| l1.ringing | `93845c90752bfab33d20ee0e1fe22a80f9ff6c03d7c934667894e7a42ab161d5` | 57600 |
| l1.crash | `a15833977fa83e0fe5c9998466d50984781a206fd9984abdf21b92b22f2a98b5` | 24000 |
| l1.interior.hush | `d6ea323747fea09aba786c58263c9258af6c14d444404d0f6f8c0eb4dcebbfdf` | 96000 |
| l1.outro.sting | `c6a9241315d0d6d4c70b1f23d3eacbc99be742d63419b016f9cfb34b453323e2` | 120000 |
| street.panic.glass | `20fe7f9d57bdbacb90299b8a76f4da8a887586d511fb36704e45a7782108272a` | 48000 |
| street.panic.scream | `682326343234bb2b29e603cc04bc59f494b313c7593409a87112126722d7a8e7` | 52800 |
| street.panic.loop | `826e9997e76fbc3310f01f47655ae2278217c78825d009603cfc7a9e7bcb651b` | 96000 |
| street.panic.infected | `c3af6b33d06e162e2aa1544a192f1e58e56a3e1591916c6162b859659979e091` | 33600 |
| street.panic.run | `05577bd6eae97395dda38d1b4b7b937a171ca32969256e9467e58728c37b078e` | 14400 |
| street.panic.car-alarm | `b5ee1751fa7b0b9909ca817f9993a545789ef7921eef5ffdec752beef693c22a` | 38400 |
| street.panic.fall | `cc900a7de5bf257d34d9628e29e828af5245eda4e958fb28efe064971c4ba5c1` | 24000 |
| street.panic.distant | `fced962ed16bf2c01968e6a9c48822c33636433d2b0e70a6ffe3f000dabb78bd` | 48000 |
| facility.alarm-bell | `d55a543331a66016fc836b1a923b62602fb323a12dc37c435db23e31bce34d0f` | 72000 |

The Float32 relocation ledger is `/private/tmp/r17-audio-pcm/cue-pcm-sha256.tsv`. The delivered float WAV files decode with FFmpeg to the exact packed Float32 buffers: `l1arc.wav` SHA-256 `f4187358de19771ea28b6a94db646e6be4a19ea34fae03eba11726a9d9f0b2e5`; `street-panic.wav` SHA-256 `7f52585bc44ee7c86034f04ea679e8df13cbf3bad94c24fa817593ed28cb3478`. These whole-buffer matches prove the table’s per-cue hashes also match the delivered decoded files. Headless Chromium decoded both files at 48 kHz, mono, with the expected 975840 and 461760 frames; event playback still needs verification.

## Validation

- Focused audio tests: 2 files, 10 tests passed.
- `npx tsc --noEmit -p tsconfig.json` and `npx tsc --noEmit -p tsconfig.sim.json`: passed.
- `npm run -s lint` after WAV changes: 0 errors, 118 warnings.
- `node --import tsx/esm tools/qa/lint-ratchet.ts`: passed (1970 files, 0 errors; 1 max-lines and 117 max-lines-per-function ratchets).
- `npx vitest run tests/shared/architecture --maxWorkers=4`: 13 files, 46 tests passed.
- `npx vitest run tests/engine tests/shared --maxWorkers=2`: 86 files, 386 tests passed.
- Strict fingerprints against `tests/fixtures/sim-fingerprint/base.json`, sequentially: L1–L5 30/30 identical; L6–L10 30/30 identical.
- `git diff --check`: passed.
- Remote `sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared --maxWorkers=2`: passed, 86 files and 386 tests; L4 outside-wire completed in 259.2 s.

## Browser QA needed

Run the headless playtest with cue logging enabled. Check the output audio logs for L1's `facility.alarm-bell` at the smoke event and `street.panic.scream` / panic bed during the opening outbreak, and for L2's checkpoint `street.panic.*` cues and `facility.alarm-bell` at `l2.alarm`:

```sh
PLAYTEST_ACCEPTANCE_LEDGER=1 PLAYTEST_AUDIO_CUES=1 npm run playtest -- --levels L1-L2 --mode campaign --entry debug --quality high --no-skip --out artifacts/r17-audio-l1-l2
```

L5, L6 and L7 use the shared escort `follower.alarm` event, which maps to `civilian.hey`. Verify a scheduled cue for each level while the playtest reaches an escort alarm:

```sh
PLAYTEST_ACCEPTANCE_LEDGER=1 PLAYTEST_AUDIO_CUES=1 npm run playtest -- --levels L5-L7 --mode campaign --entry debug --quality high --no-skip --out artifacts/r17-audio-l5-l7
```

A bounded L1 probe used `PLAYTEST_AUDIO_CUES=1 E2E_PORT=4761 npm run playtest -- --levels L1 --mode campaign --entry debug --quality high --no-skip --session-seconds 120 --out test-results/r17-audio-l1`. Its first segment reached the escape and fire-station objectives (tick 7098), with zero render errors; L1 did not finish and its output did not record the requested cue IDs. The driver started a second segment automatically and was stopped. This was not proof of cue playback because snapshot output also requires `PLAYTEST_ACCEPTANCE_LEDGER=1`. A repeat with both environment variables produced `test-results/r17-audio-ledger/campaign-audio.json`: with output muted, the audio context was running and unlocked with no errors; `street.panic.glass` scheduled at tick 4668 (gain 0.4), `facility.alarm-bell` at 4744 (gain 0.3), and `street.panic.scream` at 4780 (gain 0.5). Infected, distant, run, fall and car-alarm cues also scheduled. This proves browser graph scheduling, not audible listening. Chromium separately decoded both WAV files in a headless check. A separate L2 opening probe, `PLAYTEST_ACCEPTANCE_LEDGER=1 PLAYTEST_AUDIO_CUES=1 E2E_PORT=4761 npm run playtest -- --levels L2 --mode campaign --entry debug --quality high --zoom 1 --no-skip --session-seconds 120 --out test-results/r17-audio-l2-opening`, captured a running, unlocked audio context with no audio errors. Its snapshot scheduled `facility.alarm-bell` at tick 1390 (gain 0.3), `street.panic.distant` at 3120 (gain 0.1375), glass at 3131 (gain 0.22), scream at 3255 (gain 0.2), car alarm at 3733 (gain 0.27), and infected at 3847 (gain 0.245). Output was muted: this proves graph scheduling, not listening. The segment did not finish and reported one P2 navigation stall at the axe objective. A separate `doors` checkpoint run at zoom 1 produced no target cue; the default zoom 1.5 attempt failed the driver's zoom assertion. An L5 checkpoint probe used `PLAYTEST_ACCEPTANCE_LEDGER=1 PLAYTEST_AUDIO_CUES=1 E2E_PORT=4761 npm run playtest -- --levels L5 --mode campaign --entry debug --quality high --zoom 1 --no-skip --checkpoint survivor-3 --session-seconds 120 --out test-results/r17-audio-l5`. The acceptance ledger recorded `follower.alarm` attack at tick 5349 and lost at 5409; the muted audio snapshot recorded `civilian.hey` at those same ticks with gains 0.508 and 0.532, respectively, and no audio errors. The segment did not finish L5 and reported zero playtest issues. An L6 probe used `PLAYTEST_ACCEPTANCE_LEDGER=1 PLAYTEST_AUDIO_CUES=1 E2E_PORT=4761 npm run playtest -- --levels L6 --mode campaign --entry debug --quality high --zoom 1 --no-skip --checkpoint mid-tunnel --session-seconds 120 --out test-results/r17-audio-l6`. It finished L6 in 92 seconds with zero issues. The acceptance ledger recorded 11 `follower.alarm` events and 11 same-tick `civilian.hey` cues, including attack at 9407 (gain 0.462) and lost at 9467 (gain 0.552); audio output was muted. The final snapshot was taken after the handover and therefore contained the next level's cues; the acceptance ledger retains L6's event and audio records. Two L7 probes used `PLAYTEST_ACCEPTANCE_LEDGER=1 PLAYTEST_AUDIO_CUES=1 E2E_PORT=4761 npm run playtest -- --levels L7 --mode campaign --entry debug --quality high --zoom 1 --no-skip --checkpoint corridor --session-seconds 120 --out test-results/r17-audio-l7` and the same command with `--checkpoint rocket --out test-results/r17-audio-l7-rocket`. Neither finished L7 or emitted a `follower.alarm` during its 120-second sample; both reported zero playtest issues and a running, unlocked audio context with no audio errors. These runs did not establish L7 alarm playback. A controlled headless WebGL2/Metal probe then loaded L7, began the mission, marked roster actor 33 as following, moved the actor 100 m away and off-screen, and emitted `infected.attack` at tick 1. The controller emitted `follower.alarm` for actor 33 and the audio graph scheduled `civilian.hey` for that actor at tick 1, gain 0.557; browser output was muted. This proves controlled graph scheduling, not natural route coverage or audible listening. The probe was `/private/tmp/r17-l7-browser.mjs`, adapted from the R16 probe at `/private/tmp/r16-browser.mjs` to this worktree and L7 only.

## Integration and remaining work

- Merged `origin/main` at `89f70815`.
- Recording recipe keys now match the shared cue IDs; both license manifests were regenerated by the builder.
- `npm run build:qa` passed. Browser event playback and QA remain outstanding. The normal builder reconstructs from recording masters; the exact delivered WAVs were produced from decoded shipped audio. Rebuilding from masters has not been shown to reproduce their PCM hashes.
- After the WAV changes, the lint ratchet and architecture suite passed again (46 tests); the remote engine/shared suite passed 86 files / 386 tests, and the sequential strict fingerprint halves passed 30/30 each.
