import { cure } from './district';
import type { CureRegion } from './alphaContracts';
import type { DistrictLayout, Point } from '../../content/districts/types';
import type { NavGrid } from '../../sim/nav/NavGrid';
import { infectedDef } from '../../data/infected';
import { finale } from './data/finale';
import { dCos, dSin, dHypot } from '../../core/deterministicMath';

/** Both tiers use these same moving groups. Only the console assault fills the arena. */
export interface CureEncounter {
  id: string;
  region: CureRegion;
  at: Point;
  /** Authored set-piece identity used by the L10 route review and content tests. */
  type?: 'lone-pursuer' | 'field-horde' | 'barn-defense' | 'alpha-ambush';
  /** Side-yard cohorts retain a lateral approach to the route. */
  approach?: 'route' | 'side';
  /** New farm cohorts emerge from the verge, never the road surface. */
  offRoad?: true;
  /** They stand there, around this z on the road she comes along, from before she can see them, and go for her when the group
   * is let go. */
  standing?: number;
  /** Its members come from its own place, not from the lane she is on. */
  fixed?: true;
  /** Separate formations can enter as one regional cohort without moving their stations. */
  releaseWith?: string;
  /** Authored dispersal story beat; presentation is fixed in the district and the cohort is admitted by route progress. */
  setPiece?: 'quarantine-gate' | 'propaganda-billboard' | 'scarecrow-field' | 'burning-convoy' | 'dark-underpass' | 'field-hospital';
  regular: number;
  dogs: number;
  alphas: number;
  tough?: number;
  roles?: readonly string[];
  assault?: boolean;
}
export const cureEncounters: readonly CureEncounter[] = [
  {
    id: 'crash-singletons',
    type: 'lone-pursuer',
    region: 'crash-outskirts',
    at: [592, -8],
    regular: 1,
    dogs: 0,
    alphas: 0,
    roles: ['infected.crawler'],
  },
  { id: 'crash-bend', standing: 0, region: 'crash-outskirts', at: [652, 33], regular: 3, dogs: 0, alphas: 0 },
  { id: 'crash-road-pair', region: 'crash-outskirts', at: [622, -12.5], regular: 2, dogs: 0, alphas: 0, roles: ['infected.crawler'] },
  { id: 'crash-pair', standing: 5, region: 'crash-outskirts', at: [693, 33], regular: 2, dogs: 0, alphas: 0 },
  // PO 2026-12-08: bring the farm route out of its long empty stretches.
  // These small groups live beside the road in existing farm/yard scenery;
  // their ordinary safe admission keeps arrivals off the camera and road.
  {
    id: 'farm-yard-stragglers',
    type: 'lone-pursuer',
    offRoad: true,
    region: 'residential-fringe',
    at: [708, -35],
    regular: 2,
    dogs: 1,
    alphas: 0,
    roles: ['infected.runner', 'infected.sprinter'],
  },
  {
    id: 'farmhouse-defense',
    type: 'barn-defense',
    region: 'residential-fringe',
    at: [750, 80],
    regular: 4,
    dogs: 1,
    alphas: 0,
    roles: ['infected.screamer'],
  },
  {
    id: 'broken-paddock-group',
    type: 'field-horde',
    offRoad: true,
    region: 'residential-fringe',
    at: [783, -39],
    // The second crash-road pursuer meets her here, after the rifle find.
    regular: 4,
    dogs: 1,
    alphas: 0,
    roles: ['infected.screamer', 'infected.runner', 'infected.firefighter', 'infected.runner'],
  },
  {
    id: 'depot-alpha',
    type: 'alpha-ambush',
    region: 'industrial-area',
    at: [850, -12],
    regular: 4,
    dogs: 0,
    alphas: 1,
    roles: ['infected.bloated', 'infected.firefighter'],
  },
  {
    id: 'workshop-yard-group',
    type: 'field-horde',
    offRoad: true,
    region: 'industrial-area',
    at: [894, -10],
    regular: 4,
    dogs: 0,
    alphas: 0,
    roles: ['infected.firefighter', 'infected.runner', 'infected.runner', 'infected.sprinter'],
  },
  {
    id: 'military-breach',
    standing: 12,
    region: 'military-zone',
    at: [940, -75],
    regular: 3,
    dogs: 1,
    alphas: 1,
    roles: ['infected.riot', 'infected.armored', 'infected.sprinter'],
  },
  {
    id: 'military-exit',
    standing: -4,
    region: 'military-zone',
    at: [980, -75],
    regular: 3,
    dogs: 1,
    alphas: 1,
    roles: ['infected.riot', 'infected.armored'],
  },
  // A last moving patrol before the sealed campus. Leave the hangar itself empty.
  {
    id: 'campus-perimeter',
    standing: -4,
    region: 'research-campus',
    at: [1024, -4],
    regular: 3,
    dogs: 0,
    alphas: 0,
    roles: ['infected.sprinter', 'infected.runner', 'infected.hazmat'],
  },
  {
    id: 'research-quarantine',
    standing: 45,
    region: 'research-campus',
    at: [1106, 45],
    regular: 2,
    dogs: 0,
    alphas: 0,
    roles: ['infected.hazmat', 'infected.nurse'],
  },
  {
    id: 'corridor-line',
    region: 'destroyed-corridor',
    at: [1218, 95],
    regular: 2,
    dogs: 0,
    alphas: 1,
    roles: ['infected.bloated', 'infected.riot'],
  },
  // Two who never got into the field hospital come up the road behind it when she gets there.
  {
    id: 'hospital-walk-ins',
    region: 'destroyed-corridor',
    fixed: true,
    at: [1384, 48],
    regular: 2,
    dogs: 0,
    alphas: 0,
    roles: ['infected.nurse', 'infected.runner'],
  },
  // Two stragglers cut across the service road, well past the hospital.
  {
    id: 'corridor-exit',
    fixed: true,
    standing: 18,
    region: 'destroyed-corridor',
    at: [1377, 18],
    regular: 2,
    dogs: 0,
    alphas: 0,
    roles: ['infected.sprinter', 'infected.firefighter'],
  },
  // Two more come from the side of the forecourt when she is on it.
  {
    id: 'complex-approach-1',
    approach: 'side',
    region: 'dispersal-complex',
    at: [1472, -12],
    regular: 2,
    dogs: 0,
    alphas: 0,
    roles: ['infected.hazmat', 'infected.runner'],
  },
  { id: 'complex-approach-0', standing: -30, region: 'dispersal-complex', at: [1444, -30], regular: 3, dogs: 1, alphas: 0 },
  {
    id: 'dispersal-assault',
    assault: true,
    region: 'dispersal-complex',
    at: cure.anchors['cure-console'],
    regular: 9,
    dogs: 1,
    alphas: 0,
    roles: ['infected.runner', 'infected.runner', 'infected.firefighter'],
  },
];
/** Route cadence groups intentionally stay outside the vignette exclusion map: they move to the courier's lane on admission. */
export const curePaceEncounters: readonly CureEncounter[] = [
  // L10 PO 2026-11-19: every authored scene has an encounter attached so the courier
  // has to fight through the beat. Route positions follow the eastbound corridor.
  {
    id: 'setpiece-quarantine-gate',
    type: 'field-horde',
    setPiece: 'quarantine-gate',
    region: 'destroyed-corridor',
    at: [1180, 95],
    regular: 4,
    dogs: 0,
    alphas: 0,
    roles: ['infected.hazmat', 'infected.runner', 'infected.runner'],
  },
  {
    id: 'setpiece-propaganda-billboard',
    type: 'field-horde',
    setPiece: 'propaganda-billboard',
    region: 'destroyed-corridor',
    at: [1200, 95],
    regular: 4,
    dogs: 0,
    alphas: 0,
    roles: ['infected.runner', 'infected.runner'],
  },
  {
    id: 'setpiece-scarecrow-field',
    type: 'field-horde',
    setPiece: 'scarecrow-field',
    region: 'destroyed-corridor',
    at: [1220, 95],
    regular: 3,
    dogs: 0,
    alphas: 0,
    roles: ['infected.hazmat', 'infected.hazmat', 'infected.runner'],
  },
  {
    id: 'setpiece-burning-convoy',
    standing: 95,
    type: 'field-horde',
    setPiece: 'burning-convoy',
    region: 'destroyed-corridor',
    at: [1250, 95],
    regular: 2,
    dogs: 1,
    alphas: 0,
    roles: ['infected.firefighter', 'infected.runner'],
  },
  {
    id: 'setpiece-dark-underpass',
    standing: 74,
    type: 'field-horde',
    setPiece: 'dark-underpass',
    region: 'destroyed-corridor',
    at: [1310, 74],
    regular: 4,
    dogs: 0,
    alphas: 0,
    roles: ['infected.crawler', 'infected.crawler', 'infected.crawler'],
  },
  {
    id: 'setpiece-field-hospital',
    standing: 95,
    type: 'field-horde',
    setPiece: 'field-hospital',
    region: 'destroyed-corridor',
    at: [1352, 95],
    regular: 3,
    dogs: 0,
    alphas: 0,
    roles: ['infected.nurse', 'infected.runner'],
  },
  {
    id: 'service-yard-stragglers',
    type: 'lone-pursuer',
    approach: 'side',
    offRoad: true,
    region: 'industrial-area',
    at: [834, -24],
    regular: 3,
    dogs: 0,
    alphas: 0,
    roles: ['infected.runner', 'infected.runner', 'infected.sprinter'],
  },
];
// Destructible fuel drums flank the convoy; damage and blast behavior use the shared hazard catalog.
export const cureConvoyBarrels: readonly Point[] = [
  [1238, 68],
  [1254, 70],
  [1265, 87],
];
export const cureConvoyCrates: readonly Point[] = [
  [1248, 73],
  [1261, 83],
];

