# Pedestrian reuse experiment — 2026-12-23

Branch: `lane/fig-u`, based on `lane/figure-quality`. No production asset,
hosted artifact, progress.json or reference image was changed. No TRELLIS
geometry was consumed. No test suites, lint or project typecheck were run.

## Result

Mesh reuse works mechanically and costs very little figure-specific code.
The elderly configuration reuses its already authored body, outfit, face,
beret, glasses and shoes: the indexed rendered geometry and attributes match
the individual build exactly. This retains the art that previously scored 84;
it is not a new independent score or evidence that rebuilding the elderly from
the young man's body would reach 84.

Woman-b combines the young man's body/clothes/legs/shoes with the authored
adult-f head, face and hair, a narrower torso and a warmer shirt palette.
It is an exploratory assembled pedestrian, **not an approved match to the
woman-b target**. The target's gathered bun, glasses, rolled shirt cuffs,
neck pouch and leather shoes remain missing or different. The baseline image
is the pre-existing legacy woman-b, not a separately refined scratch build.
No new quality score is claimed.

This is a reusable prototype at the baked-mesh boundary, not the complete
production authoring kit requested in the brief. Shared sheet construction,
weights and target-camera projection have been extracted from adult-m and
elderly; a config backend can reuse complete bodies and one semantic mesh slot.
It does not yet expose independent sewing-panel, hat, shoe and accessory slots
for arbitrary merged donors, nor install woman-b into production GLBs/bakes.
Keeping that limitation explicit is preferable to treating a preserved rig as
proof that the target art has been achieved.

## Comparison sheets

![Elderly: target, individual, kit](npc.civilian-elderly.comparison.jpg)

![Woman-b: target, legacy individual, kit](npc.civilian-woman-b.comparison.jpg)

Full sheets include face, hands, feet and six frames of every exposed clip:
`*.kit.jpg` for LOD0, `*.lod1.kit.jpg` and `*.lod2.kit.jpg` for distance tiers.
The `turned.*` sheets include combat, reactions, death, crawl where exposed,
every cut including head, burning and charred states. Their adjacent JSON files
list every sampled clip and floor bounds. These discrete samples demonstrate
renderability, not exhaustive continuous animation quality or independent judging.

## Effort

Observed session began about 09:11 local. Effort allocation below is an estimate
from the session, not a timer from a controlled artist trial. Build times are
seconds on this Mac; original individual authoring times were unavailable.

| Figure | Figure-specific Python/TS | Config lines | Estimated config/iteration effort | Reused geometry |
|---|---:|---:|---:|---|
| elderly | 0 | 6 | about 1 minute | Complete existing authored elderly mesh and all semantic data |
| woman-b | 0 | 36 | about 7 minutes | Adult-m body and adult-f head, with budgeted hair reduction |

Shared kit, camera/sheet extraction, atlas handling, evidence and reporting took
the rest of the session. These costs must be amortized across later figures;
this two-figure experiment cannot establish a dependable production speedup.
The config count includes braces and formatting; unique sculpted parts: zero.

## Budgets and retained contracts

| Figure | LOD0/LOD1/LOD2 triangles | Mid maps, bytes | Joints including sockets | Draw calls |
|---|---|---|---:|---:|
| elderly | 6490 / 579 / 283 | 138362 / 20310 / 7870 | 19 | 1 |
| woman-b | 6499 / 599 / 300 | 148278 / 26892 / 9666 | 19 | 1 |

Caps remain 6500/600/300 and 150 KiB per mid map. No material is added.
The source rig, bind matrices, 1248-frame palette and clip timing metadata are
byte-equivalent to the base at all tiers. Skinning weights/secondary streams,
semantic roles, alternate grip positions, stump tags and texture alpha labels
travel with geometry. Donor slots are fitted through named bind frames. Face
shader metadata follows the head donor through an optional workbench-only
property; existing packs retain their original behavior.

Calm/panic and turned panels remain in their shader-defined halves. Two donors
share each panel, costing horizontal texture detail. Palette operations preserve
alpha region IDs. Mid compression drops quality as needed instead of raising
the map budget. Head hair reduction preserves the face topology but may lose
strand UV detail; the final woman-b close-up shows conspicuous patching across hair strips. This is a visible quality regression, not acceptable final art. It must be inspected for small feature/stump classification.

