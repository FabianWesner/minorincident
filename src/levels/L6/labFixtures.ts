/** Owns the level's authored Scene Lab staging through its production mission and ordinary world services. */
import type { SimWorld } from '../../sim/root/SimWorld';
import type { LabFixtureSpec } from '../../sim/level/labFixture';
import { applyCampaign } from '../../sim/progression/apply';
import { preset } from '../../sim/progression/Campaign';
import { resolveCampaignMission } from '../../sim/missions/campaignMission';
export function setupFixture(world: SimWorld, spec: LabFixtureSpec): void {
  const player = world.entities.get(1)!;
  const courier = spec.actors?.find(a => a.kind === 'courier');
  if (spec.l6Subway) {
    // The courier's look.model picks the survivor (as cureProgression does): the L6 preset alone always loaded the heroine.
    const l6 = preset('L6-default'),
      l6Model = spec.actors?.find(actor => actor.kind === 'courier')?.look?.model;
    if (l6Model === 'male' || l6Model === 'female') l6.character = l6Model;
    world.scenario = 'L6';
    applyCampaign(world, l6);
    const mission = world.loadMission(resolveCampaignMission('L6', world.systems.districts!));
    mission.begin();
    if (spec.l6Subway !== 'pickup') {
      const lamp = world.entities.values().find(e => e.archetype === 'pickup.headlamp')!;
      lamp.interactable!.completed = true;
      Object.assign(player.transform, lamp.transform);
      world.physics.playerBody!.setTranslation(player.transform, true);
      world.update();
      world.update();
    }
    // PO 10-20 #64/#65 fixtures: 'retreat' starts the group walking from the shelter; 'hatch' also closes the north hatch at x162 (door 6).
    if (spec.l6Subway === 'retreat' || spec.l6Subway === 'hatch') {
      mission.completeObjective('shelter');
      mission.completeObjective('stop');
    }
    if (spec.l6Subway === 'hatch') {
      const entry = mission.state.l6!.entries!.find(e => e.door === 6)!;
      world.entities.get(entry.switchId!)!.interactable!.completed = true;
    }
    if (spec.l6Subway === 'gate' || spec.l6Subway === 'entry') {
      mission.completeObjective('shelter');
      mission.completeObjective('stop');
      for (const [index, r] of mission.state.l6!.survivors.entries()) {
        const e = world.entities.get(r.id)!;
        // Admit the fixture through the same solids authority as other scene
        // teleports. Direct transform writes are rejected on the next tick and
        // send part of the cast back behind the gate, correctly blocking it.
        if (!world.solids.relocate(e, { x: 99 + index * 1.1, y: 1.3, z: 15 }, 'scene.l6-gate', 1.5))
          throw new Error(`Cannot stage L6 gate survivor ${r.key}`);
      }
      // Hold the column at the gate being demonstrated until the courier closes it.
      // A leader already at 105 guides to the next gate, hiding this gate's panel.
      mission.state.l6!.leaderX = spec.l6Subway === 'gate' ? 89 : 105;
      mission.state.l6!.leaderZ = 15;
    }
    if (courier?.at) {
      Object.assign(player.transform, { x: courier.at[0], y: 1.3, z: courier.at[1] });
      world.physics.playerBody!.setTranslation(player.transform, true);
      world.spatial.set(1, player.transform.x, player.transform.z);
    }
    // Frame zero must show guidance for the staged column, rather than the shelter state before relocation.
    if (spec.l6Subway === 'gate') world.update();
  }
}
declare module '../../sim/level/labFixture' {
  interface LevelSceneSpec {
    /** Production L6 shelter and gate with the collected equipment. */
    l6Subway?: 'pickup' | 'lamp' | 'gate' | 'entry' | 'hatch' | 'retreat';
  }
}