export const cureMedkits = [
  { id: 'crash-road', at: [596, 0] as Point },
  { id: 'crash-approach', at: [698, 29] as Point },
  { id: 'field-approach', at: [734, 80] as Point },
  ...['police-medkit', 'industrial-medkit', 'military-medkit', 'research-medkit', 'corridor-medkit'].map(id => ({
    id,
    at: id === 'industrial-medkit' ? ([824, 80] as Point) : cure.anchors[id],
  })),
  { id: 'fringe-detour', at: [755, 76] as Point },
  { id: 'industrial-service', at: [857, -55] as Point },
  // A medical cache on the field crossing after the depot gives the courier
  // a recovery opportunity before the long industrial exit.
  { id: 'industrial-crossing', at: [864, -21] as Point },
  { id: 'military-motor-pool', at: [962, 110] as Point },
  // Recovery on either side of the exposed console, clear of the stair and tank outlets.
  { id: 'platform-first-aid', at: [1496, -25] as Point },
  { id: 'tank-first-aid', at: [1509, -23] as Point },
];

/** L10 story pickups; the placed objects are retained in the courier's rack and never respawn after collection.
 * PO 2026-11-19: the unarmed crash start takes the machete at the crash site (~6 m from the start, on the
 * river-exit path) instead of the axe, so it leads the list and the farmstead marker points back for it
 * until it is found. */