## Validation and limits

- Workbench build completed. Headless Metal browser used the shared pool; no
  dev server on port 3300. The explicit `npm run browser:pool` start found the
  already-running pool, so captures connected through its existing endpoint.
- Both healthy figures expose 54 clips; their turned forms expose 52. Every clip
  was rendered at six times with finite bounds. LOD1/LOD2 receive the same pass.
- Structural checks confirm identical base poses/binds/rig and finite arrays.
  Elderly indexed positions, normals, UVs and semantic streams match exactly.
- Analytic normal-vs-face diagnostics are recorded in structural-checks.json.
  Authored donors already contain deliberately smoothed/overlapping sheets with
  opposed normals; this diagnostic is not a watertightness certificate. Reduced
  hair normals are recomputed. Positive proportion scales preserve winding.
- Blinks and talking use the existing face system; gesture/plead and death frames
  are present in the sheets. This is not a measured eyelid/mouth regression test.
- Production meshes and animations are unchanged. Only the workbench accepts the
  optional donor face profile. These experimental packs need production-pipeline
  integration, independent visual review and missing unique details before use.

## Reuse plan for every reference

All 100 keys from refs/index.json are included below and in classification.json.
This is a shape-sharing plan, not an audit of whether every proposed donor's
current geometry satisfies the no-TRELLIS rule. Author/reuse code-built versions
of a base where necessary. Turned and aftermath identities normally share the
healthy mesh; outfit, wounds and palette do not justify another body.

