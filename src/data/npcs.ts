/** E08 balance: all durations are fixed 60 Hz ticks; sampling uses the npc RNG stream. */
export const npcs = {
  grabTicks: 90,
  staggerTicks: [60, 120],
  downTicks: [240, 480],
  petDownTicks: [120, 240],
  risingTicks: 72,
  eyesTicks: 120,
  petInfectionChance: 0.45,
  panicRadius: 12,
  routineSpeed: 1.5,
  fleeSpeed: 4.8,
  density: [60, 40, 24, 12, 6, 3],
  caps: [15, 40, 60, 80, 150, 200],
  turnChainLimit: [8, 20, 30, 40, 80, 100],
  reviveTicks: 120,
  downedTicks: 1200,
  corgiRecoveryTicks: 600,
} as const;
/** One row of the campaign's civilian tables: ambient density, the director's living-infected cap, the turn-chain limit, and
 *  whether the courier's cars may hit ambient traffic. A level package passes its row (`LevelRules.world.npcTable`). */
export interface NpcTable {
  readonly density: number;
  readonly cap: number;
  readonly turnChainLimit: number;
  readonly carsHitTraffic: boolean;
}
/** Row `row` (1..6) of the civilian tables; later rows are denser outbreaks with fewer people. */
export function npcTable(row: number): NpcTable {
  if (!Number.isInteger(row) || row < 1 || row > 6) throw new RangeError('Invalid NPC level');
  return {
    density: npcs.density[row - 1],
    cap: npcs.caps[row - 1],
    turnChainLimit: npcs.turnChainLimit[row - 1],
    carsHitTraffic: row >= 3,
  };
}
export const civilianRoles = [
  { role: 'jogger', routine: 'jog', variant: 'inf.jogger', color: '#3178ac' },
  { role: 'cashier', routine: 'shop', variant: 'inf.cashier', color: '#e5d9b9' },
  { role: 'bbq-dad', routine: 'walk-dog', variant: 'inf.bbq-dad', color: '#a86645' },
  { role: 'suburban-mom', routine: 'bus-stop', variant: 'inf.suburban-mom', color: '#79865b' },
  { role: 'delivery-driver', routine: 'carry-belongings', variant: 'inf.delivery-driver', color: '#d4ad32' },
  { role: 'bathrobe-neighbor', routine: 'chat', variant: 'inf.bathrobe-neighbor', color: '#ac7a91' },
] as const;
/**
 * Town pedestrian looks (specs/epic-19 section 5.1, every level with a civilian crowd). Shirt tints combine with the five civilian silhouettes so that no two
 * neighbours share a model+tint pair; hand props drop on startle or bite, accessories stay through infection (5.7).
 */
export const pedestrianLooks = {
  models: ['npc.civilian-man-a', 'npc.civilian-man-b', 'npc.civilian-woman-a', 'npc.civilian-woman-b', 'npc.civilian-elderly'],
  shirts: [
    '#3178ac',
    '#e5d9b9',
    '#a86645',
    '#79865b',
    '#d4ad32',
    '#ac7a91',
    '#c4473d',
    '#f2efe4',
    '#6d5aa8',
    '#e08a3c',
    '#2f4858',
    '#e07fa0',
  ],
  accessories: ['none', 'cap', 'glasses', 'backpack', 'scarf'],
  handProps: ['coffee', 'bag', 'phone', 'cane', 'watering-can'],
  /** Refuge or edge counts as reached within this radius (escaped). */
  refugeReachM: 1.2,
  /** Seconds spent knocking/fumbling at a refuge door (houses, shops) before being let in; edges are instant. */
  doorOpenS: 2.5,
  /** Bite reach of an infected that is not already holding someone. */
  grabReachM: 1.0,
  /** A grabbing infected farther than this from its victim has been knocked away (rescue). */
  grabBreakM: 1.8,
  /** Share of non-elderly, non-jogger adults that rise athletic ("young adults"). */
  athleticShare: 0.25,
  /** The elderly model: frail speed tier, walks at `walkFactor` of the civilian pace (`routineMs` on morning routines, others 1.25 m/s)
   * and stays in only `share` of the crowd's model rolls. */
  frail: { model: 'npc.civilian-elderly', walkFactor: 0.7, routineMs: 0.85, share: 0.5 },
} as const;
/** The courier's own corgi (the companion entity). */
export const corgiArchetype = 'char.corgi';
/** Escorts that follow as a child (the brother, as a scripted NPC or a spawned escort). */
export const childEscortArchetypes: ReadonlySet<string> = new Set(['npc.brother', 'escort.brother']);
/** The elderly pedestrian look (pedestrianLooks.frail). */
export const frailLook = (model: string | undefined): boolean => model === pedestrianLooks.frail.model;

/** Every second resident of these looks is drawn as another person of the same build and height (view only: the simulation keeps one model). */
export const pedestrianTwins: Readonly<Record<string, string>> = {
  'npc.civilian-man-a': 'npc.civilian-adult-m',
  'npc.civilian-woman-a': 'npc.civilian-adult-f',
};
/** Every body the view may draw for a pedestrian look. */
export const pedestrianBodies: readonly string[] = [...pedestrianLooks.models, ...Object.values(pedestrianTwins)];
/** Civilian crowd models prepared at every town load. Shared with transition prefetch. */
export const coreCivilianModels = [
  'npc.lab-tech-a',
  'npc.lab-tech-b',
  'npc.lab-guard',
  ...pedestrianBodies,
  'npc.depot-clerk',
  'npc.firefighter-alive',
  'npc.police-officer',
  'npc.national-guard',
];
/** Neutral serialized tags for shared civilian schedules; districts may supply their own authored label set. */
export const civilianRoutineLabels = {
  walk: 'civ/walk',
  look: 'civ/look',
  chat: 'civ/chat',
  seat: 'civ/seat',
  flowers: 'civ/flowers',
  haven: 'civ/haven',
} as const;
