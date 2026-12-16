import { dCos, dSin, dHypot } from '../../../core/deterministicMath';

/** L8 encounter tuning in metres, HP and fixed ticks. Animal HP is authored
 * separately from ordinary infected; Damage.ts gives recovery windows extra
 * damage and limits allied damage. Entries sit on connected public paths. */
export const l8BossArenas = [
  {
    id: 'flamingo',
    name: 'Flamingo flock',
    count: 8,
    hp: 170,
    centre: { x: 0, z: -32 },
    entry: { x: 0, z: -18 },
    radius: 14,
    counter: 'Step out of the red lanes. Use the barriers and fire as the birds land.',
  },
  {
    id: 'lion',
    name: 'Lion and lioness',
    count: 2,
    hp: 1000,
    // PO UAT 2026-12-12 ("Lions need more health, fight was too easy. 4x for the male and 3x for the female.").
    // Orchestrator decision 2026-12-15 (g-l8-lions): 2x/1.5x. The PO's full arena reset on retry ("both should be fully
    // reactivated") makes every retry a fresh fight; 4x/3x was set while retries kept the wounds (skilled bot: 11-12 deaths,
    // no clear in 5 min at 4x/3x; 1-2 deaths at 2x/1.5x).
    hpByAnimal: { 'infected.lion': 2000, 'infected.lioness': 1500 },
    centre: { x: -60, z: -32 },
    entry: { x: -46, z: -32 },
    radius: 14,
    counter: 'Face the roar. Watch the other lion circle behind you, dodge the pounce, then fire while it recovers.',
  },
  {
    id: 'monkey',
    name: 'Monkey pack',
    count: 7,
    // g-l8-uat (PO UAT 5, "monkeys are far too simple"; the scripted fight lasted 9 s with no hit on her): 80 -> 260.
    hp: 260,
    centre: { x: -6, z: 20 },
    entry: { x: -20, z: 20 },
    radius: 12,
    counter: 'Use the doorway to stop the pack surrounding you. Melee shakes off a grab.',
  },
  {
    id: 'zebra',
    name: 'Zebra herd',
    count: 4,
    hp: 2000,
    centre: { x: 60, z: 32 },
    entry: { x: 46, z: 32 },
    radius: 14,
    counter: 'Leave the dust lane. The fence turns the herd; punish the stragglers before the rear kick.',
  },
  {
    id: 'gorilla',
    name: 'Gorilla',
    count: 1,
    hp: 1200,
    // PO UAT 2026-12-12 ("Make the gorilly 25% faster, maybe that makes it a bit harder."): every walk of the gorilla.
    moveSpeed: 1.25,
    centre: { x: 60, z: -32 },
    entry: { x: 60, z: -18 },
    radius: 14,
    counter: 'Interrupt the chest beat. Dodge the throw and shockwave; punish after the slam or bluff.',
  },
  {
    id: 'elephant',
    name: 'Elephant',
    count: 1,
    hp: 12000,
    centre: { x: 96, z: 64 },
    entry: { x: 96, z: 39 },
    radius: 14,
    counter: 'Lure his charge into the truck or perimeter wall: each impact dazes him. Leave the stomp ring and fire while he reels.',
  },
] as const;
export type L8BossId = (typeof l8BossArenas)[number]['id'];
export type L8BossDef = (typeof l8BossArenas)[number];

/** Health of one turned arena animal: a per-animal value where the PO set one, else the arena's authored HP. */
export function l8AnimalHp(def: L8BossDef, archetype: string | undefined): number {
  const byAnimal = 'hpByAnimal' in def ? (def.hpByAnimal as Record<string, number>) : undefined;
  return byAnimal?.[archetype ?? ''] ?? def.hp;
}
/** Walk-speed factor of an arena's animals (1 unless the PO asked for a faster animal). */
export function l8MoveSpeed(def: L8BossDef): number {
  return 'moveSpeed' in def ? def.moveSpeed : 1;
}

/** PO UAT 2026-12-12 ("they should attack as soon as they get aware of me (like any regular Zombie)"): the arena animals
 * notice the courier the way ordinary infected do, not only once she stands in their enclosure. Sight is the shared
 * infected vision (`seesPlayer`: 14 m, 110 degree cone, cover and smoke); `shotHearingM` matches the zoo's shot answer
 * (shotResponse.ts); a hit by her is always noticed. `memoryTicks`: how long a hit keeps an animal aware; `lookEveryTicks`:
 * the sight/hearing check cadence (the shared look-around also runs at 0.25 s). */