| Figure | Reuse base | Decision and differences |
|---|---|---|
| `inf.common-worker` | `npc.civilian-adult-m` | reuse: Reuse adult body/rig and hands; change proportions, face, hair, clothes, shoes and palette. Crawling/lying/sitting/bandages change pose or damage, not the base anatomy. |
| `inf.construction-worker` | `npc.civilian-adult-m` | reuse: Reuse adult body/rig and hands; change proportions, face, hair, clothes, shoes and palette. Crawling/lying/sitting/bandages change pose or damage, not the base anatomy. |
| `inf.cashier` | `npc.civilian-adult-m` | reuse: Reuse adult body/rig and hands; change proportions, face, hair, clothes, shoes and palette. Crawling/lying/sitting/bandages change pose or damage, not the base anatomy. |
| `inf.delivery-driver` | `inf.delivery-driver` | reuse: Reuse authored uniformed adult body; change uniform, hat/helmet, armor and palette. Bulky gear is an attached clothing slot. |
| `inf.jogger` | `npc.civilian-adult-m` | reuse: Reuse adult body/rig and hands; change proportions, face, hair, clothes, shoes and palette. Crawling/lying/sitting/bandages change pose or damage, not the base anatomy. |
| `inf.skater` | `npc.civilian-adult-m` | reuse: Reuse adult body/rig and hands; change proportions, face, hair, clothes, shoes and palette. Crawling/lying/sitting/bandages change pose or damage, not the base anatomy. |
| `inf.baseball-cap` | `npc.civilian-adult-m` | reuse: Reuse adult body/rig and hands; change proportions, face, hair, clothes, shoes and palette. Crawling/lying/sitting/bandages change pose or damage, not the base anatomy. |
| `inf.college-student` | `npc.civilian-adult-m` | reuse: Reuse adult body/rig and hands; change proportions, face, hair, clothes, shoes and palette. Crawling/lying/sitting/bandages change pose or damage, not the base anatomy. |
| `inf.suburban-mom` | `npc.civilian-adult-f` | reuse: Reuse female face/body and hands; swap skirt for shared trouser legs where needed; change hair, footwear, clothing and palette. |
| `inf.teen-skater` | `npc.civilian-adult-m` | reuse: Reuse adult body/rig and hands; change proportions, face, hair, clothes, shoes and palette. Crawling/lying/sitting/bandages change pose or damage, not the base anatomy. |
| `inf.bbq-dad` | `npc.civilian-adult-m` | reuse: Reuse adult body/rig and hands; change proportions, face, hair, clothes, shoes and palette. Crawling/lying/sitting/bandages change pose or damage, not the base anatomy. |
| `inf.bathrobe-neighbor` | `npc.civilian-adult-m` | reuse: Reuse adult body/rig and hands; change proportions, face, hair, clothes, shoes and palette. Crawling/lying/sitting/bandages change pose or damage, not the base anatomy. |
| `inf.sprinter` | `npc.civilian-adult-m` | reuse: Reuse adult body/rig and hands; change proportions, face, hair, clothes, shoes and palette. Crawling/lying/sitting/bandages change pose or damage, not the base anatomy. |
| `inf.crawler` | `npc.civilian-adult-m` | reuse: Reuse adult body/rig and hands; change proportions, face, hair, clothes, shoes and palette. Crawling/lying/sitting/bandages change pose or damage, not the base anatomy. |
| `inf.screamer` | `npc.civilian-adult-m` | reuse: Reuse adult body/rig and hands; change proportions, face, hair, clothes, shoes and palette. Crawling/lying/sitting/bandages change pose or damage, not the base anatomy. |
| `inf.brute` | `inf.brute` | separate-shape: Extreme shoulder/forearm mass needs one heavyweight base, reusable for other brutes. |
| `inf.bloated` | `inf.bloated` | separate-shape: Large distended belly and short wide limb clearance need one obese base. |
| `inf.nurse` | `npc.civilian-adult-f` | reuse: Reuse female face/body and hands; swap skirt for shared trouser legs where needed; change hair, footwear, clothing and palette. |
| `inf.firefighter` | `inf.delivery-driver` | reuse: Reuse authored uniformed adult body; change uniform, hat/helmet, armor and palette. Bulky gear is an attached clothing slot. |
| `inf.butcher` | `npc.civilian-adult-m` | reuse: Reuse adult body/rig and hands; change proportions, face, hair, clothes, shoes and palette. Crawling/lying/sitting/bandages change pose or damage, not the base anatomy. |
| `inf.riot-cop` | `inf.delivery-driver` | reuse: Reuse authored uniformed adult body; change uniform, hat/helmet, armor and palette. Bulky gear is an attached clothing slot. |
| `inf.armored-football` | `inf.delivery-driver` | reuse: Reuse authored uniformed adult body; change uniform, hat/helmet, armor and palette. Bulky gear is an attached clothing slot. |
| `inf.hazmat` | `inf.delivery-driver` | reuse: Reuse authored uniformed adult body; change uniform, hat/helmet, armor and palette. Bulky gear is an attached clothing slot. |
| `inf.alpha` | `npc.civilian-adult-m` | reuse: Reuse adult skeleton/body with larger proportions; hoodie/suit/worker/fire are clothing, hat and skin changes. |
| `inf.alpha-fire` | `npc.civilian-adult-m` | reuse: Reuse adult skeleton/body with larger proportions; hoodie/suit/worker/fire are clothing, hat and skin changes. |
| `inf.alpha-hoodie` | `npc.civilian-adult-m` | reuse: Reuse adult skeleton/body with larger proportions; hoodie/suit/worker/fire are clothing, hat and skin changes. |
| `inf.alpha-suit` | `npc.civilian-adult-m` | reuse: Reuse adult skeleton/body with larger proportions; hoodie/suit/worker/fire are clothing, hat and skin changes. |
| `inf.alpha-worker` | `npc.civilian-adult-m` | reuse: Reuse adult skeleton/body with larger proportions; hoodie/suit/worker/fire are clothing, hat and skin changes. |
| `inf.mega-alpha` | `inf.mega-alpha` | separate-shape: Extreme scale, skull and asymmetric anatomy need one giant base; preserve its gameplay rig. |
| `npc.national-guard` | `inf.delivery-driver` | reuse: Reuse authored uniformed adult body; change uniform, hat/helmet, armor and palette. Bulky gear is an attached clothing slot. |
| `npc.police-officer` | `inf.delivery-driver` | reuse: Reuse authored uniformed adult body; change uniform, hat/helmet, armor and palette. Bulky gear is an attached clothing slot. |
| `npc.lab-guard` | `inf.delivery-driver` | reuse: Reuse authored uniformed adult body; change uniform, hat/helmet, armor and palette. Bulky gear is an attached clothing slot. |
| `npc.civilian-adult-f` | `npc.civilian-adult-f` | reuse: Reuse female face/body and hands; swap skirt for shared trouser legs where needed; change hair, footwear, clothing and palette. |
| `npc.civilian-adult-m` | `npc.civilian-adult-m` | reuse: Reuse adult body/rig and hands; change proportions, face, hair, clothes, shoes and palette. Crawling/lying/sitting/bandages change pose or damage, not the base anatomy. |
| `npc.civilian-elderly` | `npc.civilian-elderly` | reuse: Reuse authored elderly body, beret, glasses and vest; aftermath changes wounds/palette only. No new shape. |
| `npc.civilian-kid` | `npc.civilian-kid` | separate-shape: Child head/body ratio and limb proportions justify one reusable child body, rather than a uniformly scaled adult. |
| `npc.civilian-man-b` | `npc.civilian-adult-m` | reuse: Reuse adult body/rig and hands; change proportions, face, hair, clothes, shoes and palette. Crawling/lying/sitting/bandages change pose or damage, not the base anatomy. |
| `npc.civilian-woman-b` | `npc.civilian-adult-f` | reuse: Reuse female face/body and hands; swap skirt for shared trouser legs where needed; change hair, footwear, clothing and palette. |
| `npc.shelter-survivor.bandaged` | `npc.civilian-adult-m` | reuse: Reuse adult body/rig and hands; change proportions, face, hair, clothes, shoes and palette. Crawling/lying/sitting/bandages change pose or damage, not the base anatomy. |
| `npc.shelter-survivor.lying` | `npc.civilian-adult-m` | reuse: Reuse adult body/rig and hands; change proportions, face, hair, clothes, shoes and palette. Crawling/lying/sitting/bandages change pose or damage, not the base anatomy. |
| `npc.shelter-survivor.sitting` | `npc.civilian-adult-m` | reuse: Reuse adult body/rig and hands; change proportions, face, hair, clothes, shoes and palette. Crawling/lying/sitting/bandages change pose or damage, not the base anatomy. |
| `npc.firefighter-alive` | `inf.delivery-driver` | reuse: Reuse authored uniformed adult body; change uniform, hat/helmet, armor and palette. Bulky gear is an attached clothing slot. |
| `npc.helicopter-pilot` | `inf.delivery-driver` | reuse: Reuse authored uniformed adult body; change uniform, hat/helmet, armor and palette. Bulky gear is an attached clothing slot. |
| `npc.paramedic` | `inf.delivery-driver` | reuse: Reuse authored uniformed adult body; change uniform, hat/helmet, armor and palette. Bulky gear is an attached clothing slot. |
| `npc.brother` | `npc.civilian-adult-m` | reuse: Reuse adult body/rig and hands; change proportions, face, hair, clothes, shoes and palette. Crawling/lying/sitting/bandages change pose or damage, not the base anatomy. |
| `npc.dale.aftermath` | `npc.civilian-adult-m` | reuse: Reuse adult body/rig and hands; change proportions, face, hair, clothes, shoes and palette. Crawling/lying/sitting/bandages change pose or damage, not the base anatomy. |
| `npc.depot-clerk` | `npc.civilian-adult-f` | reuse: Reuse female face/body and hands; swap skirt for shared trouser legs where needed; change hair, footwear, clothing and palette. |
| `npc.lab-tech-a` | `npc.civilian-adult-m` | reuse: Reuse adult body/rig and hands; change proportions, face, hair, clothes, shoes and palette. Crawling/lying/sitting/bandages change pose or damage, not the base anatomy. |
| `npc.lab-tech-b` | `npc.civilian-adult-f` | reuse: Reuse female face/body and hands; swap skirt for shared trouser legs where needed; change hair, footwear, clothing and palette. |
| `npc.marcus.aftermath` | `npc.civilian-adult-m` | reuse: Reuse adult body/rig and hands; change proportions, face, hair, clothes, shoes and palette. Crawling/lying/sitting/bandages change pose or damage, not the base anatomy. |
| `npc.mia.aftermath` | `npc.civilian-adult-f` | reuse: Reuse female face/body and hands; swap skirt for shared trouser legs where needed; change hair, footwear, clothing and palette. |
| `npc.mr-okafor.aftermath` | `npc.civilian-elderly` | reuse: Reuse authored elderly body, beret, glasses and vest; aftermath changes wounds/palette only. No new shape. |
| `npc.mrs-alvarez` | `npc.civilian-adult-f` | reuse: Reuse female face/body and hands; swap skirt for shared trouser legs where needed; change hair, footwear, clothing and palette. |
| `npc.rosa.aftermath` | `npc.civilian-adult-f` | reuse: Reuse female face/body and hands; swap skirt for shared trouser legs where needed; change hair, footwear, clothing and palette. |
| `npc.sam.aftermath` | `npc.civilian-adult-m` | reuse: Reuse adult body/rig and hands; change proportions, face, hair, clothes, shoes and palette. Crawling/lying/sitting/bandages change pose or damage, not the base anatomy. |
| `turned.npc.brother` | `npc.civilian-adult-m` | reuse: Same healthy mesh and rig; change skin/eyes and expression panels, retain outfit and cuts. |
| `turned.npc.civilian-adult-f` | `npc.civilian-adult-f` | reuse: Same healthy mesh and rig; change skin/eyes and expression panels, retain outfit and cuts. |
| `turned.npc.civilian-adult-m` | `npc.civilian-adult-m` | reuse: Same healthy mesh and rig; change skin/eyes and expression panels, retain outfit and cuts. |
| `turned.npc.civilian-elderly` | `npc.civilian-elderly` | reuse: Same healthy mesh and rig; change skin/eyes and expression panels, retain outfit and cuts. |
| `turned.npc.civilian-kid` | `npc.civilian-kid` | reuse: Same healthy mesh and rig; change skin/eyes and expression panels, retain outfit and cuts. |
| `turned.npc.civilian-man-b` | `npc.civilian-adult-m` | reuse: Same healthy mesh and rig; change skin/eyes and expression panels, retain outfit and cuts. |
| `turned.npc.civilian-woman-b` | `npc.civilian-adult-f` | reuse: Same healthy mesh and rig; change skin/eyes and expression panels, retain outfit and cuts. |
| `turned.npc.dale.aftermath` | `npc.civilian-adult-m` | reuse: Same healthy mesh and rig; change skin/eyes and expression panels, retain outfit and cuts. |
| `turned.npc.depot-clerk` | `npc.civilian-adult-f` | reuse: Same healthy mesh and rig; change skin/eyes and expression panels, retain outfit and cuts. |
| `turned.npc.firefighter-alive` | `inf.delivery-driver` | reuse: Same healthy mesh and rig; change skin/eyes and expression panels, retain outfit and cuts. |
| `turned.npc.helicopter-pilot` | `inf.delivery-driver` | reuse: Same healthy mesh and rig; change skin/eyes and expression panels, retain outfit and cuts. |
| `turned.npc.lab-guard` | `inf.delivery-driver` | reuse: Same healthy mesh and rig; change skin/eyes and expression panels, retain outfit and cuts. |
| `turned.npc.lab-tech-a` | `npc.civilian-adult-m` | reuse: Same healthy mesh and rig; change skin/eyes and expression panels, retain outfit and cuts. |
| `turned.npc.lab-tech-b` | `npc.civilian-adult-f` | reuse: Same healthy mesh and rig; change skin/eyes and expression panels, retain outfit and cuts. |
| `turned.npc.marcus.aftermath` | `npc.civilian-adult-m` | reuse: Same healthy mesh and rig; change skin/eyes and expression panels, retain outfit and cuts. |
| `turned.npc.mia.aftermath` | `npc.civilian-adult-f` | reuse: Same healthy mesh and rig; change skin/eyes and expression panels, retain outfit and cuts. |
| `turned.npc.mr-okafor.aftermath` | `npc.civilian-elderly` | reuse: Same healthy mesh and rig; change skin/eyes and expression panels, retain outfit and cuts. |
| `turned.npc.mrs-alvarez` | `npc.civilian-adult-f` | reuse: Same healthy mesh and rig; change skin/eyes and expression panels, retain outfit and cuts. |
| `turned.npc.national-guard` | `inf.delivery-driver` | reuse: Same healthy mesh and rig; change skin/eyes and expression panels, retain outfit and cuts. |
| `turned.npc.paramedic` | `inf.delivery-driver` | reuse: Same healthy mesh and rig; change skin/eyes and expression panels, retain outfit and cuts. |
| `turned.npc.police-officer` | `inf.delivery-driver` | reuse: Same healthy mesh and rig; change skin/eyes and expression panels, retain outfit and cuts. |
| `turned.npc.rosa.aftermath` | `npc.civilian-adult-f` | reuse: Same healthy mesh and rig; change skin/eyes and expression panels, retain outfit and cuts. |
| `turned.npc.sam.aftermath` | `npc.civilian-adult-m` | reuse: Same healthy mesh and rig; change skin/eyes and expression panels, retain outfit and cuts. |
| `turned.npc.shelter-survivor.bandaged` | `npc.civilian-adult-m` | reuse: Same healthy mesh and rig; change skin/eyes and expression panels, retain outfit and cuts. |
| `turned.npc.shelter-survivor.lying` | `npc.civilian-adult-m` | reuse: Same healthy mesh and rig; change skin/eyes and expression panels, retain outfit and cuts. |
| `turned.npc.shelter-survivor.sitting` | `npc.civilian-adult-m` | reuse: Same healthy mesh and rig; change skin/eyes and expression panels, retain outfit and cuts. |
| `corgi.trellis` | `hound-brown` | reuse: Corgi changes leg/back proportions; infected/K9 change palette, ears and gear. Quadruped base has a different skeleton from pedestrians. Existing TRELLIS corgi is reference only; do not reuse its geometry. |
| `hound-brown` | `hound-brown` | separate-shape: Corgi changes leg/back proportions; infected/K9 change palette, ears and gear. Quadruped base has a different skeleton from pedestrians. Existing TRELLIS corgi is reference only; do not reuse its geometry. |
| `inf.dog` | `hound-brown` | reuse: Corgi changes leg/back proportions; infected/K9 change palette, ears and gear. Quadruped base has a different skeleton from pedestrians. Existing TRELLIS corgi is reference only; do not reuse its geometry. |
| `inf.dog-k9` | `hound-brown` | reuse: Corgi changes leg/back proportions; infected/K9 change palette, ears and gear. Quadruped base has a different skeleton from pedestrians. Existing TRELLIS corgi is reference only; do not reuse its geometry. |
| `inf.elephant` | `amb.elephant` | reuse: Reuse healthy species geometry for infected palette; lioness removes mane. |
| `inf.flamingo` | `amb.flamingo` | reuse: Reuse healthy species geometry for infected palette; lioness removes mane. |
| `inf.gorilla` | `amb.gorilla` | reuse: Reuse healthy species geometry for infected palette; lioness removes mane. |
| `inf.lion` | `amb.lion` | reuse: Reuse healthy species geometry for infected palette; lioness removes mane. |
| `inf.lioness` | `amb.lion` | reuse: Reuse healthy species geometry for infected palette; lioness removes mane. |
| `inf.monkey` | `amb.monkey` | reuse: Reuse healthy species geometry for infected palette; lioness removes mane. |
| `inf.zebra` | `amb.zebra` | reuse: Reuse healthy species geometry for infected palette; lioness removes mane. |
| `courier-male.trellis` | `npc.civilian-adult-m` | reuse: Reuse code-built adult body; adapt hands/grips, proportions, face, outfit and backpack. Existing TRELLIS courier geometry excluded. |
| `amb.elephant` | `amb.elephant` | separate-shape: Species anatomy, silhouette and joint layout cannot fit a pedestrian; author one reusable species base. |
| `amb.flamingo` | `amb.flamingo` | separate-shape: Species anatomy, silhouette and joint layout cannot fit a pedestrian; author one reusable species base. |
| `amb.gorilla` | `amb.gorilla` | separate-shape: Species anatomy, silhouette and joint layout cannot fit a pedestrian; author one reusable species base. |
| `amb.lion` | `amb.lion` | separate-shape: Species anatomy, silhouette and joint layout cannot fit a pedestrian; author one reusable species base. |
| `amb.lioness` | `amb.lion` | reuse: Reuse healthy species geometry for infected palette; lioness removes mane. |
| `amb.monkey` | `amb.monkey` | separate-shape: Species anatomy, silhouette and joint layout cannot fit a pedestrian; author one reusable species base. |
| `amb.zebra` | `amb.zebra` | separate-shape: Species anatomy, silhouette and joint layout cannot fit a pedestrian; author one reusable species base. |
