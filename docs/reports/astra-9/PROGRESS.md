# Prop review · 17 December

Each sheet pairs production LOD2 previews with a WebGL2 LOW Scene Lab capture at game zoom 1. Large assets fill or exceed the game frame. Close crops retain the same camera zoom.

1. [Distance models](1.jpg) · Restored the fence lattice, masonry, container hardware and corrugation, roof seams, van livery, wash arches, checkpoint markings, farm machinery and zoo fittings. The container uses the courier cut. Replaced the corn cards’ vanishing overhead profile with folded leaves. The first broad leaves read as yellow squares, so the final model uses pointed whorls. Nightly LOD fidelity passed without a baseline change. Raised selected authored tier caps for retained detail, including corn LOD2 from 200 to 800 triangles. The van stays below 6,000 / 2,000. Rebuilt affected static bakes after the game showed stale meshes. Offline baking now leaves canvas and procedural details to the runtime loader.

## 2 · Vehicle wrecks
[LOW and paired LOD2 views](2.jpg). The tracked wreck has a broken gun, exposed hatch and damaged armour. The patrol car loses the bright roof paint and lights. Checked both variants in Scene Lab at LOW zoom 1.

## 3 · Downed helicopter
[LOW and paired LOD2 views](3.jpg). Bake the articulated airframe in a rolled, nose-down landing with collapsed gear, cracked boom and shortened, folded blades. Checked ground contact in the LOW zoom 1 capture.

## 4 · Shelters
[LOW and paired LOD2 views](4.jpg). Skylight bays, trim and transit lettering on the bus stop, staggered cedar roof courses on the zoo shelter. Verified at LOW zoom 1.

The bus stop keeps the original walkable space and seating height. Roof, glazing and slats were recaptured after comparing all 19 shell boxes and support geometry with main.

## 5 · Street furniture, machinery and buildings
[Paired production previews and LOW zoom 1](5.jpg). Restored distinct distance tiers for the roadwork, wheel rack, crowd rail and flower. Barrier and screen now descend through 432 / 312 and 508 / 244 triangles. Kept enamel end caps, sign lettering behind the district atlas, dark timber, blossoms, fuel hoops, valve rim and stairs. Opened the barn roof over exposed rafters. Added rear window trim to the clinic, depot and town hall. The damaged engines retain dark panes and radiator bars, with exposed hardware on the near model.

Packed LOD0 now uses 51,058 triangles on the depot, 54,431 on the fire engine and 5,155 on the extinguisher. Roadwork drops from 11,892 to 4,067 and 3,004. The static bake transfer guard selects the source loader for the depot. The collision catalogue uses the original roadwork GLB from the parent of 50ad13b34, matching the recorded SHA-256. Static and physics table changes are limited to provenance, with all boxes and supports preserved.
