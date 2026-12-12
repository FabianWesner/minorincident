# L8 evacuation investigation

Baseline checkout: main `a4fe5318637c318df0c587033b0f0290fa14ca93`.

The requested `tools/qa/diag/l8board.ts` is absent from this checkout. A remote attempt was stopped during checkout synchronization; it produced no diagnostic results. The native acceptance attempt was also stopped during synchronization, before the simulation started. Consequently the three reported defects remain unmeasured for seeds 1–3; no conclusion about their current presence or positions is justified. No simulation code or fingerprints were changed.

## Open items

Restore or recreate the diagnostic, run it and the L8 native acceptance for seeds 1–3 on an eligible Hetzner runner, then investigate and fix any remaining defects and run the prescribed validation.

## Browser QA needed

L8: after measurements identify the affected ticks and positions, inspect the post-elephant evacuation and zebra paddock at normal gameplay quality and zoom. Confirm that the group resumes promptly, followers keep pace, and attracted runners move on. No browser check was performed in this coding lane.
