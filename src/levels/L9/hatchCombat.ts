/** The crossing owns exposed hatch fire and its crash input holds. Combat still resolves the ordinary carried arsenal;
 * these listeners supply its input and aim at their fixed preparation points. */
import type { SimWorld } from '../../sim/root/SimWorld';
import type { Attack } from '../../sim/combat/ActionRunner';
import { l9Of } from './access';
import { l9Course } from './data';
const crashPhases = ['impact', 'dazed', 'rise', 'mega-exit', 'mega-roar', 'mega-leap'];

export function installHatchCombat(world: SimWorld): void {
  const combat = world.systems.combat!;
  combat.observations.on('intent.preparing', event => {
    if (event.type === 'intent.preparing' && l9Of(world.systems.missions)?.driving.hatch) combat.overrideIntent(event.frame);
  });
  combat.observations.on('carried.preparing', event => {
    if (event.type !== 'carried.preparing') return;
    const level = l9Of(world.systems.missions);
    if (level?.driving.hatch) combat.useCarriedInput(world.inputFrame);
    if (crashPhases.includes(level?.state.phase ?? '')) combat.useCarriedInput(event.frame, false);
  });
  combat.observations.on('attack.preparing', event => {
    if (
      event.type === 'attack.preparing' &&
      event.attack.sourceId === 1 &&
      event.attack.def.category === 'ranged' &&
      l9Of(world.systems.missions)?.driving.hatch
    )
      aimFromHatch(world, event.attack);
  });
  // PO 2026-12-17 ("Korgi apparently wasn't in the car and is now flying over the bridge"): a dog left outside the APC when it
  // drives onto the deck waits at the bridge head (it boards unseen or is put down beside her at the impact), never on the span.
  const companion = world.systems.npcs?.companion;
  companion?.events.on('companion.lookout', event => {
    const level = l9Of(world.systems.missions),
      dog = world.entities.get(event.actorId);
    if (!level || !dog?.companion || (level.state.phase !== 'approach' && level.state.phase !== 'fall')) return;
    companion.waitAt(dog.id, { x: Math.min(dog.transform.x, l9Course.bridge.x - 3), z: Math.max(-4, Math.min(4, dog.transform.z)) });
  });
  world.systems.player!.observations.on('motor.preparing', () => {
    if (crashPhases.includes(l9Of(world.systems.missions)?.state.phase ?? '')) world.systems.player!.holdMotor();
  });
}

function aimFromHatch(world: SimWorld, attack: Attack): void {
  const def = attack.def,
    query = world.systems.combat!.query;
  const source = world.entities.get(attack.sourceId)!;
  // Like the deck gun, an elevated hatch aims down at the first visible
  // body on its bearing. A horizontal round passes over ground enemies.
  const muzzle = { ...source.transform, y: source.transform.y + 0.45 };
  let nearest = def.range + 1;
  attack.aim.y = 0;
  for (const id of query.nearby(muzzle, def.range)) {
    const candidate = world.entities.get(id);
    if (!candidate?.infected || candidate.health.current <= 0 || candidate.hidden || candidate.infected.hidden) continue;
    const dx = candidate.transform.x - muzzle.x,
      dz = candidate.transform.z - muzzle.z;
    const along = dx * attack.aim.x + dz * attack.aim.z,
      cross = Math.abs(dx * attack.aim.z - dz * attack.aim.x);
    if (along <= 0 || along >= nearest || cross > (candidate.combat?.radius ?? 0.4) + 0.15) continue;
    const centre = { ...candidate.transform, y: candidate.transform.y + 0.45 };
    if (!query.visible(muzzle, centre, id)) continue;
    nearest = along;
    attack.aim.y = (centre.y - muzzle.y) / Math.max(0.1, along);
  }
}
