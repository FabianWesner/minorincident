# Courier expressions and gaze

[Expression sheet and tracking strip](expressions.jpg)

Both courier skins had fixed eyes and smiles painted into their colour maps. The material now draws the lids, pupils, brows and mouth in bind space. On foot and seated, the courier shares a set of facial controls. Gear keeps its original surface. The corgi uses the same coat draw for relaxed, alert and frightened reactions.

The courier reacts to combat, health, nearby infected, riding, speech bubbles, handovers, increases in completed objectives and rescues. Most changes settle to 95% in 0.20 seconds. Death overrides the smile and closes both lids immediately, including when time stops. The pupils lead the head toward an aim target, a threat, a speaker, the objective or the companion. The rig limits combined tracking yaw to 70 degrees on either side and caps upward tracking at level.

## Review

- Headless WebGL2 on Metal, HIGH and LOW. The L1 portraits use the live meshes with each expression held for inspection. The seven-frame strip follows a controlled target over 46 ticks with the rig and eye tracking running together. The corgi rows use the three warning and courage states.
- The bottom rows show zoom 0.5 gameplay crops and a separate inspection camera on the actual fallen L6 courier, 48 ticks after lethal damage. The first-person view draws sleeves and hands. The subway uses baked reflections, so there is no reflected player face to inspect. The full model returns when the camera releases on death.
- No changes to simulation, assets, production cameras or inputs. WebGPU remains a manual check.
- Typecheck and changed-file ESLint passed. The six targeted render suites passed 51 tests, and the serial architecture suites passed 109 tests.

## Lying shelter survivor

The crowd converter had replaced the authored head cushion with an empty pivot. The source skin and all six delivery files now carry the 12-triangle cushion in head-local space. It stays a rest-only attachment and comes off before the standing rig is sampled. Combining the seven dormant wound caps into a single skinned draw preserves their per-limb mask and brings the total to four draws. LOD0 has 5,445 triangles and the two distance tiers have 2,296 each.

The nightly asset inventory and LOD fidelity tests passed without changing the validator or budgets. Comparing original and repacked triangles including attributes and cap ownership found no differences outside the new cushion. Running the current civilian and infected baker on the original and updated inputs produced byte-identical results at all three LODs. Those fresh bakes differ from the previously shipped caches on both inputs, so I left the caches unchanged.

## Market door crew

[Door poses and follow-camera comparison](doors.jpg)

The approach turn could lift one boot by 10.5 cm while prying or 11.3 cm while directing. The other boot stayed down. Both contact shadows were below the tiles because the ground sampler saw the old surface at −5.5 mm and the plaza and loading pavement sit at +9 mm.

The renderer now samples those two paving meshes. The crew faces the chains at the simulation positions. The fitted stance keeps both boots planted while the upper body blends into the heave or directing gesture. A tighter shadow shares the existing contact draw.

Seed 1 reached the doors earlier than the reported tick. I checked six crew members in both roles at both entrances on HIGH and LOW WebGL2. I held zoom 1 for inspection because the door reveal normally widens to 1.5. Sampled every five ticks from 3756–3922, the rendered soles stayed within 9.5 mm of the paving in the held poses. On release the largest gap was 16.8 mm. The new regression test checks both boots on every atlas frame of both poses.

Typecheck passed. The 33 targeted render tests, 109 architecture tests and both nightly asset checks passed. ESLint reported no errors and one existing file-length warning in the crowd converter. No simulation, layout or camera changes.
