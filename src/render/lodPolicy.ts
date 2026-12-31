import type { EntitySnapshot } from '../sim/world/types';
import { infectedTraits } from '../data/infected';
/** High world detail stays near the camera target; authored distance tiers cover the rest.
 * The whole-screen 45 m LOD0 margin exceeds the 1.5M triangle cap even after prop/crowd fixes.
 * Small props additionally consider projected pixels; hysteresis avoids boundary flicker. */
export type Lod = 'lod0' | 'lod1' | 'lod2';
export const lodPolicy = { lod1From: 8, lod2From: 24, hysteresis: 2 } as const;
/** Low tier (phones) keeps its measured budget: LOD1 near, LOD2 beyond 16 m (props always LOD2). */
export const lowLodPolicy = { lod1From: 0, lod2From: 16, hysteresis: 2 } as const;
// Repeated fence panels dominated V1 (109k faces in each view/shadow pass).
// Preserve the adjacent panels; farther boards need their silhouette, not fine bevels.
export const privacyFenceLodPolicy = { lod1From: 6, lod2From: 45, hysteresis: 2 };
// Large props such as stacked sandbags lose their silhouette and cross
// braces on the far tier. Keep their lightweight middle profile on phones.
export const featureLodPolicy = { lod1From: 14, lod2From: 40, hysteresis: 2, lowNearM: 32 };
/** Initial phone download: props only draw LOD2; LOD1 is needed only around the spawn.
 * Other buildings start with LOD2 and acquire their close tier after play starts. */
export function initialDistrictLods(low: boolean, prop: boolean, distance: number, streaming = false): Lod[] {
  // WebGL warms spawn LOD0 before play; WebGPU keeps the original nearby LOD1
  // until its hero swaps. Everything the first frames can draw at LOD0/LOD1 (up to the LOD2 edge) also has its LOD1 resident, so the
  // hero/near batches never open on the crude LOD2 stand-in (lod-pop); tiers beyond the view stream later.
  if (!low) return streaming && distance > lodPolicy.lod2From + lodPolicy.hysteresis ? ['lod2'] : ['lod1', 'lod2'];
  if (prop || distance > lowLodPolicy.lod2From) return ['lod2'];
  return streaming ? ['lod1'] : ['lod1', 'lod2'];
}
const rank: Record<Lod, number> = { lod0: 0, lod1: 1, lod2: 2 };
const bands: Lod[] = ['lod0', 'lod1', 'lod2'];
export function pickLod(
  distance: number,
  previous?: Lod,
  policy: { lod1From: number; lod2From: number; hysteresis: number } = lodPolicy,
): Lod {
  const target: Lod = distance > policy.lod2From ? 'lod2' : distance > policy.lod1From ? 'lod1' : 'lod0';
  if (!previous || previous === target) return target;
  // Only leave the previous band once the distance is past its boundary by the hysteresis margin.
  const edges = [policy.lod1From, policy.lod2From];
  if (rank[target] > rank[previous])
    return distance > edges[rank[target] - 1] + policy.hysteresis ? target : bands[rank[target] - 1] === previous ? previous : target;
  return distance < edges[rank[target]] - policy.hysteresis ? target : bands[rank[target] + 1] === previous ? previous : target;
}
/** Individually loaded models (vehicles, entity assets, interactables). Low tier keeps LOD1/LOD2 at 30 m. */
export function modelLod(distance: number, previous: string | undefined, low: boolean): Lod {
  if (low) return distance > 30 ? 'lod2' : 'lod1';
  return pickLod(distance, previous === 'lod0' || previous === 'lod1' || previous === 'lod2' ? previous : undefined);
}

/** Crowd bands use CSS pixels, so portrait/zoom changes select the detail actually visible.
 * Separate enter/leave thresholds prevent a figure oscillating between batches.
 * The authored figure LOD2 (~1.8k triangles over ~60 rigid parts) is a far silhouette only: at the game camera a
 * figure is 120-180 CSS px (2-3x that on retina/phones), where LOD2 reads as a broken kite torso with floating parts
 * (PROD "this guy looks terrible"). Both tiers therefore keep LOD1 down to ~96 px; the low tier used to force LOD2. */
export const crowdLodPixels = { enter: 104, leave: 88 } as const;
// The fitted middle tier has only about a thousand triangles. Use its
// silhouette at street distance and reserve the coarsest tier for a crowd.
export const residentLodPixels = { enter: 46, leave: 38 } as const;
// Preserve animal faces at default zoom within the existing foreground draw budget.
export const animalPixels = { enter: 47, leave: 39 } as const;
export const portraitPixels = { enter: 74, leave: 61 } as const;
/** A standing human figure is sized for its LOD band by at least this height (m). Several authored infected
 * (nurse 1.33 m, jogger 1.17 m, cashier 1.30 m bind-pose boxes) are hunched or short in the manifest, but stand at the
 * reference runner's height (inf.common-worker 1.62 m) in their gait: sizing by the box dropped them to the crude LOD2 at
 * the default low-tier zoom while a runner beside them kept LOD1 ("This type of Zombie looks strange and walks strange"). */
