# Held weapon look (PO 12-19)
Sheet: before | after per weapon, HIGH, game camera zoom 0.5 (closest), idle/aim. LOW looks the same (checked separately).
Cause of the smaller guns: long-gun holds drew the courier's guns at scale 0.65 (rifle, hunting rifle, shotgun, SMG, flamethrower) while the motion workbench draws the same GLBs at scale 1. Same assets/LODs and colours were in use.
Change: `courierScale`/`courierLateral` on the long-gun hold, courier only (crowd, first person eyeHold unchanged): shotgun 1.0 (lateral 0.12 for torso clearance), assault rifle 1.0, hunting rifle 0.85, SMG 0.7; support hand keeps its world position. Flamethrower, MG, rocket, nail gun, melee and pistol unchanged (pistol/melee were already 1.0).
Not changed: the courier-fill swatch materials (they give the gun the heroine's lighting; the workbench uses plain PBR metal/roughness).
First-person L6 not captured: the path is untouched by construction (`courierGunHold(asset, firstPerson)` returns the old hold).
Browser QA needed: L6 first-person shotgun/rifle at tick of first weapon.

## Materials (follow-up)
`heldMaterials` is live: held weapons need the courier's foreground depth slice, x-ray/eye-view uniforms, hero fill and blood graph, none of which a plain glTF MeshStandardMaterial has, so the original materials cannot be used as is (no history: the commit is squashed). The real loss was metalness/roughness. Now `Materials.fromColor(..., surfaceClass)` feeds the existing environment-reflection + specular highlight path (PaletteMaterial `nodes.surface`) from the GLB's own values (metalness >= 0.5 metal, roughness < 0.5 gloss) on the held copy, both tiers (same cost class; LOW looks the same). The GLBs have no textures (vertex/palette colours only), so there is no wood grain to restore. Sheet: materials-sheet.jpg, per weapon z0.5 and z1: before | high | low. Effect is a modest darker metal receiver/barrel and highlights, dusk lighting hides some of it.
