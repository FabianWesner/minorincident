# Weapon shot rebuild

The first take for each class is compared below; LUFS and dBTP are measured from the decoded Opus sprite by `tools/audio/weapon-loudness.ts`, without runtime cue gain. Four takes use the selected source.

| Weapon | Before source and filter | After source and filter | Before LUFS / dBTP | After LUFS / dBTP |
| --- | --- | --- | --- | --- |
| handgun | `fw-Walther_PPQ-X_39P` @ 1.38 s; `highpass=f=35,bass=g=3:f=100,acompressor=threshold=-20dB:ratio=3:attack=1:release=80`; level -8 | `fw-Smith_&_Wesson_642-V_27P` @ 0.8014 s; `highpass=f=40,acompressor=threshold=-30dB:ratio=6:attack=0.3:release=90:makeup=12,bass=g=6:f=85:w=0.7,asoftclip=type=tanh,alimiter=limit=0.95`; level -8 | -38.3 / -5.8 | -34.3 / -5.3 |
| pistol | `fw-1911-A_42P` @ 0.92 s; `highpass=f=35,bass=g=3:f=100,acompressor=threshold=-20dB:ratio=3:attack=1:release=80`; level -8 | `fw-Smith_&_Wesson_642-V_27P` @ 0.8014 s; `highpass=f=40,acompressor=threshold=-30dB:ratio=6:attack=0.3:release=90:makeup=12,bass=g=6:f=85:w=0.7,asoftclip=type=tanh,alimiter=limit=0.95`; level -8 | -37.3 / -6.2 | -34.3 / -5.3 |
| shotgun | `fw-Model_12-K_22P` @ 0.82 s; `highpass=f=35,bass=g=4:f=90,acompressor=threshold=-18dB:ratio=3:attack=2:release=60`; level -8 | `fw-Model_12-K_22P` @ 0.82 s; `bass=g=7:f=110:w=0.8,asetrate=43200,aresample=48000,volume=30dB,asoftclip=type=tanh`; level -8 | -37.7 / -5.2 | -22.2 / -4.4 |
| army-mg | `fw-AK-47-C_28P` @ 0.58 s; `highpass=f=35,bass=g=4:f=90,acompressor=threshold=-18dB:ratio=3:attack=2:release=60`; level -8 | `fw-AK-47-C_28P` @ 0.58 s; `bass=g=5:f=110,asetrate=43200,aresample=48000,volume=28dB,asoftclip=type=tanh`; level -8 | -36.6 / -5.2 | -24.3 / -3.8 |
| machine-gun | `fw-AK-47-C_28P` @ 0.59 s; `highpass=f=35,bass=g=4:f=90,acompressor=threshold=-18dB:ratio=3:attack=2:release=60`; level -8 | `fw-AK-47-C_28P` @ 0.59 s; `bass=g=5:f=120,asetrate=42240,aresample=48000,volume=28dB,asoftclip=type=tanh`; level -8 | -36.6 / -5.2 | -25.1 / -4.4 |
| smg | `fw-PPSh-P_30P` @ 0.94 s; `highpass=f=35,bass=g=3:f=100,acompressor=threshold=-20dB:ratio=3:attack=1:release=80`; level -8 | `fw-Carl_Gustav_M45-G_31P` @ 0.3063 s; `highpass=f=40,acompressor=threshold=-30dB:ratio=6:attack=0.3:release=90:makeup=12,bass=g=6:f=85:w=0.7,asoftclip=type=tanh,alimiter=limit=0.95`; level -8 | -36.6 / -4.9 | -31.4 / -6.1 |
| assault-rifle | `fw-AR-15-D_32P` @ 0.68 s; `highpass=f=35,bass=g=3:f=100,acompressor=threshold=-20dB:ratio=3:attack=1:release=80`; level -26 | `fw-AK-47-C_28P` @ 0.6072 s; `highpass=f=40,acompressor=threshold=-30dB:ratio=6:attack=0.3:release=90:makeup=12,bass=g=6:f=85:w=0.7,asoftclip=type=tanh,alimiter=limit=0.95`; level -8 | -36.7 / -4.9 | -30.2 / -6.1 |
| hunting-rifle | `fw-Tikka-W_29P` @ 0.55 s; `highpass=f=35,bass=g=4:f=90,acompressor=threshold=-18dB:ratio=3:attack=2:release=60,aecho=0.7:0.5:90|220:0.3|0.18`; level -8 | `fw-Marlin_336-I_22P` @ 0.736 s; `highpass=f=40,acompressor=threshold=-30dB:ratio=6:attack=0.3:release=90:makeup=12,bass=g=6:f=85:w=0.7,asoftclip=type=tanh,alimiter=limit=0.95`; level -8 | -33.3 / -5.4 | -33.8 / -5.4 |
| rotary-minigun | `fw-AK-47-C_28P` @ 0.59 s; `highpass=f=35,bass=g=4:f=90,acompressor=threshold=-18dB:ratio=3:attack=2:release=60`; level -8 | `fw-PPSh-P_30P` @ 0.9649 s; `highpass=f=40,acompressor=threshold=-30dB:ratio=6:attack=0.3:release=90:makeup=12,bass=g=6:f=85:w=0.7,asoftclip=type=tanh,alimiter=limit=0.95`; level -8 | -36.7 / -5.1 | -30.6 / -5.3 |

