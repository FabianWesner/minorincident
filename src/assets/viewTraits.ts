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
  /** Falls prone, face down with limbs laid out (Alpha bodies, the knuckle-walking gorilla). */
  readonly proneDeath?: true;
  /** The courier's body for tier gear on a vehicle seat. */
  readonly courierBody?: 'female' | 'male';
  /** Never cut by the courier see-through hole, whatever its height. */
  readonly uncut?: true;
  /** Nodes kept out of static batching so they can move (doors, gates, flaps, swings). */
  readonly splitDoors?: readonly string[];
  /** This door leaf stays opaque under the see-through cut (a shut barrier reads as solid). */
  readonly solidLeaf?: string;
  /** Carries the shared neon diner sign (one artwork for every LOD). */
  readonly neonSign?: true;
  /** Keeps its high texture atlas on the low tier (the reduced atlas shifts its night coat colour). */
  readonly fullAtlasOnLow?: true;
  /** A crowd-skinned asset whose LOD bounds are measured on the whole model, not its `skin_body`. */
  readonly wholeBounds?: true;
  /** Hydrant palette swap (its own red). */
  readonly hydrantPalette?: true;
  /** Its single light owns all emissive geometry (the packed mesh has no lantern name). */
  readonly singleLight?: true;
  /** Clear window panes kept as their own transparent mesh (an open cabin behind them). */
  readonly clearPanes?: true;
  /** Its authored bay leaves are raised open. */
  readonly openBays?: readonly string[];
  /** Raised walkable deck: preserve the near courier reveal cut on its surface. */
  readonly deckSurface?: true;
  readonly highwaySurface?: true;
  /** Lens cut threshold for an enclosing placement; defaults to two thirds. */
  readonly occluderLensFraction?: number;
  /** Keep an enclosing deck from being treated as a foreground vessel. */
  readonly notTucked?: true;
  /** Authored mechanism behaviour used by the shared district mechanism renderer. */
  readonly mechanism?: 'boom-gate' | 'swing-doors' | 'gate-leaf';
  /** Enterable building: its roof is batched separately and lifted while the player is inside. */
  readonly splitRoof?: true;
  /** Flat roof deck authored in the near-black UI token; drawn as asphalt instead. */
  readonly darkRoofDeck?: true;
  /** Bay floor authored in asphalt; drawn as the concrete apron instead. */
  readonly concreteInteriorFloor?: true;
  /** Interior grade bounds use this placement's visual bounds. */
  readonly interiorGrade?: true;
  /** Crossing placement draws at its authored vertical transform and receives the wide survey geometry. */
  readonly wideCrossing?: true;
  readonly railJoints?: true;
  /** Pickup highlight is a world glow rather than the generic interaction ring. */
  readonly pickupGlow?: true;
  /** Gun pose and carry data, in asset metres. */
  readonly gunHoldOffset?: number;
  readonly longGunHold?: {
    scale: number;
    support: [number, number, number];
    stance: number;
    reach: number;
    drop: number;
    lateral: number;
    protract?: number;
  };
  /** Innate hand actions use the small placeholder shape. */
  readonly smallActionPlaceholder?: true;
  /** Placeholder silhouette until the model is integrated (default: flat roof). */
  readonly placeholder?: 'gable';
}

const alphaBody: AssetViewTraits = { proneDeath: true };
const heavy: AssetViewTraits = { nightFill: 'heavy' };
const gable: AssetViewTraits = { placeholder: 'gable' };

