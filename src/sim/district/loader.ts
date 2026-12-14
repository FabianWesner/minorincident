import type { DeviceKind, DeviceOptions } from '../interact/Interactables';
import type { HazardKind, DestructibleKind, HazardOptions } from '../interact/Hazards';
import type { PickupKind } from '../interact/Pickups';
/** Authored E11 placements; shared by scenarios and district gameplay overrides. */
export interface InteractionPlacements {
  devices?: { kind: DeviceKind; position: { x: number; z: number }; options?: DeviceOptions }[];
  hazards?: { kind: HazardKind | DestructibleKind; position: { x: number; z: number }; options?: HazardOptions }[];
  pickups?: { kind: PickupKind; position: { x: number; z: number }; item?: string }[];
}

/** E01 data contract. Real campaign levels and progression arrive in E10/E12/E13. */
export interface ScenarioDefinition extends InteractionPlacements {
  name: string;
  weatherTimeline?: readonly import('../../data/weather').WeatherKey[];
  survivor?: boolean;
  combat?: boolean;
  infected?: boolean;
  npcs?: { ambient?: number; companion?: boolean; level?: number };
  physicsProps?: { assetId: string; x: number; z: number; yaw?: number }[];
  barricadeSlots?: import('../interact/Barricades').BarricadeSlot[];
  navigationClearance?: number;
  navigation?: import('../nav/DistrictNavigation').NavDistrict[];
  walls?: {
    playerHalfX?: number;
    playerHalfZ?: number;
    navBlocker?: boolean;
    navOnly?: boolean;
    /** A live route blocker with no exact contact: its owner is a body the solid registry already holds others off. */
    routeOnly?: boolean;
    navFootprint?: { x: number; z: number; halfX: number; halfZ: number; yaw: number };
    x: number;
    y: number;
    z: number;
    halfX: number;
    halfY: number;
    halfZ: number;
  }[];
  ground: { width: number; depth: number; center?: { x: number; z: number } };
  player: { x: number; y: number; z: number };
}
/** The two scenarios the shipped game loads: the title backdrop / campaign base (`survivor`) and the bare test plane (`empty`). */
const survivor: ScenarioDefinition = {
  name: 'survivor',
  survivor: true,
  ground: { width: 100, depth: 100 },
  player: { x: 0, y: 0.705, z: 0 },
};
const empty: ScenarioDefinition = { name: 'empty', ground: { width: 100, depth: 100 }, player: { x: 0, y: 2, z: 0 } };
/** Named scenario definitions. QA arenas (Scene Lab, perf probes, test fixtures) register here from src/debug/scenarios, which
 * only QA builds, tests and headless tools import; the public game knows only the built-in two. */
const scenarios = new Map<string, ScenarioDefinition>([
  ['survivor', survivor],
  ['empty', empty],
]);

export function registerScenarios(definitions: Record<string, ScenarioDefinition>): void {
  for (const [name, definition] of Object.entries(definitions)) scenarios.set(name, definition);
}

export function loadScenarioDefinition(name: string): ScenarioDefinition {
  const definition = scenarios.get(name);
  if (!definition) throw new Error(`Unknown scenario: ${name}`);
  if (definition.ground.width <= 0 || definition.ground.depth <= 0 || !Object.values(definition.player).every(Number.isFinite))
    throw new Error(`Invalid ${name} scenario`);
  return structuredClone(definition);
}