export const l8AnimalAwareness = { shotHearingM: 30, memoryTicks: 300, lookEveryTicks: 15 } as const;

/** PO UAT 9: share of the elephant's health one lured wall/truck impact takes (was: the third impact killed him). */
export const l8ElephantImpactShare = 0.1;

/** PO UAT 6: the zebra herd's stampede staging lines run 2.5 m inside the paddock fences (side 1: south fence, -1: north).
 * They were 2 m outside the fences (z 16 / 48), so a herd that could not reach its line charged from wherever it stood. */
export function zebraLaneZ(side: 1 | -1): number {
  const zone = l8Route.find(r => r.id === 'zebra')!.zone;
  return side === 1 ? zone.z0 + 2.5 : zone.z1 - 2.5;
}

/** The service yard has two public approaches. Its keeper gates hold the
 * vehicle route until the five enclosure fights are cleared. */
/** Close unused public-road branches while keeping the one-way zoo loop connected. */
export const l8PathWalls = [
  // Cap the primate approach where its outer fence meets the pen wall.
  { x: -24, z: 32, halfX: 4.5, halfZ: 0.25 },
  { x: -63.1, z: 0, halfX: 0.25, halfZ: 12 },
] as const;
export const l8YardWalls = [
  { x: 84, z: 51, halfX: 0.25, halfZ: 5 },
  { x: 84, z: 77, halfX: 0.25, halfZ: 13 },
  { x: 88, z: 46, halfX: 4, halfZ: 0.25 },
  { x: 108, z: 46, halfX: 8, halfZ: 0.25 },
] as const;
export const l8YardGates = [
  { x: 84, z: 60, halfX: 0.25, halfZ: 4 },
  { x: 96, z: 46, halfX: 4, halfZ: 0.25 },
] as const;

/** The elephant's drive-out gate (the east wall opening); every other gate is part of the route below. */
export const l8EncounterGates = {
  elephant: { x: 116, z: 80, halfX: 0.25, halfZ: 8 },
  elephantEntry: { x: 96, z: 39, halfX: 5, halfZ: 0.25 },
  elephantExit: { x: 96, z: 67, halfX: 5, halfZ: 0.25 },
} as const;

/** r33-l8route (PO UAT 11-10: "The L8 needs a clear path the user has to move"). The zoo is one line of six cells. Every enclosure is the only door between two cells:
 * in by `entry` (closes behind the group when the fight starts), out by `exit` (opens when the arena clears). Hedge lines and fixed army barricades in
 * layouts/D-ZOO close every other way (docs/reports/r33-l8route). `zone` is the enclosure interior inset 1 m: the courier inside it starts the fight. */
