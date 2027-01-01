import { Group, Mesh } from 'three/webgpu';
import { between } from '../../../render/district/cellarBar';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import { Sculpt } from '../../../render/props/Sculpt';
import { l5WeaponPickup } from '../data';
import { opening } from './opening';

/** The two middle cartons are gone. Leave the shotgun broadside across the empty shelf. */
export function shotgunShelf(host: LevelViewHost): LevelView {
  const { world } = host,
    anchor = world.systems.missions!.def.anchors['l5-shotgun'],
    x = anchor.x + 0.31,
    z = anchor.z,
    object = new Group(),
    gun = new Group(),
    bay = opening(host, 'int.basement-cellar', anchor, Math.PI / 2, 1.47, 0.853, 1.31, 0.72),
    wood = new Sculpt();
  wood.box('#bb8258', [-0.31, 1.121, 0], [0.045, 0.53, 1.47]);
  wood.box('#71402f', [-0.11, 0.85, 0], [0.53, 0.049, 1.46]);
  for (const side of [-1, 1]) wood.box('#40383c', [0, 0.922, side * 0.31], [0.12, 0.13, 0.054]);
  const rack = new Mesh(wood.geometry(), host.materials!.fromVertexColors('gun-shelf'));
  object.position.set(x, 0, z);
  object.add(rack, gun);
  gun.rotation.y = -Math.PI / 2;
  let epoch = -1,
    pickupId: number | undefined,
    present = false,
    lifted: number | undefined,
    staged = false;
  return {
    object,
    scenery: bay.scenery,
    update() {
      const mission = world.systems.missions!,
        player = world.entities.get(1)!,
        p = player.transform;
      if (!staged && mission.state.l5?.phase !== 'cellar') return;
      if (epoch !== world.entities.restoreEpoch) {
        epoch = world.entities.restoreEpoch;
        pickupId = [...world.entities.iterate()].find(e => e.pickup && 'actionId' in e.pickup &&
          e.pickup.actionId === l5WeaponPickup && Math.hypot(e.transform.x - anchor.x, e.transform.z - anchor.z) < 0.1)?.id;
        present = false;
        lifted = undefined;
      }
      const item = pickupId === undefined ? undefined : world.entities.get(pickupId);
      if (item) {
        const rest = host.actions()?.restingWeapon(item.id);
        if (!gun.children.length) {
          const model = host.actions()?.copyOf(l5WeaponPickup);
          if (model) gun.add(model);
        }
        if (rest && gun.children.length) rest.visible = false;
        lifted = undefined;
      } else if (present) lifted = world.tick;
      present = !!item;
      const t = lifted === undefined ? -1 : world.tick - lifted;
      gun.position.set(0, 1.015, -0.19);
      gun.visible = present;
      if (t < 0 || t >= 46 || mission.state.l5?.phase !== 'cellar' || mission.state.steps.emerge?.interaction ||
        player.health.current <= 0 || player.survivor?.attack || Math.hypot(p.x - x, p.z - z) > 2.7) {
        if (staged && !mission.state.steps.emerge?.interaction) host.presentCourierStage(undefined);
        staged = false;
        return;
      }
      staged = true;
      const step = between(0, 18, t) * (1 - between(31, 46, t)),
        weight = between(6, 18, t) * (1 - between(33, 45, t)),
        pull = between(23, 33, t);
      const hers = t >= 37;
      gun.visible = !hers;
      gun.position.set(0.09 * pull, 1.015 + 0.14 * between(18, 24, t) - 0.16 * pull, -0.19);
      const hand = (along: number) => ({ x: x + gun.position.x, y: gun.position.y + 0.085, z: z + gun.position.z + along });
      host.presentCourierStage({
        pose: player.survivor!,
        stowed: !hers,
        gives: gun,
        facingYaw: Math.PI,
        exchange: { step: { x: (x + 0.56 - p.x) * step, z: (z - p.z) * step, weight: step } },
        hold: { left: hand(0.35), right: hand(0.025), weight, lean: 0.44 * step },
      });
    },
    dispose() {
      if (staged) host.presentCourierStage(undefined);
      rack.geometry.dispose();
      bay.dispose();
    },
  };
}
