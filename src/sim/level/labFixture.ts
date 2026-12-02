import { levelPackages } from './levelRegistry';
import type { Tier } from '../../content/districts/types';
/** Defines the small scene-fixture port consumed by level-owned staging code without importing the browser lab. */
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
// Level packages augment their own scene configuration fields.
export interface LevelSceneSpec {
  layout?: { level?: string };
}
export interface LabFixtureActor {
  kind: string;
  at?: readonly number[];
  look?: { model?: string };
}
export interface LabFixtureSpec extends LevelSceneSpec {
  actors?: LabFixtureActor[];
}
export interface LabFixtureHost {
  vehicles: Map<string, number>;
  teleport(entity: EntitySnapshot, position: { x: number; z: number }): void;
  registerActor(id: string, entity: EntitySnapshot, definition?: { kind: 'pedestrian' | 'infected'; archetype?: string }): void;
}
export type LabFixture = (world: SimWorld, spec: LabFixtureSpec, host: LabFixtureHost) => void;

/** Authoring choices for a synthetic scene crop, contributed by the owning packages. */
export interface LabLayoutRules {
  compositionId: string;
  authoredStart: boolean;
  fullColliders: boolean;
  sourceLights: boolean;
  allAnchors: boolean;
  preserveLights: boolean;
  protectedLights: { assetId: string; id: string; offAt: Tier; railJoints: boolean }[];
  roomDistricts: string[];
}
declare module './level' {
  interface LevelPackageViews {
    readonly lab?: { layout(spec: LevelSceneSpec): Partial<LabLayoutRules> };
  }
}
export function sceneLayoutRules(spec: LevelSceneSpec): LabLayoutRules {
  const rules: LabLayoutRules = {
    compositionId: 'scene-lab',
    authoredStart: false,
    fullColliders: false,
    sourceLights: false,
    allAnchors: false,
    preserveLights: false,
    protectedLights: [],
    roomDistricts: [],
  };
  for (const pkg of levelPackages()) {
    const own = pkg.lab?.layout(spec);
    if (!own) continue;
    if (own.compositionId) rules.compositionId = own.compositionId;
    rules.authoredStart ||= !!own.authoredStart;
    rules.fullColliders ||= !!own.fullColliders;
    rules.sourceLights ||= !!own.sourceLights;
    rules.allAnchors ||= !!own.allAnchors;
    rules.preserveLights ||= !!own.preserveLights;
    rules.protectedLights.push(...(own.protectedLights ?? []));
    rules.roomDistricts.push(...(own.roomDistricts ?? []));
  }
  return rules;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface LevelVehicleSpec {}