export interface L8Box {
  x: number;
  z: number;
  halfX: number;
  halfZ: number;
}
export interface L8RouteStage {
  id: L8BossId;
  zone: { x0: number; z0: number; x1: number; z1: number };
  entry: L8Box | null;
  exit: L8Box | null;
  /** Marker nodes of the leg that leads to this arena, in walking order (r39-markers: the last one is 4-5 m INSIDE its entry gate and zone, where the fight starts; r38-vqa had them 4 m outside, so a marker-follower stood in the ring for 3.5 min). */
  nodes: readonly { x: number; z: number }[];
  text: string;
  clearedLine: string;
  /** r42-arenas: the fight starts only once the courier stands this far (m) inside the entry gate, so she cannot open it and shoot from the doorway. */
  depth?: number;
}
export const l8Route: readonly L8RouteStage[] = [
  {
    id: 'flamingo',
    zone: { x0: -14, z0: -46, x1: 14, z1: -18 },
    entry: { x: 0, z: -18, halfX: 3, halfZ: 0.25 },
    exit: { x: -14, z: -32, halfX: 0.25, halfZ: 3 },
    nodes: [
      { x: 0, z: -9 },
      { x: 0, z: -22 },
    ],
    text: 'Enter the flamingo pond',
    clearedLine: 'L8.route-flamingo',
  },
  {
    id: 'lion',
    zone: { x0: -74, z0: -46, x1: -46, z1: -18 },
    entry: { x: -46, z: -32, halfX: 0.25, halfZ: 3 },
    exit: { x: -60, z: -18, halfX: 3, halfZ: 0.25 },
    nodes: [
      { x: -22, z: -32 },
      { x: -50, z: -32 },
    ],
    text: 'Enter the lion habitat',
    clearedLine: 'L8.route-lion',
  },
  {
    id: 'monkey',
    zone: { x0: -20, z0: 6, x1: 8, z1: 34 },
    entry: { x: -20, z: 20, halfX: 0.25, halfZ: 3 },
    exit: { x: 8, z: 20, halfX: 0.25, halfZ: 3 },
    nodes: [
      { x: -55, z: -12 },
      { x: -24, z: 0 },
      { x: -24, z: 16 },
      { x: -16, z: 20 },
    ],
    text: 'Enter the primate yard',
    clearedLine: 'L8.route-monkey',
  },
  {
    id: 'zebra',
    zone: { x0: 46, z0: 18, x1: 74, z1: 46 },
    entry: { x: 46, z: 32, halfX: 0.25, halfZ: 3 },
    exit: { x: 60, z: 18, halfX: 3, halfZ: 0.25 },
    nodes: [
      { x: 24, z: 20 },
      { x: 27.1, z: 30 },
      { x: 50, z: 32 },
    ],
    text: 'Enter the zebra paddock',
    clearedLine: 'L8.route-zebra',
  },
  {
    id: 'gorilla',
    zone: { x0: 46, z0: -46, x1: 74, z1: -18 },
    entry: { x: 60, z: -18, halfX: 3, halfZ: 0.25 },
    exit: { x: 74, z: -32, halfX: 0.25, halfZ: 3 },
    nodes: [
      { x: 60, z: 12 },
      { x: 60, z: 0 },
      { x: 60, z: -22 },
    ],
    text: 'Enter the gorilla house',
    clearedLine: 'L8.route-gorilla',
    depth: 7,
  },
  {
    id: 'elephant',
    zone: { x0: 82, z0: 39, x1: 110, z1: 67 },
    entry: null,
    exit: null,
    nodes: [
      { x: 82, z: -32 },
      { x: 96, z: -30 },
      { x: 96, z: 40 },
      { x: 96, z: 43 },
    ],
    text: 'Enter the elephant yard',
    clearedLine: 'L8.route-elephant',
  },
];
/** Enclosure footprints (habitat plus its fence line) in world metres: layout dressing and the threat audit's sealed-pen proof. */
/** The dead tree the primate-house monkeys climb (they face it while up). */
export const primateClimbTree = { x: -16, z: 27 } as const;
/** Where a primate roof harasser lands when it drops off the roof to attack (its only way down). */
export const monkeyRoofDrop = { x: -6, y: 0.7, z: 14 } as const;
/** The pack leader's climb when it is shut outside its pen at phase two: up the antechamber wall (its top clears the pen
 * fences, solid to y 3.2 at body centre), across onto the primate house roof, then down at `monkeyRoofDrop`. A straight leap
 * from the antechamber floor passed through the fences (g-l8-campaign review, arc sampled against the solids). */
export const monkeyLeaderWall = { x: -21.9, y: 3.6, z: 14 } as const;
export const monkeyLeaderRoof = { x: -12, y: 4.8, z: 14 } as const;
export const l8EnclosureFootprints = [
  { id: 'lion', x0: -82, z0: -54, x1: -38, z1: -10 },
  { id: 'flamingo', x0: -16, z0: -54, x1: 16, z1: -10 },
  { id: 'zebra', x0: 38, z0: 10, x1: 82, z1: 54 },
  { id: 'gorilla', x0: 38, z0: -54, x1: 82, z1: -10 },
  { id: 'monkey', x0: -22, z0: 4, x1: 10, z1: 36 },
  { id: 'elephant', x0: -82, z0: 10, x1: -38, z1: 54 },
  { id: 'elephant-arena', x0: 82, z0: 39, x1: 110, z1: 67 },
] as const;
/** The plaza's three doors shut once the group stands inside the plaza cell after the breach hold. */
export const l8PlazaGates = {
  w: { x: -14, z: 0, halfX: 0.25, halfZ: 3 },
  e: { x: 14, z: 0, halfX: 0.25, halfZ: 3 },
  s: { x: 24, z: 12, halfX: 2.5, halfZ: 0.25 },
} as const;
/** Unused road branches stay open for the tour and outbreak, then seal the visitor route. */
export const l8ConnectorGates = [
  // Close the unused southbound arm of the zebra-approach junction.
  { x: 60, z: 67.1, halfX: 4.5, halfZ: 0.25 },
  { x: 20.9, z: 64, halfX: 0.25, halfZ: 3.2 },
  { x: 63.1, z: 64, halfX: 0.25, halfZ: 3.2 },
] as const;
/** The plaza cell: the group must be inside it for the gates to shut. */
export const l8PlazaCell = { x0: -13, z0: -11, x1: 13, z1: 7 } as const;
/** When the plaza doors may shut with members still outside (seconds after the breach hold). PO UAT 1 ("The gate closed
 * and divided my group....", tick 6062: ~12 soldiers and civilians shut outside the east door): the 75 s straggler timeout
 * also fired on members walking up to the door. A member within `arrivingM` of the cell keeps the doors open until
 * `capS`; only one farther away (stuck) is left to rejoin later after `stragglerS`. */
