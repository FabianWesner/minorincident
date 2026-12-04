import { barricadeTraitsOf } from '../../../data/barricades';
import type { LevelViewHost } from '../../../render/levelView';
import { gateIsCurrent } from '../../../sim/missions/interaction';
import { isDoor } from '../../../sim/interact/Interactables';
import { LevelSixSubway } from '../LevelSixSubway';
import { l6Of } from '../access';

/** Publish the shelter's current service-gate prompt to the shared interaction renderer. */
export function presentServiceGate(host: LevelViewHost): void {
  const world = host.world, mission = world.systems.missions, player = world.entities.get(1);
  const interactions = host.interactions();
  if (world.level?.id !== 'L6' || !interactions) return;
  for (const entity of world.entities.iterate()) {
    const c = entity.interactable;
    if (!barricadeTraitsOf(entity.archetype).hunterTarget || !c) continue;
    const gate = mission?.state.l6?.gates.find(g => g.id === entity.id), closed = !!gate?.closedAt;
    const current = gateIsCurrent(mission, entity.id), count = entity.barricade?.props.length ?? 0;
    const purpose = closed ? (count >= 2 ? 'Tunnel blocked · keep moving' : 'Push glowing crates onto the line · E to brace')
      : gate && current ? l6Of(mission)?.gateStatus(entity.id) : undefined;
    const distance = player ? (entity.transform.x - player.transform.x) ** 2 + (entity.transform.z - player.transform.z) ** 2 : Infinity;
    const fallback = c.completed && isDoor(c.kind) ? `E / middle-click to ${c.open ? 'close' : 'open'}`
      : distance <= c.radius ** 2 ? c.instant ? 'Stand here · E / middle-click' : 'Stand here to interact' : 'Move into the ring';
    interactions.presentInteraction(entity.id, { prompt: {
      selectable: closed || current,
      stand: gate && !closed ? LevelSixSubway.gateWait(gate.x) : entity.transform,
      range: gate ? 1.7 : c.radius,
      label: 'Block the tunnel', caption: purpose || fallback,
      progress: closed ? Math.min(1, count / 2) : (gate?.hold ?? 0) / 60,
    } });
  }
}