export const assetViewTraits: Readonly<Record<string, AssetViewTraits>> = {
  'veg.corn-block': { lod: 'crop' },
  'prop.sandbag-pallet': { lod: 'sandbag' },
  'prop.privacy-fence': { lod: 'privacy-fence' },
  'prop.tree.dead': { foliageHeight: true },
  'prop.flower': { grassThrough: true },
  'prop.hmg-nest': { machineGunMount: true },
  'prop.mailbox-blue': { uncut: true },
  'prop.fire-hydrant': { hydrantPalette: true },
  'prop.street-lamp': { singleLight: true },
  'prop.checkpoint-gate': { splitDoors: ['gateArm'] },
  'kit.army-checkpoint': { splitDoors: ['gateArm'], mechanism: 'boom-gate' },
  'kit.market-doors': { splitDoors: ['marketLeafL', 'marketLeafR'], mechanism: 'swing-doors' },
  'int.metro-exit': { splitDoors: ['exitGate'], mechanism: 'gate-leaf' },
  'kit.dispersal-platform': { deckSurface: true, notTucked: true },
  'kit.dispersal-console': { occluderLensFraction: 0.25 },
  'kit.highway-onramp': { deckSurface: true, highwaySurface: true, railJoints: true },
  'kit.rail-crossing': { wideCrossing: true },
  'int.basement-cellar': { interiorGrade: true, splitRoof: true },
  'pickup.headlamp': { pickupGlow: true },
  'wpn.rocket-launcher': {
    gunHoldOffset: 0.32,
    longGunHold: { scale: 0.8, support: [0.31, -0.02, -0.045], stance: 0.8, protract: 1.2, reach: 0.5, drop: 0.05, lateral: 0.18 },
  },
  'wpn.machine-gun': {
    gunHoldOffset: 0.14,
    longGunHold: { scale: 0.55, support: [0.485, 0.09, -0.04], stance: 0.3, protract: 1.2, reach: 0.45, drop: 0, lateral: 0.05 },
  },
  'wpn.assault-rifle': {
    gunHoldOffset: 0.1,
    longGunHold: { scale: 0.65, support: [0.3, 0.085, -0.04], stance: 0.3, protract: 1.2, reach: 0.55, drop: 0.06, lateral: 0.05 },
  },
  'wpn.pistol': { gunHoldOffset: 0 },
  'wpn.hunting-rifle': {
    longGunHold: { scale: 0.65, support: [0.34, 0.015, -0.04], stance: 0.3, protract: 1.2, reach: 0.55, drop: 0, lateral: 0.05 },
  },
  'wpn.shotgun': {
    longGunHold: { scale: 0.65, support: [0.38, 0.05, -0.04], stance: 0.3, protract: 1.2, reach: 0.45, drop: 0.03, lateral: 0.05 },
  },
  'wpn.flamethrower': {
    longGunHold: { scale: 0.65, support: [0.42, 0, 0], stance: 0.3, protract: 1.2, reach: 0.45, drop: 0, lateral: 0.05 },
  },
  'wpn.smg': {
    longGunHold: { scale: 0.65, support: [0.34, 0.13, -0.04], stance: 0.4, protract: 1.2, reach: 0.65, drop: 0.09, lateral: 0.05 },
  },
  'wpn.fists': { smallActionPlaceholder: true },
  'wpn.kick': { smallActionPlaceholder: true },
  'bld.metro-entrance': { splitDoors: ['shutter'], solidLeaf: 'shutter' },
  'prop.l10-warning-effigy': { splitDoors: ['swing'] },
  'prop.l10-field-tent': { splitDoors: ['flapL', 'flapR'] },
  'bld.joes-diner': { neonSign: true },
  'bld.garage-detached': { splitRoof: true },
  'bld.courier-depot': { splitRoof: true },
  'bld.clinic-annex': { splitRoof: true },
  'bld.cafe-corner': { splitRoof: true },
  'bld.fire-station': { openBays: ['door_bay_L', 'door_bay_R'], splitRoof: true, concreteInteriorFloor: true },
  'bld.house-a': gable,
  'bld.house-b': gable,
  'bld.house-c': gable,
  'bld.house-d': gable,
  'bld.house-e': gable,
  'bld.park-lodge': gable,
  'inf.gorilla': { fullAtlasOnLow: true, proneDeath: true },
  'amb.gorilla': { proneDeath: true },
  'char.corgi': { wholeBounds: true },
  'prop.fence': { gateCut: true },
  'veh.courier-van': { followsFrontage: true },
  'veh.train-freight': { ownGround: true },
  'veh.helicopter': { ownGround: true },
  'veh.helicopter-military': { ownGround: true, unbatched: true },
  'veh.evac-bus': { hingedWheels: true, coachRoster: true, clearPanes: true },
  'veh.school-bus': { hingedWheels: true },
  'veh.wreck': { wreck: true },
  'bld.supermarket': { rescueCutaway: true, splitRoof: true, darkRoofDeck: true },
  'bld.pharmacy': { splitRoof: true, darkRoofDeck: true },
  'bld.gym': { splitRoof: true },
  'bld.cure-motor-shelter': { splitRoof: true },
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
