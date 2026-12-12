# g-qa-stale visual QA

Revision: `a4fe5318`. This is an incomplete investigation, not a clearance of the old findings.

`npm run build` passed, including the public-build check. A headless pooled Scene Lab inspection of L8 at HIGH/WebGL2 (`SCENE_PORT=4321`, `--inspect-level L8 --bot complete`) passed its console-error check. The three default objective captures showed the zoo arrival, not the historical combat states; inspecting them did not answer the questions below. No LOW or zoom 1.5 coverage was completed. No new defect was established from the arrival captures.

| Finding | Verdict | Evidence / remaining work |
|---|---|---|
| L8 dead zebras, t23640/t26687 | CANNOT REPRODUCE | Target state not reached; replay the matching checkpoint and inspect corpses. |
| L8 monkey arena crowns | CANNOT REPRODUCE | Arena state not reached; inspect group visibility in combat. |
| L9 APC hull under smoke | CANNOT REPRODUCE | Damage-smoke state not reached; distinguish cutaway from missing hull. |
| L10 farmhouse, t24981 | CANNOT REPRODUCE | Target state not reached; inspect roof and window frames. |
| L7 boarding HUD waiting for Marcus | CANNOT REPRODUCE | Boarding state not reached; observe duration and group location. |
| L9 APC hedge at (-325,-338) | CANNOT REPRODUCE | Vehicle route not exercised. |
| L8 boss hit feedback outside exposure | CANNOT REPRODUCE | Boss combat not exercised; inspect visible hit response. |
| “They're inside!” overlaps objective | CANNOT REPRODUCE | Dialogue and objective state not reached. |

CANNOT REPRODUCE here means **not verified**, not that the finding is gone. No contact sheets are supplied because none of the target states was observed. Raw arrival captures remain untracked under `test-results/g-qa-stale/`.

## Browser QA needed

Recreate each target state above with campaign checkpoints, then inspect HIGH followed by LOW at zoom 1 and 1.5, and retain a small contact sheet for each confirmed finding. In particular, the default L8 inspection objective jumps are not a substitute for the timed campaign states.
