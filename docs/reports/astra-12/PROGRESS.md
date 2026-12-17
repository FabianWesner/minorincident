# Courier expressions and gaze

[Expression sheet and tracking strip](expressions.jpg)

Both courier skins had fixed eyes and smiles painted into their colour maps. The material now draws the lids, pupils, brows and mouth in bind space. On foot and seated, the courier shares a set of facial controls. Gear keeps its original surface. The corgi uses the same coat draw for relaxed, alert and frightened reactions.

The courier reacts to combat, health, nearby infected, riding, speech bubbles, handovers, increases in completed objectives and rescues. Most changes settle to 95% in 0.20 seconds. Death overrides the smile and closes both lids immediately, including when time stops. The pupils lead the head toward an aim target, a threat, a speaker, the objective or the companion. The rig limits combined tracking yaw to 70 degrees on either side and caps upward tracking at level.

## Review

- Headless WebGL2 on Metal, HIGH and LOW. The L1 portraits use the live meshes with each expression held for inspection. The seven-frame strip follows a controlled target over 46 ticks with the rig and eye tracking running together. The corgi rows use the three warning and courage states.
- The bottom rows show zoom 0.5 gameplay crops and a separate inspection camera on the actual fallen L6 courier, 48 ticks after lethal damage. The first-person view draws sleeves and hands. The subway uses baked reflections, so there is no reflected player face to inspect. The full model returns when the camera releases on death.
- No changes to simulation, assets, production cameras or inputs. WebGPU remains a manual check.
- Typecheck and changed-file ESLint passed. The six targeted render suites passed 51 tests, and the serial architecture suites passed 109 tests.