export const l8PlazaSeal = { stragglerS: 75, arrivingM: 15, capS: 150 } as const;

export interface L8GateContext {
  arenas: readonly { id: L8BossId; phase: number; armed?: boolean; shut?: boolean }[];
  sealed: boolean;
  followers?: readonly { x: number; z: number }[];
}
/** How far outside a cleared pen's entry a group member still counts as on its way through (the primate antechamber). */
const l8EntryStragglerM = 12;
/** g-l8-campaign (campaign seed 1: the zebra gate armed while survivors still stood at the primate door; the primate entry
 * shut on them for the rest of the level): a group member outside a pen within 12 m of its entry is still on its way in. */
function behindEntry(stage: (typeof l8Route)[number], followers: L8GateContext['followers']): boolean {
  const entry = stage.entry;
  return !!entry && !!followers?.some(f => !inRect(f, stage.zone) && dHypot(f.x - entry.x, f.z - entry.z) <= l8EntryStragglerM);
}
/** One rule for the sim barriers and the drawn fences: `<id>.entry`, `<id>.exit` or `plaza.<w|e|s>`. */
export function l8GateClosed(key: string, ctx: L8GateContext): boolean {
  const pond = ctx.arenas.find(a => a.id === 'flamingo');
  const pondActive = !!pond && pond.phase > 0 && pond.phase < 3;
  if (key === 'path.0') return !pondActive;
  if (key.startsWith('plaza.') || key.startsWith('connector.')) return ctx.sealed;
  const [id, side] = key.split('.') as [L8BossId, 'entry' | 'exit'];
  const index = ctx.arenas.findIndex(a => a.id === id),
    arena = ctx.arenas[index];
  if (!arena) return true;
  const stage = l8Route.find(route => route.id === id)!;
  // PO 2026-12-16 ("you close the door when I enter the arena. That's not needed, just keep the door open and even the
  // soldiers can join"): an entry no longer shuts behind the courier during its fight; it opens with the route and only
  // latches once the cleared pen lies behind the party.
  if (side === 'entry')
    return (
      (index > 0 && ctx.arenas[index - 1].phase !== 3) ||
      // Once the party has entered the next enclosure and its entry gate is armed, seal the cleared pen on both ends. The
      // return door stays open until then, and while a member still waits outside it (g-l8-campaign); it latches with the
      // exit (`shut`), which only shuts once nobody is inside, at its exit or behind its entry.
      (arena.phase === 3 &&
        (!!arena.shut || (!behindEntry(stage, ctx.followers) && (!!ctx.arenas[index + 1]?.armed || ctx.arenas[index + 1]?.phase === 3))))
    );
  // Keep a completed section's exit open until the whole party is through the next entry gate. Once shut it stays shut: the
  // pen has no other way out, so somebody passing its gate must not lead the group back in.
  if (arena.shut) return true;
  const next = ctx.arenas[index + 1];
  if (arena.phase === 3 && next?.phase && (next.phase === 3 || next.armed)) {
    const exit = stage.exit;
    const straggler =
      behindEntry(stage, ctx.followers) ||
      ctx.followers?.some(
        f => inRect(f, stage.zone) || (!!exit && Math.abs(f.x - exit.x) <= exit.halfX + 2 && Math.abs(f.z - exit.z) <= exit.halfZ + 2),
      );
    if (!straggler) return true;
  }
  // The pond exit stays open during the opening alarm; it shuts with the plaza.
  if (id === 'flamingo') return ctx.sealed && arena.phase === 0;
  return arena.phase !== 3;
}
export const inRect = (p: { x: number; z: number }, r: { x0: number; z0: number; x1: number; z1: number }) =>
  p.x >= r.x0 && p.x <= r.x1 && p.z >= r.z0 && p.z <= r.z1;

/** Stable rim pads for the fixed authored flock. */
export const l8FlamingoLandingCount = 26;
export function l8FlamingoLanding(slot: number): { x: number; z: number } {
  const angle = (slot * Math.PI * 2) / l8FlamingoLandingCount;
  return { x: dCos(angle) * 11, z: -32 + dSin(angle) * 11 };
}
