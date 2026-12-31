import { describe, expect, it } from 'vitest';
import { Group, PerspectiveCamera } from 'three';
import { alights } from '../../../tools/filmmotion/checkAlight';
import { inGame, known } from '../../../tools/filmmotion/checkHold';
import { GetOut } from '../../../tools/filmmotion/crowd/street/getOut';
import type { Cab } from '../../../tools/filmmotion/crowd/street/rides';
import type { CourierFrame } from '../../../src/render/characters/film/figureViews';

/** Metres and radians on the drawn skin. Her figure lies outside git (MI_PIXAR), so a machine without it cannot measure. */
describe.skipIf(!known)('how she gets out of a vehicle', () => {
  it('steps down upright, one foot after the other, each where it stands', () => {
    for (const r of alights(inGame())) {
      expect(r.lean, `${r.scene}: folds over`).toBeLessThan((40 * Math.PI) / 180);
      expect(r.second - r.first, `${r.scene}: lands on both feet at once`).toBeGreaterThan(0.1);
      expect(r.low, `${r.scene}: a foot in the road`).toBeGreaterThan(-0.01);
      expect(r.slip, `${r.scene}: a standing foot slides`).toBeLessThan(0.02);
      expect(r.hip, `${r.scene}: the hip jumps`).toBeLessThan(0.1);
      expect(r.foot, `${r.scene}: a foot jumps`).toBeLessThan(0.25);
      expect(r.done, `${r.scene}: takes too long`).toBeLessThan(1.3);
    }
  }, 180_000);
});

describe('where her body is while she gets out', () => {
  /** A coach at the origin with its door on the left, and the player set down somewhere beside it. */
  function coach(x: number, z: number) {
    const model = new Group(), seat = new Group();
    model.userData.assetId = 'veh.evac-bus';
    seat.position.set(-1, 1.6, 0.6);
    model.add(seat);
    model.updateMatrixWorld(true);
    const player = { transform: { x, y: 0.7, z, yaw: 0 }, health: { current: 1 }, survivor: { velocity: { x: 0, z: 0 } } };
    const world = { tick: 100, systems: {}, entities: { get: () => player } };
    const frame = { world, alpha: 0, camera: new PerspectiveCamera(), car: null } as unknown as CourierFrame;
    const cab: Cab = { seat, driver: false, kind: 'coach', weight: 1 }, out = new GetOut();
    out.step(frame, cab, undefined, 0);
    return { out, player, world, go(first = false) { world.tick++; out.step(frame, undefined, first ? cab : undefined, 0); } };
  }
  it('begins at the open door, not at the place where the game set her down, and comes there without a jump', () => {
    const { out, player, go } = coach(1.9, -4.1);
    go(true);
    expect(out.active).toBe(true);
    expect(Math.hypot(out.mark!.x - 3.61, out.mark!.z + 2.07)).toBeLessThan(0.1);
    // Without anybody who draws, nothing but the time of the way out is missing: cut it short.
    (out as unknown as { plan?: object }).plan = undefined;
    let at = { ...out.mark! }, most = 0;
    for (let i = 0; i < 90 && out.mark; i++) {
      go();
      const to = out.mark ?? player.transform;
      most = Math.max(most, Math.hypot(to.x - at.x, to.z - at.z));
      at = { ...at, x: to.x, z: to.z };
    }
    expect(out.mark).toBeUndefined();
    expect(most).toBeLessThan(0.09);
    expect(out.behind).toEqual({ x: 0, z: 0 });
  });
  it('leaves her where the game has her when that is nowhere near the door', () => {
    const { out, go } = coach(-30, 12);
    go(true);
    expect(out.active).toBe(false);
    expect(out.mark).toBeUndefined();
  });
});