export const cureWeaponPickups = [
  // Keep the original saved pickup ID so checkpoints made before the move do not spawn a second machete.
  { id: 'barn-machete', action: 'weapon.machete', anchor: 'crash-machete', by: 'farmstead' },
  { id: 'farmhouse-rifle', action: 'weapon.hunting-rifle', anchor: 'farmhouse-rifle', by: 'farmstead' },
  { id: 'shed-molotov', action: 'weapon.molotov', anchor: 'shed-molotov', by: 'farmstead' },
  { id: 'workshop-nailgun', action: 'weapon.nail-gun', anchor: 'workshop-nailgun', by: 'farmstead' },
  { id: 'guard-tower-rifle', action: 'weapon.assault-rifle', anchor: 'guard-tower-rifle', by: 'restricted-zone' },
] as const;
/** A find she has walked this far east past (the route runs east) counts as passed: the objective ring moves on to the next
 * find and the guarantee (src/sim/missions/guaranteedWeapons.ts) hands it to her (PO 2026-12-17: the farmhouse rifle lies 20 m
 * off the road, she walked by it and lost it for the level). */
export const cureFindPassedM = 15;

/** Stable slots allow a full cap/blocked cell to defer individual members without losing or duplicating a group. */
export function cureEncounterSlots(group: CureEncounter) {
  const { at, regular } = group;
  const hunters = ['infected.sprinter', 'infected.firefighter', 'infected.armored', 'infected.runner'];
  const roles = [
    ...Array.from(
      { length: regular },
      (_, i) =>
        group.roles?.[i] ??
        (group.setPiece
          ? 'infected.runner'
          : i < (group.tough ?? 0)
            ? 'infected.firefighter'
            : group.region === 'crash-outskirts'
              ? 'infected.runner'
              : hunters[i % hunters.length]),
    ),
    ...Array<string>(group.dogs).fill('infected.dog'),
    ...Array<string>(group.alphas).fill('infected.alpha'),
  ];
  const indices = new Map<string, number>();
  return roles.map((archetype, i) => {
    const index = indices.get(archetype) ?? 0;
    indices.set(archetype, index + 1);
    // Each small finale wave approaches from three directions around the console.
    // Road arrivals scatter around their fixed authored anchors.
    const assault = group.assault === true,
      roadFight = group.region === 'crash-outskirts' || group.region === 'destroyed-corridor';
    const angle = assault
      ? [Math.PI, -Math.PI / 2, Math.PI / 2][i % 3]
      : group.setPiece === 'burning-convoy'
        ? [0, -Math.PI / 2, Math.PI / 2][i % 3]
        : i * 2.399963229728653;
    const fieldHorde = group.type === 'field-horde',
      stagedAmbush = group.id === 'farmhouse-defense';
    // The barn group stages on the field perimeter so the full crowd does not
    // collapse into a single close lane before a walking player can engage.
    // Each small finale wave approaches from three directions behind the arena's backdrop
    // cover ring (fan housing west, turbine hall south, filtration towers north). The old
    // 48–54 m ring made the announced cohort's own approach the whole ≤20 s first-attack
    // window: a courier who mounts the protected platform gun mows the cohort down at the
    // 8–10 m standoff before any windup starts (qa:threat WAVE_FIRST_ATTACK_OVER_20_SECONDS,
    // 63.4 s at 48 m). Staging at the cover ring's inner edge keeps the surround readable
    // while the arrivals spend their exposure closing the last metres instead of the empty
    // 20 metres outside it; director.safe still rejects any spot within 18 m of her.
    const radius = assault
      ? finale.holdRadius - 20 + (Math.floor(i / 3) % 4) * 2
      : group.setPiece === 'burning-convoy'
        ? 20 + Math.floor(i / 3) * 2
        : group.id === 'depot-alpha'
          ? 8 + (i % 5) * 2
          : fieldHorde || stagedAmbush
            ? 14 + (i % 5) * 3
            : roadFight
              ? 2 + (i % 5)
              : 5 + (i % 5) * 2;
    // The checkpoint-bearing patrols approach from the military road side.
    // A circle on the bearing sent bodies around both flanks and funnelled
    // a retreat into the full road groups. Staggered rows retain every slot
    // while leaving the northern verge open for an eastbound escape.
    const militaryPatrol = group.id.startsWith('military-zone-direct-');
    // Moving the industrial Alpha into the first cohort must retain its old
    // once-only slot, so a carried save cannot admit it a second time.
    const slotOwner = group.id === 'depot-workers' && archetype === 'infected.alpha' ? 'depot-alpha' : group.id;
    return {
      key: `${slotOwner}:${archetype}:${index}`,
      archetype,
      x: at[0] + (militaryPatrol ? ((i % 4) - 1.5) * 3 : dCos(angle) * radius),
      z: at[1] + (militaryPatrol ? -18 - Math.floor(i / 4) * 3 : dSin(angle) * radius),
    };
  });
}