A/B MP3s are in `ab/`: `*-picked.mp3` is rendered using the picker's processing, start and 1.7 audition gain; `*-game*.mp3` extracts each of the four takes from the shipped AAC sprite with the same audition gain. These isolate the sprite from runtime cue gain, distance, spatialization, pitch and bus processing. First-take waveform correlations and RMS differences after MP3 encoding are below. The roughly 1.3 dB reduction comes from the existing shared sprite peak cap.

| Weapon | Correlation | Game minus picker RMS (dB) |
| --- | ---: | ---: |
| handgun | 0.9726 | -1.15 |
| pistol | 0.9755 | -1.23 |
| shotgun | 0.9964 | -1.38 |
| smg | 0.9669 | -1.43 |
| assault-rifle | 0.9791 | -1.42 |
| machine-gun | 0.9865 | -1.37 |
| army-mg | 0.9885 | -1.28 |
| hunting-rifle | 0.9765 | -1.25 |
| rotary-minigun | 0.9654 | -1.4 |

The weapons bank prefers AAC, which preserves these transients; Opus remains the fallback when AAC cannot be decoded. Opus adds a measured 2.35 dB RMS loss to an isolated shotgun and 1.3 dB to machine-gun, with correlations 0.764 and 0.928 respectively. The decoded Opus army MG reaches -3.8 dBTP because of codec overshoot; the builder caps the unencoded sprite to 0.6 (-4.44 dBFS).

Typecheck, lint, `tests/engine/core.test.ts`, and production build passed. The baseline loudest class is rocket at -20.8 played LUFS; no class in the rebuilt sprite exceeds it. The Marlin source SHA-256 is pinned in the manifest; credits and license ledgers are regenerated.

## Production graph comparison

Chromium headless rendered each first take through `AudioGraph` and `AudioRegistry` at 48 kHz, with the chosen AAC bank, default cue gain, rate 1, no position and dry playback. The picker PCM was passed through an identical graph with the same cue gain. Correlation and RMS below compare the stereo graph output’s left channel. Spatial position, random playback-rate variation, and mix-dependent compression can change what a player hears in a scene.

| Weapon | Correlation | Game minus picker RMS (dB) |
| --- | ---: | ---: |
| handgun | 0.989 | -1.43 |
| pistol | 0.989 | -1.46 |
| shotgun | 0.997 | -1.30 |
| smg | 0.982 | -1.29 |
| assault-rifle | 0.981 | -1.40 |
| machine-gun | 0.987 | -0.95 |
| army-mg | 0.989 | -0.95 |
| hunting-rifle | 0.981 | -1.30 |
| rotary-minigun | 0.986 | -1.47 |

## Opus fallback comparison

The large unfiltered shotgun and MG differences are concentrated below 20 Hz. Applying the same fourth-order 20 Hz high-pass filter to both the picker PCM and decoded Opus sprite yields the following correlations and RMS differences; this retains the existing sprite peak normalization.

| Weapon | Correlation above 20 Hz | Game minus picker RMS (dB) |
| --- | ---: | ---: |
| handgun | 0.9952 | -1.34 |
| pistol | 0.9951 | -1.33 |
| shotgun | 0.9955 | -1.37 |
| smg | 0.9902 | -1.36 |
| assault-rifle | 0.9905 | -1.34 |
| machine-gun | 0.9866 | -1.29 |
| army-mg | 0.9879 | -1.34 |
| hunting-rifle | 0.9914 | -1.39 |
| rotary-minigun | 0.9908 | -1.33 |

The recipe generator was run against a copy of the manifest; all 36 selected cue recipes matched the shipped manifest exactly.
