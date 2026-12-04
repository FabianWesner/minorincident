import { setupLabAlly } from './labAlly';
import type { LevelSceneSpec, LabLayoutRules } from '../../sim/level/labFixture';
import { setupFixture, setupArmyBoom } from './labFixtures';
/** Exposes the authored geometry and controllers needed by Scene Lab through the level package. */
import { ArmyCheckpointBoom } from './ArmyCheckpointBoom';
import { l3Anchors } from './data';
import { l3BaseCollision } from './collision';
export const labTools = {
  'fixture-army-boom': setupArmyBoom,
  'scene-ally': setupLabAlly,
  'fixture-rendezvous': setupFixture,
  'army-boom': ArmyCheckpointBoom,
  'collapse-anchors': l3Anchors,
  'collapse-collision': l3BaseCollision,
};
declare module '../../sim/level/levelTools' {
  interface LevelTools {
    'fixture-army-boom': typeof setupArmyBoom;
    'fixture-rendezvous': typeof setupFixture;

    'army-boom': typeof ArmyCheckpointBoom;
    'collapse-anchors': typeof l3Anchors;
    'collapse-collision': typeof l3BaseCollision;
  }
}

export const labLayout = (spec: LevelSceneSpec): Partial<LabLayoutRules> => ({
  fullColliders: !!spec.l3Rendezvous,
  allAnchors: !!spec.l3Rendezvous,
  protectedLights: [{ assetId: 'kit.highway-onramp', id: 'l3-highway', offAt: 6, railJoints: true }],
});