export const crowdStandingLodHeight = 1.6;
export function crowdLod(
  pixels: number,
  previous?: 'lod1' | 'lod2',
  { enter, leave }: { enter: number; leave: number } = crowdLodPixels,
): 'lod1' | 'lod2' {
  return pixels > (previous === 'lod1' ? leave : previous === 'lod2' ? enter : (enter + leave) / 2)
    ? 'lod1'
    : 'lod2';
}

// Measure from a one-metre footprint. Large fitted bodies have visible
// extremities further away and keep their coat for the same angular size.
export const closeBodyM = 8;
export const distantBodyM = 10;
/** Prone figures span the road even at wide zoom. Keep nearby ones eligible for a foreground slot. */
export function proneBodyPixels(projected: number, distance: number): number {
  return distance <= closeBodyM ? Math.max(projected, crowdLodPixels.enter + 1) : projected;
}
export function corpseLod(distance: number, previous?: 'lod1' | 'lod2', footprint = 1): 'lod1' | 'lod2' {
  return distance < (previous === 'lod1' ? distantBodyM : closeBodyM) * footprint ? 'lod1' : 'lod2';
}

/** Small dressing keeps its authored silhouette while avoiding subpixel detail.
 * Tall foliage and buildings keep the distance policy. */
export function propLod(pixels: number, previous?: Lod): Lod {
  const hero = previous === 'lod0' ? 112 : previous ? 144 : 128;
  const far = previous === 'lod2' ? 46 : previous ? 34 : 40;
  return pixels > hero ? 'lod0' : pixels > far ? 'lod1' : 'lod2';
}

const phonePosePixels = 160;

/** Infected never use the baked gait (10-14 gate fix): the atlas pose skips the ground solve, so a drawn infected slid up to 37 cm
 * per contact and sank soles up to 21 cm at far zoom on the low tier (corgi-behaviour@low-z1.5), also at a steady run. Their
 * ordinary gait keeps the procedural contacts; only the held-pose reuse below remains. */

/** Ordinary locomotion/idle only: action telegraphs and reactions always update immediately. */
function ordinaryCrowdPose(e: EntitySnapshot, tick: number): boolean {
  const b = e.infected;
  return (
    !!infectedTraits(e.archetype)?.regular &&
    !!b &&
    !b.legLost &&
    !b.roar &&
    !b.specialAttack &&
    !e.infectionRise &&
    (!e.combat?.reaction || tick >= e.combat.reaction.until)
  );
}
export function isSimpleCrowdPose(e: EntitySnapshot, tick: number): boolean {
  const b = e.infected;
  return (
    ordinaryCrowdPose(e, tick) &&
    !!b &&
    (b.state === 'idle' || b.state === 'wander' || b.state === 'search' || b.state === 'attracted' || b.state === 'chase')
  );
}
/** Ordinary attack clips may hold one short frame too; clip/stage changes always solve immediately. */
export function canHoldCrowdPose(e: EntitySnapshot, tick: number): boolean {
  return isSimpleCrowdPose(e, tick) || (e.infected?.state === 'attack' && ordinaryCrowdPose(e, tick));
}

/** Small ordinary pedestrians use the same phone gait band; props and story/action poses stay procedural. */
export function useBakedCivilianPose(
  e: EntitySnapshot,
  low: boolean,
  distant: boolean,
  pixels: number,
  distance: number,
  clip: string,
): boolean {
  const c = e.civilian;
  return (
    low &&
    distant &&
    pixels < phonePosePixels &&
    distance > 2 &&
    !!c &&
    !c.story &&
    !c.pet &&
    (c.state === 'calm' || c.state === 'flee' || c.state === 'alarmed') &&
    (clip === 'npc-walk' ||
      clip === 'npc-walk-relaxed' ||
      clip === 'run' ||
      clip === 'civ-flee' ||
      clip === 'idle' ||
      clip === 'npc-look-around')
  );
}

/** Visibility radius in metres for scripted set pieces on the phone tier. */
export const lowSetPieceRange = 48;

/** How far a prop of this bounding radius (m) is drawn at eye level. Small dressing ends early. A tent, a tree or a fence came out of nothing at
 * a seventh of the picture's height, so nothing ends before it is about a fifteenth of it. `look`: the player steers the lens. */
export function streetPropRange(radius: number, look: boolean): number {
  return Math.max(look ? 15 + 10 * radius : 22 + 18 * radius, 30 * radius);
}
