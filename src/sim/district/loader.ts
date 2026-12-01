import { barricadeScenarios } from '../../../tests/fixtures/scenarios/barricades';
import { blastScenarios } from '../../../tests/fixtures/scenarios/blasts';
import { npcScenarios } from '../../../tests/fixtures/scenarios/npc';
import { performanceScenarios } from '../../../tests/fixtures/scenarios/performance';
import { infectedScenarios } from '../../../tests/fixtures/scenarios/infected';
import { driveCourse } from '../../../tests/fixtures/scenarios/drive-course';
import { vfxScenarios } from '../../../tests/fixtures/scenarios/vfx';
import { combatArena } from '../../../tests/fixtures/scenarios/combat-arena';
import { survivorScenarios } from '../../../tests/fixtures/scenarios/survivor';
import { lookdev } from '../../../tests/fixtures/scenarios/lookdev';
import { empty } from '../../../tests/fixtures/scenarios/empty';
import { interactYard } from '../../../tests/fixtures/scenarios/interact-yard';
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
  survivor?: boolean;
  combat?: boolean;
  infected?: boolean;
  npcs?: { ambient?: number; companion?: boolean; level?: number; tier?: 'high' | 'low' };
  physicsProps?: { assetId: string; x: number; z: number; yaw?: number }[];
  barricadeSlots?: import('../interact/Barricades').BarricadeSlot[];
  navigationClearance?: number;
  navigation?: import('../ai/DistrictNavigation').NavDistrict[];
  perches?: { x: number; z: number; y: number }[];
  walls?: {
    playerHalfX?: number;
    playerHalfZ?: number;
    navBlocker?: boolean;
    navOnly?: boolean;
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
export function loadScenarioDefinition(name: string): ScenarioDefinition {
  const definition =
    name === 'weather-lab' || name === 'storm-street'
      ? { ...combatArena, name }
      : name === 'drive-course'
        ? driveCourse
        : name === 'interact-yard'
          ? interactYard
          : name === 'mission-sandbox'
            ? { ...combatArena, name }
            : name === 'combat-arena'
              ? combatArena
              : name === 'empty'
                ? empty
                : name === 'lookdev' && (typeof __QA_HOOKS__ === 'undefined' || __QA_HOOKS__)
                  ? lookdev
                  : (barricadeScenarios[name] ??
                    blastScenarios[name] ??
                    performanceScenarios[name] ??
                    npcScenarios[name] ??
                    survivorScenarios[name] ??
                    infectedScenarios[name] ??
                    vfxScenarios[name] ??
                    null);
  if (!definition) throw new Error(`Unknown scenario: ${name}`);
  if (definition.ground.width <= 0 || definition.ground.depth <= 0 || !Object.values(definition.player).every(Number.isFinite))
    throw new Error(`Invalid ${name} scenario`);
  return structuredClone(definition);
}
