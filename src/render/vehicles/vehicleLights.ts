/** Vehicle lamp footprints and visible beam inputs, read from authored light anchors. */
import { Color, Vector3 } from 'three/webgpu';
import { anchorsFor } from '../WorldLights';
import { footprint, type LightField } from '../LightField';
import { lightPalette } from '../../data/lights';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { VehicleRecord } from './types';

const lampPosition = new Vector3(),
  lampDirection = new Vector3(),
  beamColor = new Color();
export function pushVehicleLights(
  world: SimWorld,
  recordFor: (id: number) => VehicleRecord | undefined,
  lit: (id: number) => boolean,
  field: LightField,
  aura: number,
  beam?: (position: Vector3, direction: Vector3, length: number, angleDeg: number, color: Color) => void,
): void {
  for (const [id, car] of world.systems.vehicles!.cars) {
    const record = recordFor(id),
      driven = world.systems.vehicles!.active === id;
    if (record && driven && aura > 0) {
      const p = car.entity.transform,
        ground = world.systems.districts?.groundHeight(p.x, p.z) ?? 0;
      field.push(
        footprint(
          {
            type: 'point',
            color: 'light_led_white',
            intensity: aura * 1.5,
            range: car.physics.def.length / 2 + 2.5,
            flicker: 'none',
            position: [p.x, ground + 2.4, p.z],
            direction: [0, -1, 0],
          },
          ground,
        ),
      );
    }
    if (!record || !lit(id)) continue;
    record.model.updateWorldMatrix(true, false);
    for (const a of anchorsFor(car.physics.def.asset)) {
      const beacon = a.type === 'beacon' || !!a.strobe;
      if ((!a.pool && !beacon) || (!driven && !beacon)) continue;
      // Authored level beams (APC, tank) threw a 20 m saturated wedge: dip them like the other low beams (~7 degrees),
      // warm white at 60% so the two pools do not burn out the dry ground.
      const level = a.type === 'spot' && a.direction[1] > -0.04;
      lampPosition.fromArray(a.position).applyMatrix4(record.model.matrixWorld);
      lampDirection
        .set(a.direction[0], level ? -0.12 : a.direction[1], a.direction[2])
        .normalize()
        .transformDirection(record.model.matrixWorld);
      const light = footprint(
        {
          ...a,
          ...(level ? { color: 'light_led_white' as const } : {}),
          position: lampPosition.toArray(),
          direction: lampDirection.toArray(),
        },
        world.systems.districts?.groundHeight(lampPosition.x, lampPosition.z) ?? 0,
        id * 3.1,
      );
      // A moving driven headlight can promote the single nearby shadow map.
      // Stable ids let Lighting follow its position without counting every frame as a new promotion.
      if (driven && a.type === 'spot') {
        light.hero = true;
        light.drivenHeadlight = true;
        light.id = `vehicle-${id}-${a.name}`;
      }
      if (level) {
        light.r *= 0.6;
        light.g *= 0.6;
        light.b *= 0.6;
      }
      if (/brake/i.test(a.name) && !car.entity.vehicle!.braking) {
        light.r *= 0.3;
        light.g *= 0.3;
        light.b *= 0.3;
      }
      field.push(light);
      // E31 addendum: the driven hull's low beams also draw a soft visible cone (and its dust motes) in the night air.
      if (level && driven && beam)
        beam(
          lampPosition,
          lampDirection,
          Math.min(14, a.range * 0.6),
          Math.min(36, a.angle ?? 36),
          beamColor.set(lightPalette.light_led_white).multiplyScalar(a.intensity * 0.35),
        );
    }
  }
}
