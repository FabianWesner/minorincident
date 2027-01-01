import { Group, Mesh } from 'three/webgpu';
import { between } from '../../../render/district/cellarBar';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import { Sculpt } from '../../../render/props/Sculpt';
import { l4 } from '../data';

/** A brass key with a red tag, hooked just left of the cab number. */
export function armouryKey(host: LevelViewHost): LevelView {
  const object = new Group(),
    hook = new Sculpt(),
    brass = '#ffc455',
    key = new Sculpt(),
    { truck, keyS } = l4.opening,
    x = truck.x + 0.19,
    z = truck.z + 1.39,
    y = 1.22;
  hook.box('#372e30', [0, 0.05, -0.105], [0.12, 0.14, 0.06], 0.012);
  hook.rod('#b7ab92', [0, 0.04, -0.1], [0, 0.04, 0.024], 0.014);
  hook.rod('#b7ab92', [0, 0.04, 0.024], [0, 0.068, 0.024], 0.014);
  const rim = (i: number): [number, number, number] => [0.058 * Math.cos(i * Math.PI / 8), 0.058 * Math.sin(i * Math.PI / 8), 0];
  for (let i = 0; i < 16; i++) key.rod(brass, rim(i), rim(i + 1), 0.012);
  key.box(brass, [0, -0.128, 0], [0.026, 0.155, 0.018]);
  for (const h of [-0.19, -0.153]) key.box(brass, [0.025, h, 0], [0.05, 0.022, 0.018]);
  key.box('#eb4936', [-0.053, -0.102, -0.013], [0.057, 0.124, 0.018], 0.008);
  const paint = host.materials!.fromVertexColors('armoury-key'),
    peg = new Mesh(hook.geometry(), paint),
    ring = new Mesh(key.geometry(), paint);
  object.add(peg, ring);
  object.position.set(x, y, z);
  let staged = false;
  let began: number | undefined;
  return {
    object,
    update() {
      const { world } = host,
        mission = world.systems.missions!,
        taken = mission.state.l4!.keyAt,
        player = world.entities.get(1)!,
        p = player.transform,
        elapsed = mission.state.steps.key?.interaction ?? 0,
        near = Math.hypot(p.x - x, p.z - z) < 3.35;
      if (!taken) began = elapsed ? world.tick - elapsed : undefined;
      else if (taken === world.tick || (world.tick - taken < 6 && began === undefined)) began ??= taken;
      const t = began === undefined ? 0 : (world.tick - began + 1) * 0.8 / keyS;
      ring.visible = !taken;
      ring.position.set(0, 0, 0);
      if (!near || t <= 0 || t >= 61 || player.health.current <= 0 || player.survivor?.attack) {
        if (staged) host.presentCourierStage(undefined);
        staged = false;
        began = undefined;
        return;
      }
      staged = true;
      const weight = between(0, 25, t) * (1 - between(44, 61, t)),
        pull = between(32, 48, t);
      ring.visible = t < 49;
      ring.position.set(0, 0.067 * between(25, 32, t) - 0.24 * pull, 0.14 * pull);
      host.presentCourierStage({
        pose: player.survivor!,
        stowed: true,
        facingYaw: Math.PI / 2,
        exchange: { step: { x: (x + 0.055 - p.x) * weight, z: (z + 0.735 - p.z) * weight, weight } },
        hold: {
          left: { x, y: y + ring.position.y, z: z + ring.position.z + 0.025 },
          right: { x: x + 0.34, y: 1.1, z: z + 0.35 },
          weight, lean: 0.3 * weight,
        },
      });
    },
    dispose() {
      if (staged) host.presentCourierStage(undefined);
      peg.geometry.dispose();
      ring.geometry.dispose();
    },
  };
}
