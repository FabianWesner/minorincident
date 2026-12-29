import type { LevelViewHost } from '../../../render/levelView';
import { LevelSixSubway } from '../LevelSixSubway';

/** Publish the shelter's current service-gate prompt to the shared interaction renderer. */
export function presentServiceGate(host: LevelViewHost): void {
  const world = host.world, mission = world.systems.missions;
  const interactions = host.interactions();
  if (!interactions) return;
  for (const entity of world.entities.iterate()) {
    if (entity.archetype !== 'l6.service-gate' || !entity.interactable) continue;
    const gate = mission?.state.l6?.gates.find(g => g.id === entity.id), closed = !!gate?.closedAt;
    // PO 12-16: an open gate closes itself once the group is through, so it offers no prompt (the HUD line explains
    // the wait). A shut gate keeps its brace prompt while it stands.
    if (!closed || !entity.barricade?.intact) {
      interactions.presentInteraction(entity.id, {
        prompt: { selectable: false, stand: entity.transform, range: 0, label: '', caption: '', progress: 0 },
      });
      continue;
    }
    const count = entity.barricade.props.length;
    const purpose = count >= 2 ? 'Tunnel blocked · keep moving' : 'Push glowing crates onto the line · E to brace';
    interactions.presentInteraction(entity.id, { prompt: {
      selectable: true,
      stand: LevelSixSubway.gateWait(entity.transform.x),
      range: 1.7,
      label: 'Brace the gate', caption: purpose,
      progress: Math.min(1, count / 2),
    } });
  }
}
