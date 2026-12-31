import type { PaletteToken } from '../data/palette';
import { figureViewTraits, type FigureViewTraits } from './figureTraits';

/**
 * View traits of individual assets (models in manifest.json), keyed by asset id: how render code draws, batches, places and
 * levels an asset where it differs from its category's default. Render code asks `assetView(id)` instead of comparing ids
 * (lint `catalogIds/no-id-branch`). Simulation never reads this table. The figures have theirs in figureTraits.ts.
 */
export interface AssetViewTraits extends FigureViewTraits {
  /** Full-size assemblies selected by the placement's authored vertical scale. */
  readonly assembly?: { kind: 'mast' | 'pole' | 'wall' | 'rail' | 'hangar' | 'bowl'; scale: readonly [number, number, number] };
  /** Merge moving parts when this vehicle is placed as static set dressing. */
  readonly staticDressing?: { readonly shelteredPaint?: PaletteToken };
  readonly brickCladding?: true;
  /** Teal case with raised clasp and inset cross, shared by every pickup LOD. */
  readonly firstAidCase?: true;
  readonly parcelPanel?: 'collection' | 'van' | 'depot';
  readonly metalwork?: 'crossingPost' | 'lantern' | 'hydrant';
  /** Local offsets from a fence or hedge, in metres. */
  readonly border?: { readonly side: number; readonly rail?: number; readonly paving?: number };
  /** Small loose things that lie around it and can be kicked away. */
  readonly spill?: 'rack' | 'case' | 'garden' | 'waste';
  /** Cosmetic landscape damage family. */
  readonly wear?: 'hedge' | 'fence' | 'bed';
  /** Perennial planting around the base of a fixture or tree, or along a frontage. */
  readonly planting?: 'porch' | 'side' | 'pots' | 'base';
  /** Contact shadows and glazed panels share one set of asset-local measurements. */
  readonly carProfileM?: readonly [rear: number, front: number, axle: number, side: number, sill: number, eave: number];
  /** District LOD policy: a crop field (full detail on high, LOD1 on low, burns per field cell), large features (keep their silhouette
   * further out, also on low) or the privacy fence (adjacent panels only at full detail). */
  readonly lod?: 'crop' | 'feature' | 'privacy-fence';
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
  /** Rails and sleepers lowered into their bed, asset metres: half width of the track, top of the ballast and of the authored rails, how far they still stand out. */
  readonly embeddedTrack?: { half: number; bed: number; top: number; proud: number };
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
  /** Never cut by the courier see-through hole, whatever its height. */
  readonly uncut?: true;
  /** Keep surrounding walls intact when nearby actors enlarge the group reveal. */
  readonly courierCut?: true;
  /** Nodes kept out of static batching so they can move (doors, gates, flaps, swings). */
  readonly splitDoors?: readonly string[];
  /** Two enamel street-name blades on a single pole, labelled by district art. */
  readonly streetPost?: true;
  /** Rooted where the crash-site gully shallows: the river banks tie it back into the slope on a small rock islet. */
  readonly bankIslet?: true;
  /** Carries the shared neon diner sign (one artwork for every LOD). */
  readonly neonSign?: true;
  /** Hydrant palette swap (its own red). */
  readonly hydrantPalette?: true;
  /** Medical symbols on loose props and district batches. */
  readonly medicalLabel?: readonly [number, number];
  readonly medicalPaint?: 'ward' | 'aid' | 'rescue' | 'mark' | 'case' | 'hospital' | 'flight' | 'camp' | 'pharmacy';
  /** Its single light owns all emissive geometry (the packed mesh has no lantern name). */
  readonly singleLight?: true;
  /** Clear window panes kept as their own transparent mesh (an open cabin behind them). */
  readonly clearPanes?: true;
  /** Its authored bay leaves are raised open. */
  readonly openBays?: readonly string[];
  /** Open towards a separately drawn glass front in this decay variant: asset metres of the front (+x) and side (+z) walls, sill and eave. */
  readonly openRoom?: { readonly decay: string; readonly front: number; readonly side: number; readonly sill: number; readonly eave: number };
  /** Its panes are left out of their frames, so that one sees through. */
  readonly openPanes?: PaletteToken;
  /** Raised walkable deck: preserve the near courier reveal cut on its surface. */
  readonly deckSurface?: true;
  readonly highwaySurface?: true;
  /** Lens cut threshold for an enclosing placement; defaults to two thirds. */
  readonly occluderLensFraction?: number;
  /** Local half-extents of a centred shop shell when its paved terrace extends beyond the facade. */
  readonly shellHalfExtents?: { x: number; z: number };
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
  readonly eyeScale?: number;
  readonly eyeHold?: AssetViewTraits['longGunHold'];
  readonly gunHoldOffset?: number;
  /** Third-person stock fit. Carry and aim share the same two contacts on the weapon. */
  readonly courierHold?: Omit<NonNullable<AssetViewTraits['longGunHold']>, 'scale'> & {
    carryDrop: number;
    carryPitch: number;
    cheekRoll: number;
    elbowOut: number;
    stockFit: { shoulderSlide: number; triggerRoll: number; palm: [number, number, number] };
    pumpStroke: number;
  };
  readonly longGunHold?: {
    scale: number;
    courierScale?: number;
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

const gable: AssetViewTraits = { placeholder: 'gable' };

export const assetViewTraits: Readonly<Record<string, AssetViewTraits>> = {
  ...figureViewTraits,
  'prop.light-tower': { assembly: { kind: 'mast', scale: [1.2, 4, 1.2] } },
  'prop.utility-pole': { assembly: { kind: 'pole', scale: [1.25, 3.1, 1.25] } },
  'prop.cure-quarantine-fence': { assembly: { kind: 'wall', scale: [1, 6.9 / 2.1, 4 / 9] } },
  'prop.crowd-fence': { assembly: { kind: 'rail', scale: [1, 2.4, 1] } },
  'decay.crater': { assembly: { kind: 'bowl', scale: [2.2, 1.8, 2.2] } },
  'veg.corn-block': { lod: 'crop' },
  'prop.sandbag-pallet': { lod: 'feature' },
  'prop.zoo-log-barrier': { lod: 'feature' },
  'prop.zoo-rock-cover': { lod: 'feature' },
  'prop.zoo-climbing-frame': { lod: 'feature' },
  'prop.zoo-shelter': { lod: 'feature' },
  'prop.zoo-feeder': { lod: 'feature' },
  'prop.zoo-trough': { lod: 'feature' },
  'prop.zoo-reeds': { lod: 'feature' },
  'skin.paramedic': { medicalLabel: [0.748, 0.35] },
  'skin.rosa.aftermath': { medicalLabel: [0.732, 0.728] },
  'pick.medkit': { firstAidCase: true, medicalPaint: 'case' },
  'prop.hedge': { border: { side: 0.49 }, wear: 'hedge' },
  'prop.flower-bed': { wear: 'bed' },
  'prop.flower-bed.large': { wear: 'bed' },
  'prop.flower-bed.small': { wear: 'bed' },
  'prop.flower-box': { wear: 'bed' },
  'prop.privacy-fence': { lod: 'privacy-fence', border: { side: 0.2, rail: 1.663 }, wear: 'fence' },
  'prop.picket-fence': { border: { side: 0.2, rail: 1.135, paving: 0.17 }, wear: 'fence' },
  'prop.bench': { planting: 'pots' },
  'prop.tree': { planting: 'base', bankIslet: true },
  'prop.street-tree': { planting: 'base' },
  'prop.street-tree-blossom': { planting: 'base' },
  'decay.looted-store': { spill: 'rack' },
  'decay.dropped-belongings': { spill: 'case' },
  'prop.trash-bin': { spill: 'waste' },
  'prop.recycling-bin': { spill: 'waste' },
  'prop.garden-bush': { planting: 'base', spill: 'garden', wear: 'hedge' },
  'prop.garden-bush-small': { planting: 'base', wear: 'hedge' },
  'bld.mainstreet-brick': { planting: 'base' },
  'prop.tree.dead': { foliageHeight: true, planting: 'base' },
  'prop.flower': { grassThrough: true },
  'prop.hmg-nest': { machineGunMount: true },
  'prop.mailbox-blue': { uncut: true, planting: 'pots', parcelPanel: 'collection' },
  'prop.fire-hydrant': { hydrantPalette: true, metalwork: 'hydrant' },
  'prop.street-sign': { streetPost: true, metalwork: 'crossingPost', planting: 'base' },
  'decay.rummaged': { notTucked: true },
  'decay.desk-pile': { notTucked: true },
  'prop.line-mast': { notTucked: true },
  'prop.street-lamp': { singleLight: true, metalwork: 'lantern', planting: 'base' },
  'prop.checkpoint-gate': { splitDoors: ['gateArm'] },
  'kit.evacuation-lane': { notTucked: true },
  'kit.observation-deck': { notTucked: true },
  'prop.cure-iso-tent': { medicalPaint: 'ward' },
  'prop.cure-container-stack': { courierCut: true },
  'kit.reception-plaza': { courierCut: true, medicalPaint: 'aid' },
  'kit.aid-centre': { medicalPaint: 'aid' },
  'veh.ambulance': { medicalPaint: 'rescue' },
  'veh.rescue-unit': { medicalPaint: 'rescue' },
  'prop.l10-field-stretcher': { medicalPaint: 'mark' },
  'kit.army-checkpoint': { splitDoors: ['gateArm'], mechanism: 'boom-gate' },
  'kit.market-doors': { openPanes: 'denimLight', splitDoors: ['marketLeafL', 'marketLeafR'], mechanism: 'swing-doors' },
  'int.metro-exit': { splitDoors: ['exitGate'], mechanism: 'gate-leaf' },
  'kit.dispersal-platform': { deckSurface: true, notTucked: true },
  'kit.dispersal-console': { occluderLensFraction: 0.25 },
  'bld.canal-span': { deckSurface: true, highwaySurface: true },
  'kit.highway-onramp': { deckSurface: true, highwaySurface: true, railJoints: true },
  'kit.rail-crossing': { wideCrossing: true },
  'int.stock-cellar': { courierCut: true },
  'bld.station-steps': { deckSurface: true },
  'int.basement-cellar': { interiorGrade: true, splitRoof: true },
  'pickup.headlamp': { pickupGlow: true },
  'wpn.nail-gun': { eyeScale: 0.55 },
  'wpn.rocket-launcher': {
    eyeHold: { scale: 0.63, support: [0.27, 0.026, 0], stance: 0.8, protract: 1.2, reach: 0.5, drop: 0, lateral: 0.108 },
    gunHoldOffset: 0.32,
    longGunHold: { scale: 0.8, support: [0.31, -0.02, -0.045], stance: 0.8, protract: 1.2, reach: 0.5, drop: 0.05, lateral: 0.18 },
  },
  'wpn.machine-gun': {
    gunHoldOffset: 0.14,
    longGunHold: { scale: 0.55, support: [0.485, 0.09, -0.04], stance: 0.3, protract: 1.2, reach: 0.45, drop: 0, lateral: 0.085 },
  },
  'wpn.assault-rifle': {
    gunHoldOffset: 0.1,
    longGunHold: {
      courierScale: 1,
      scale: 0.65,
      support: [0.3, 0.085, -0.04],
      stance: 0.3,
      protract: 1.2,
      reach: 0.55,
      drop: 0.06,
      lateral: 0.07,
    },
  },
  'wpn.pistol': { gunHoldOffset: 0 },
  'wpn.hunting-rifle': {
    longGunHold: {
      courierScale: 0.85,
      scale: 0.65,
      support: [0.34, 0.015, -0.04],
      stance: 0.3,
      protract: 1.2,
      reach: 0.55,
      drop: 0,
      lateral: 0.07,
    },
  },
  'wpn.shotgun': {
    // Pump spans x = 0.345–0.635 m relative to the trigger grip, its underside is at y = 0.0105.
    courierHold: {
      support: [0.415, 0.008, -0.035],
      stance: 0.98,
      protract: 0.54,
      reach: 0.613,
      lateral: 0.166,
      drop: -0.008,
      carryDrop: 0.065,
      carryPitch: -0.35,
      cheekRoll: -0.27,
      elbowOut: 1.25,
      pumpStroke: 0.043,
      stockFit: { shoulderSlide: 0.088, triggerRoll: 1.25, palm: [-0.01, -0.06, 0.023] },
    },
    longGunHold: {
      courierScale: 1,
      scale: 0.65,
      support: [0.38, 0.05, -0.04],
      stance: 0.3,
      protract: 1.2,
      reach: 0.45,
      drop: 0.03,
      lateral: 0.07,
    },
  },
  'wpn.flamethrower': {
    longGunHold: { scale: 0.65, support: [0.38, 0, 0], stance: 0.3, protract: 1.2, reach: 0.45, drop: 0, lateral: 0.095 },
  },
  'wpn.smg': {
    longGunHold: {
      courierScale: 0.7,
      scale: 0.65,
      support: [0.34, 0.13, -0.04],
      stance: 0.4,
      protract: 1.2,
      reach: 0.65,
      drop: 0.09,
      lateral: 0.07,
    },
  },
  'wpn.fists': { smallActionPlaceholder: true },
  'wpn.kick': { smallActionPlaceholder: true },
  'kit.metro-tunnel': { embeddedTrack: { half: 1.3, bed: 0.27, top: 0.6, proud: 0.05 } },
  'kit.metro-track': { embeddedTrack: { half: 1.3, bed: 0.27, top: 0.6, proud: 0.05 } },
  'bld.metro-entrance': { splitDoors: ['shutter'] },
  'prop.l10-warning-effigy': { medicalPaint: 'mark', splitDoors: ['swing'] },
  'prop.l10-field-tent': { medicalPaint: 'mark', splitDoors: ['flapL', 'flapR'] },
  'bld.joes-diner': { neonSign: true },
  'bld.garage-detached': { splitRoof: true },
  'bld.courier-depot': { splitRoof: true, parcelPanel: 'depot' },
  'bld.clinic-annex': { splitRoof: true },
  'bld.redstone-walkup': { brickCladding: true },
  'bld.harbour-flats': { brickCladding: true },
  'bld.arcade-shops': { brickCladding: true },
  'bld.corner-supply': { brickCladding: true },
  'bld.bell-tower': { brickCladding: true },
  'bld.civic-centre': { brickCladding: true },
  'bld.ironmongers': { brickCladding: true },
  'bld.mercantile': { brickCladding: true },
  'bld.soda-fountain': { brickCladding: true },
  'bld.police-station': { brickCladding: true },
  'bld.cafe-corner': { splitRoof: true, brickCladding: true, shellHalfExtents: { x: 1.571, z: 3.968 } },
  'bld.fire-station': { openBays: ['door_bay_L', 'door_bay_R'], splitRoof: true, concreteInteriorFloor: true },
  'bld.house-a': gable,
  'bld.house-b': gable,
  'bld.house-c': { ...gable, planting: 'porch' },
  'bld.house-d': gable,
  'bld.house-e': { ...gable, planting: 'side' },
  'bld.park-lodge': gable,
  'prop.fence': { gateCut: true },
  'veh.fire-engine': { staticDressing: { shelteredPaint: 'survivorRed' } },
  'veh.patrol': { carProfileM: [-1.59, 1.32, 0.4, 0.93, 1.101, 1.607] },
  'veh.interceptor': { carProfileM: [-1.66, 1.31, 0.46, 1.02, 1.32, 2.045] },
  'veh.sedan-red': { carProfileM: [-1.32, 1.34, 0.37, 0.913, 1.1, 1.53] },
  'veh.sedan-blue': { carProfileM: [-1.36, 1.34, 0.415, 0.81, 1.13, 1.58] },
  'veh.sedan-white': { carProfileM: [-1.413, 1.386, 0.392, 0.831, 1.2, 1.76] },
  'veh.sedan-green': { carProfileM: [-1.3, 1.3, 0.42, 0.69, 1.24, 1.775] },
  'veh.suv-green': { carProfileM: [-1.28, 1.28, 0.44, 0.76, 1.08, 1.569] },
  'veh.suv-dark': { carProfileM: [-1.441, 1.379, 0.53, 1.029, 1.46, 1.963] },
  'veh.pickup-white': { carProfileM: [-1.334, 1.305, 0.505, 0.7, 1.303, 1.737] },
  'veh.pickup-red': { carProfileM: [-1.465, 1.384, 0.474, 0.79, 1.33, 2.053] },
  'veh.courier-van': { followsFrontage: true, parcelPanel: 'van', carProfileM: [-1.635, 1.645, 0.468, 0.96, 1.6, 2.47] },
  'veh.train-freight': { ownGround: true },
  'veh.helicopter': { ownGround: true, medicalPaint: 'flight' },
  'bld.hospital': { medicalPaint: 'hospital' },
  'bld.hospital-exterior': { medicalPaint: 'hospital' },
  'kit.evac-camp': { medicalPaint: 'camp' },
  'int.pharmacy-clinic': { medicalPaint: 'pharmacy' },
  'veh.windhover': { ownGround: true, unbatched: true },
  'veh.helicopter-military': { ownGround: true, unbatched: true },
  'veh.relief-coach': { hingedWheels: true, clearPanes: true },
  'veh.evac-bus': { hingedWheels: true, coachRoster: true, clearPanes: true },
  'veh.school-bus': { hingedWheels: true, courierCut: true },
  'veh.wreck': { wreck: true },
  'bld.supermarket': {
    rescueCutaway: true,
    splitRoof: true,
    darkRoofDeck: true,
    openRoom: { decay: 'flat', front: 3.4, side: 4.2, sill: 0.56, eave: 3.18 },
  },
  'bld.pharmacy': { splitRoof: true, darkRoofDeck: true },
  'bld.gym': { splitRoof: true },
  'bld.cure-motor-shelter': { assembly: { kind: 'hangar', scale: [3, 1.6, 3] }, splitRoof: true },
};

/** The asset's view traits, or undefined when it draws by its category's defaults. */
export function assetView(id: string | undefined): AssetViewTraits | undefined {
  return id !== undefined && Object.hasOwn(assetViewTraits, id) ? assetViewTraits[id] : undefined;
}

/** The traits that move a body: its rig's, unless the rig is borrowed from a figure that keeps them to itself. */
export const motionView = (clip: { readonly borrowedRig?: boolean }, rig: string | undefined): AssetViewTraits | undefined =>
  clip.borrowedRig ? undefined : assetView(rig);

/** The cadence a figure runs at, where it has its own. */
export const ownCadence = (id: string, speed: number): number | undefined => {
  const view = assetView(id);
  // A figure standing still has no step rate: zero would divide its phase away and it would vanish.
  if (view?.strides) return speed > 0.01 ? speed / view.strides[speed > view.strides[2] ? 1 : 0] : undefined;
  return speed > 2.6 ? view?.runCadence : undefined;
};

/** Allow float32 marker roundoff. Panel widths vary to close a run. */
export function assemblyAt(id: string, rise: number) {
  const assembly = assetView(id)?.assembly;
  return assembly && Math.abs(assembly.scale[1] - rise) < 0.001 ? assembly : undefined;
}
