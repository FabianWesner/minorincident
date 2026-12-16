# Courier, companion and crowd motion

Branch `lane/astra-bike` based on `6cfd8e02`. Render and asset tooling only.

## Findings and changes

- L3 transit bench speakers could turn backwards. A repeated mixer sample could leave the last head turn in place and the next draw rotated it again. The seated pose now reconstructs the local orientation from the seat, a small speech nod and a bounded glance. Targets behind the listener fade to neutral.
- The fitted face was raised in the mesh by 0.40–0.55 radians on residents and 0.29 on the couriers. The bind joint alone did not reveal the tilt. The resident atlas, escorts and seated models now account for the fitted angle. The crowd has a single skull pivot. Its authored turn has 40 degrees of travel either side and reserves 30 degrees for conversation. The courier uses its existing distributed look. A guard visible outside the departure bus exposed a second absolute head orientation in the aiming layer.
- Fleeing applied a large sideways look on each step. Removed the repeated shoulder check, opposed torso motion at the head, reduced the arm sweep and shortened leg reach. Reduced walking, fleeing and shamble stride distances and shortened the support phase of running. Existing distance accumulation, rig scaling and stance contacts still drive foot placement.
- [Pedestrian comparison](gait.jpg) and external escort.jpg use three seconds at 30 samples per second on HIGH at follow zoom 1 and 1.5. The escort sequence uses two survivor slots behind the courier, walking then running. The before rows restore the previous motion in the capture harness. The floral dress still hides part of the rear leg. No quantitative all-rig slip bound was measured.
- Face coordinates come from the surface fit and head inverse bind. Regenerate the landmark table with the resident panel tool's `--bands` option. Near residents use their existing instance tint to carry a blink, glance and mouth shape. The overlay crosses UV islands without displacing atlas samples. Followers and escorts retain the animation at distance. Turned residents get a pulsing snarl and eye glow. Other textured human infected use the lower face window and dark albedo to restrict the snarl to the painted mouth. No added vertex attribute or texture. The close crop of the bearded man shows a readable blink. It did not reproduce a persistent smeared eye.
- Both live courier variants and the corgi load the fitted skins by default. Keep the existing fallback paths for registries without them. The seated courier now samples its albedo. The delivery and campaign variants use the same body. The authored fourth protection tier is a face mask.

## Evidence

Local archive `minorincident-evidence/astra-motion/` beside the repository.

- lady.jpg, man.jpg and dog.jpg cover the game camera at both zooms. The courier rows include turns, locomotion, gear tiers 0–4, carry, hit reactions, melee and ranged actions. The companion rows cover locomotion, following and sitting.
- courier-rig.jpg, courier-male-rig.jpg and corgi-rig.jpg sample the underlying clips separately. These are isolated rig renders. They do not prove contacts with vehicles, props or terrain.
- seated.jpg covers L3, L2 and L6. face.jpg shows calm, running, fleeing, grabbed and infected states at follow zoom 1.5. detail.jpg adds front and side views. The attacker partly obscures the grabbed face.
- metal.jpg, gpulow-sheet.jpg and highlow-sheet.jpg sample HIGH WebGPU, LOW WebGPU and LOW WebGL2 respectively. The L6 first-person crop shows the platform and reticle. It cannot verify the hands.
