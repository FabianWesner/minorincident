import { MathUtils } from 'three';
import type { LevelViewHost } from '../../../render/levelView';
import type { View } from '../../../render/View';
import { l4 } from '../data';

const passenger = l4.convoy.vehicles.findIndex(v => v.player);
const { smoothstep, degToRad, lerp } = MathUtils;
export const settleTicks = 96;
const cellarPolar = degToRad(38);
const alarmRiseTicks = 100;
const withdrawalTicks = 138;
const avenueTurn = [83, 118] as const;
const crossTown = [148, 195] as const;
// Lead the coach on the straight sections so the transport column stays
// in view. Ease the lead back before the cross streets meet the lens.
const churchStraight = [45, 80] as const;
const harborStraight = [145, 167] as const;
const paradeGround = [203, 239] as const;
// During the last corner show the entrance, then ease back to the bus at handover.
const overlook = { azimuth: 30, polar: 61, west: 9.5, north: 14, lift: 3.65, radiusScale: 3.55 };

/** The automatic ride is the only time the azimuth can move. Pan from
 * Church Road to the axis of Harbor Street, then pick up screen north
 * before the doors open. The sim camera never follows this track. */
export function paradeCamera({ view, world }: LevelViewHost): NonNullable<View['composeFollow']> {
  return (camera, target, radius, zoom) => {
    const state = world.systems.missions?.state.l4;
    if (!state || state.descendAt) {
      // The upper landing is in front of the party. Look over the joist
      // along the same input axes as the street camera.
      if (state?.descendAt) {
        target.z -= 0.76;
        target.y += 0.55;
      }
      camera.position.setFromSphericalCoords(radius, state?.descendAt ? cellarPolar : view.polar, view.azimuth).add(target);
      return;
    }
    const ride = state.seated ? 1 : state.arrivedAt ? 1 - smoothstep(world.tick - state.arrivedAt, 0, settleTicks) : 0;
    const combat = state.warAt ? smoothstep(world.tick - state.warAt, 0, alarmRiseTicks) : 0;
    const street = state.lineBreakAt ? smoothstep(world.tick - state.lineBreakAt, 0, withdrawalTicks) : 0;
    const close = 1 - smoothstep(zoom, 1, 1.6);
    const landscape = smoothstep(camera.aspect, 0.65, 1.38);
    const s = state.convoyS[passenger] ?? 0;
    const turn = smoothstep(s, ...avenueTurn);
    const arrival = smoothstep(s, ...crossTown);
    const square = smoothstep(s, ...paradeGround);
    const alongChurch = 1 - smoothstep(s, ...churchStraight);
    const alongHarbor = turn * (1 - smoothstep(s, ...harborStraight));
    const angle = lerp(degToRad(-8 - 72 * turn), lerp(view.azimuth, degToRad(overlook.azimuth), square), arrival);
    const azimuth = lerp(view.azimuth, angle, ride);
    // Cross the roof lines nearly overhead, dropping back toward the
    // horizon along the long unbroken sightlines between corners.
    const streetPitch = 31 + 23 * alongChurch + 24 * alongHarbor;
    const march = degToRad(lerp(streetPitch, overlook.polar, square));
    const fight = degToRad(16 * combat - 8 * street);
    const polar = lerp(view.polar - fight, march, ride);
    const plaza = lerp(0.37, 0.21, combat);
    const play = lerp(plaza, 0.08, street);
    const distance = lerp(play, lerp(0.78 + 0.13 * turn, overlook.radiusScale - 1, square), ride);
    const widening = distance * (0.37 + 0.63 * close);
    // Keep the bus in the lower third when we see the civic centre
    // for the first time. Return the reticle to the action for the siege.
    const calm = (1 - combat) * (1 - street);
    target.y += lerp(0.61, lerp(1.41, overlook.lift, square), ride);
    const lead = (2.3 + 1.1 * close) * landscape;
    target.x += lerp(-0.74 * calm - 0.56 * combat * (1 - street), -overlook.west * square, ride) * landscape;
    target.x += lead * alongHarbor * ride;
    target.z -= lead * alongChurch * ride;
    target.z -= lerp(2.62 * calm, 0.33 * (1 - turn) + overlook.north * square, ride) * landscape;
    camera.position.setFromSphericalCoords(radius * (1 + widening), polar, azimuth).add(target);
  };
}