/** Keep the opening surround. While the Mega is alive, reinforce with
 * one fighter from each approach and the dog. Use the original slot keys
 * for reservation, admission and saves, including retries within a wave. */
export function cureAssaultSlots(group: CureEncounter, wave: number, megaDead: boolean) {
  const slots = cureEncounterSlots(group);
  return wave && !megaDead ? slots.filter((slot, i) => i < 3 || slot.archetype === 'infected.dog') : slots;
}

/** Same bounded placement search for production and the Scene Lab encounter fixture. */
export function cureEncounterSpot(
  nav: NavGrid,
  slot: { x: number; z: number; archetype: string },
  eligible: (x: number, z: number) => boolean = () => true,
  attempts = 17,
) {
  const radius = infectedDef(slot.archetype).radius;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const angle = (attempt * Math.PI) / 4,
      distance = Math.ceil(attempt / 8) * 1.5;
    const at = { x: slot.x + dCos(angle) * distance, z: slot.z + dSin(angle) * distance };
    if (eligible(at.x, at.z) && nav.clear(at.x, at.z, radius)) return at;
  }
  return null;
}

/** Keep the whole body a metre clear of the authored paved lane, including bends and end caps. */
export function cureRoadsideSpot(roads: DistrictLayout['roads'], x: number, z: number): boolean {
  return roads.edges.every(edge =>
    edge.points.slice(1).every((b, i) => {
      const a = edge.points[i],
        dx = b[0] - a[0],
        dz = b[1] - a[1];
      const lengthSq = dx * dx + dz * dz;
      const t = lengthSq ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / lengthSq)) : 0;
      return dHypot(x - a[0] - t * dx, z - a[1] - t * dz) > edge.laneWidth / 2 + 1;
    }),
  );
}
