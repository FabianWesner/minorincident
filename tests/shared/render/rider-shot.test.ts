import { DataTexture, Scene, Vector3 } from 'three/webgpu';
import { expect, test, vi } from 'vitest';
import { installBrowserShims } from '../../helpers/weaponAssets';
import { ActionView } from '../../../src/render/ActionView';
import { CharacterView } from '../../../src/render/characters/CharacterView';
import { RiderContacts } from '../../../src/render/characters/RiderContacts';
import { Lighting } from '../../../src/render/Lighting';
import { Materials } from '../../../src/render/Materials';
import { AssetRegistry } from '../../../src/render/assets/registry';
import { particleShape } from '../../../src/render/vfx/FxPool';
import { VfxBallistics } from '../../../src/render/vfx/effects/VfxBallistics';
import { SightLine } from '../../../src/render/game/sightLine';
import type { VfxState } from '../../../src/render/vfx/effects/VfxState';
import type { VfxServices } from '../../../src/render/vfx/effects/VfxServices';
import { rackSlot } from '../../../src/sim/combat/Loadout';
import { SimWorld } from '../../../src/sim/root/SimWorld';

function ballistics(world: SimWorld, actions: ActionView) {
  const shots: VfxState['shots'] = [];
  const spawn = vi.fn();
  const state = {
    world,
    shots,
    enabled: true,
    time: 0,
    tracerRounds: new WeakMap(),
    particles: { spawn },
    sightLine: new SightLine(),
    targets: {
      riderShot: actions.rider.fire.bind(actions.rider),
      muzzle: () => {
        throw Error('standing pose sampled');
      },
    },
  } as unknown as VfxState;
  const fx = new VfxBallistics(state, {} as VfxServices);
  vi.spyOn(fx, 'muzzleFlash').mockImplementation(() => {});
  vi.spyOn(fx, 'bulletImpact').mockImplementation(() => {});
  return { fx, shots, spawn };
}

test('a moving rider fires from the drawn handgun muzzle, kicks up, then puts the right hand back', async () => {
  const restore = installBrowserShims();
  const albedo = vi.spyOn(AssetRegistry.prototype, 'skinAlbedo').mockResolvedValue(new DataTexture());
  const world = new SimWorld();
  await world.init();
  world.loadScenario('combat-arena', 1);
  const player = world.entities.get(1)!;
  world.requireCombat().setLoadout(['weapon.fire-axe'], ['weapon.handgun']);
  const bike = world.systems.vehicles!.bicycle;
  bike.spawnMotorbike({ x: player.transform.x + 1, z: player.transform.z });
  world.setInput({ interact: true });
  world.update();
  expect(bike.riding).toBe(true);
  const materials = new Materials(new Lighting(new Scene()));
  const character = new CharacterView();
  const actions = new ActionView(world, character, materials, undefined as never, () => undefined);
  try {
    await character.init(materials, false, false, 'survivor', true, undefined, ['female'], [], {
      female: 'survivor-female',
      male: 'survivor-male',
    });
    await actions.init();
    const { fx, shots, spawn } = ballistics(world, actions);
    const pose = { ...player.survivor!, variant: 'female' as const };
    const c = new RiderContacts();
    const render = (tick: number) => {
      world.tick = tick;
      const x = tick * 0.06;
      character.position.set(x, 0, 0);
      c.seat.set(x, 0.65, 0);
      c.handL.set(x + 0.38, 0.77, -0.17);
      c.handR.set(x + 0.38, 0.77, 0.17);
      c.footL.set(x + 0.19, 0.22, -0.14);
      c.footR.set(x + 0.19, 0.22, 0.14);
      character.update(pose, tick, 1, player.riding ? { pedal: 0, steer: 0 } : undefined);
      character.applyRideContacts(player.riding ? c : undefined);
      actions.update();
      return actions.getState().attachments.find(a => a.visible);
    };
    render(1);
    expect(render(31)).toBeUndefined();
    for (const [i, yaw] of [-1.72, 0, 1.72].entries()) {
      const at = 32 + i * 34;
      const direction = { x: Math.cos(yaw), z: Math.sin(yaw) };
      fx.gunshot(1, direction, 22, { x: -20, z: -20 }, undefined, undefined, 'weapon.handgun');
      expect(shots).toHaveLength(i);
      const fired = render(at)!;
      expect(fired.actionId).toBe('weapon.handgun');
      expect(fired.attached).toBe(true);
      expect(fired.gripDistance).toBeLessThan(0.005);
      expect(shots[i].tracerStart).toEqual(fired.muzzle);
      const tracers = spawn.mock.calls.filter(call => call[9] === particleShape.tracer);
      expect(tracers).toHaveLength(i + 1);
      expect(tracers[i].slice(2, 5)).toEqual(fired.muzzle);
      expect(fired.barrel![0]).toBeCloseTo(direction.x, 5);
      expect(fired.barrel![2]).toBeCloseTo(direction.z, 5);
      expect(character.socket('LEFT')!.socket.getWorldPosition(new Vector3()).distanceTo(c.handL)).toBeLessThan(0.02);
      expect(render(at + 3)!.barrel![1]).toBeGreaterThan(0.1);
      expect(render(at + 11)!.barrel![1]).toBeCloseTo(0, 4);
      expect(render(at + 30)).toBeUndefined();
      expect(character.socket('RIGHT')!.socket.getWorldPosition(new Vector3()).distanceTo(c.handR)).toBeLessThan(0.02);
    }
    // The APC hatch admits a carried long gun and pitches the shot toward
    // ground targets. Wait out the preceding motorbike dismount blend.
    delete player.riding;
    player.passengerOf = 99;
    player.hidden = false;
    await actions.prewarmActions(['weapon.shotgun']);
    const rack = world.requireCombat().runner.loadout.state.RIGHT;
    rack.rack = [rackSlot('weapon.shotgun')];
    rack.index = 0;
    render(136);
    render(168);
    fx.gunshot(1, { x: 0, y: -0.3, z: 1 }, 18, { x: -20, z: -20 }, undefined, undefined, 'weapon.shotgun');
    const hatch = render(169)!;
    expect(hatch.actionId).toBe('weapon.shotgun');
    expect(shots[3].tracerStart).toEqual(hatch.muzzle);
    expect(hatch.barrel![1] / hatch.barrel![2]).toBeCloseTo(-0.3, 5);
  } finally {
    actions.dispose();
    character.dispose();
    materials.dispose();
    world.dispose();
    albedo.mockRestore();
    restore();
  }
}, 60000);
