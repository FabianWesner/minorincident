/**
 * View traits of individual assets (models in manifest.json), keyed by asset id: how render code draws, batches, places and
 * levels an asset where it differs from its category's default. Render code asks `assetView(id)` instead of comparing ids
 * (lint `catalogIds/no-id-branch`). Simulation never reads this table.
 */
export interface AssetViewTraits {
  /** District LOD policy: a crop field (full detail on high, LOD1 on low, burns per field cell), the sandbag line (keeps its folds
   * further out, also on low) or the privacy fence (adjacent panels only at full detail). */
  readonly lod?: 'crop' | 'sandbag' | 'privacy-fence';
  /** Scales with the look's foliage height like the foliage assets, without authored crowns of its own. */
  readonly foliageHeight?: true;
  /** Grass grows through it (no grass clearing around the placement). */
  readonly grassThrough?: true;
  /** The district builds its placements as mounted machine guns. */
  readonly machineGunMount?: true;
  /** Runtime frontage edits move this asset's existing placement instead of adding one. */
  readonly followsFrontage?: true;
  /** Never settled onto the ground field (trains on their tracks, helicopters in the air). */
  readonly ownGround?: true;
  /** Rigid mission actor drawn unbatched (its animated nodes are spun every frame). */
  readonly unbatched?: true;
  /** Wheels batched as hinged parts so they can turn. */
  readonly hingedWheels?: true;
  /** Coach that seats the story passenger roster (`presentation.vehicle.coachRoster`). */
  readonly coachRoster?: true;
  /** A wreck: its parked placements report ground contacts like wrecked/burned decay variants. */
  readonly wreck?: true;
  /** The market rescue cutaway opens this building. */
  readonly rescueCutaway?: true;
  /** Interactable that takes the bounded gate cut on its moving parts. */
  readonly gateCut?: true;
  /** Standing height relative to the heroine's measured height (children). */
  readonly heightRatio?: number;
  /** Its authored cane: removed from the shared civilian geometry, or held as a rigid prop (and kept on the corpse). */
  readonly authoredCane?: 'remove' | 'hold';
  /** Extra sole clearance (m) of the weighted shoe edge over its contact target. */
  readonly soleClearanceM?: number;
  /** Wears no hat accessory (its hair piece clips through every hat). */
  readonly noHats?: true;
  /** Its turned infected look is drawn by the infected crowd rather than kept on the pedestrian body. */
  readonly roleModel?: true;
  /** The pedestrian body a turned civilian of this infected look keeps. */
  readonly civilianModel?: string;
  /** Not prewarmed as an infected crowd hero (its officer LOD2 batch is warmed with the officers). */
  readonly skipsInfectedHeroPrewarm?: true;
  /** Night fill of the heavy silhouettes: their own uniforms instead of the shared look shader state. */
  readonly nightFill?: 'armored' | 'heavy';
  /** Wears the K9 vest. */
  readonly k9Vest?: true;
  /** Falls prone on its back (Alpha bodies). */
  readonly proneDeath?: true;
  /** The courier's body for tier gear on a vehicle seat. */
  readonly courierBody?: 'female' | 'male';
}

const alphaBody: AssetViewTraits = { proneDeath: true };
const heavy: AssetViewTraits = { nightFill: 'heavy' };

export const assetViewTraits: Readonly<Record<string, AssetViewTraits>> = {
  'veg.corn-block': { lod: 'crop' },
  'prop.sandbag-pallet': { lod: 'sandbag' },
  'prop.privacy-fence': { lod: 'privacy-fence' },
  'prop.tree.dead': { foliageHeight: true },
  'prop.flower': { grassThrough: true },
  'prop.hmg-nest': { machineGunMount: true },
  'prop.fence': { gateCut: true },
  'veh.courier-van': { followsFrontage: true },
  'veh.train-freight': { ownGround: true },
  'veh.helicopter': { ownGround: true },
  'veh.helicopter-military': { ownGround: true, unbatched: true },
  'veh.evac-bus': { hingedWheels: true, coachRoster: true },
  'veh.school-bus': { hingedWheels: true },
  'veh.wreck': { wreck: true },
  'bld.supermarket': { rescueCutaway: true },
  'npc.civilian-kid': { heightRatio: 1.4744 / 1.8 },
  'npc.brother': { heightRatio: 1.4265 / 1.8 },
  'npc.civilian-elderly': { authoredCane: 'remove', soleClearanceM: 0.001 },
  'npc.mr-okafor.aftermath': { authoredCane: 'hold' },
  'npc.civilian-woman-b': { noHats: true },
  'npc.police-officer': { skipsInfectedHeroPrewarm: true },
  'inf.common-worker': { roleModel: true },
  'inf.suburban-mom': { civilianModel: 'npc.civilian-woman-a' },
  'inf.bathrobe-neighbor': { civilianModel: 'npc.civilian-woman-a' },
  'inf.armored-football': { nightFill: 'armored' },
  'inf.brute': heavy,
  'inf.butcher': heavy,
  'inf.bloated': heavy,
  'inf.screamer': heavy,
  'inf.dog-k9': { k9Vest: true },
  'inf.alpha': alphaBody,
  'inf.alpha-worker': alphaBody,
  'inf.alpha-hoodie': alphaBody,
  'inf.alpha-fire': alphaBody,
  'inf.alpha-suit': alphaBody,
  'inf.mega-alpha': alphaBody,
  'inf.mega-alpha-ashen': alphaBody,
  'inf.mega-alpha-ember': alphaBody,
  'char.courier-female': { courierBody: 'female' },
  'char.courier-male': { courierBody: 'male' },
};

/** The asset's view traits, or undefined when it draws by its category's defaults. */
export function assetView(id: string | undefined): AssetViewTraits | undefined {
  return id !== undefined && Object.hasOwn(assetViewTraits, id) ? assetViewTraits[id] : undefined;
}
