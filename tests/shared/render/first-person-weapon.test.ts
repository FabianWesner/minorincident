import { readFileSync } from 'node:fs';
import { DataTexture, Matrix4, Mesh, PerspectiveCamera, Quaternion, Scene, Vector3, type Object3D } from 'three/webgpu';
import { expect, test, vi } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { ActionView } from '../../../src/render/ActionView';
import { CharacterView } from '../../../src/render/characters/CharacterView';
import { Lighting } from '../../../src/render/Lighting';
import { Materials } from '../../../src/render/Materials';
import { AssetRegistry } from '../../../src/render/assets/registry';
import { courierEyeHeight } from '../../../src/render/npc/figureHeight';
import { catalog } from '../../../src/data/actions/catalog';
import type { SurvivorState } from '../../../src/data/survivor';
import { rackSlot } from '../../../src/sim/combat/Loadout';

const NEUTRAL_PITCH = 0.118;
const YAW_STEPS = Array.from({ length: 24 }, (_, i) => (i * 15 * Math.PI) / 180);
const PITCH_STEPS = [-0.8, -0.4, 0, 0.4, 0.8];
const FAST_TURNS = [0, 170, 181, -179, -90, 90, -175, 5, 190, -170, 270, -270, 135, -135, 360, 0].map(deg => (deg * Math.PI) / 180);

interface BrowserGlobals {
  document?: unknown;
  ProgressEvent?: unknown;
  fetch: typeof fetch;
  Request: typeof Request;
}
/** The character and weapon registries stream their GLBs through fetch in the browser; map the same public files here. */
function installBrowserShims(globals: BrowserGlobals): () => void {
  const saved = { document: globals.document, ProgressEvent: globals.ProgressEvent, fetch: globals.fetch, Request: globals.Request };
  globals.document ??= {
    createElement: () => ({ dataset: {}, setAttribute() {}, remove() {}, style: {}, append() {}, getContext: () => null }),
    querySelector: () => null,
    addEventListener() {},
    body: { append() {} },
  };
  globals.ProgressEvent ??= class ProgressEvent extends Event {
    lengthComputable = false;
    loaded = 0;
    total = 0;
    constructor(type: string, init: { lengthComputable?: boolean; loaded?: number; total?: number } = {}) {
      super(type);
      Object.assign(this, init);
    }
  };
  const RealRequest = globals.Request;
  globals.Request = class extends RealRequest {
    constructor(input: RequestInfo | URL, init?: RequestInit) {
      const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      super(raw.startsWith('/') ? 'http://localhost' + raw : raw, init);
    }
  } as typeof Request;
  globals.fetch = (async (input: RequestInfo | URL) => {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const path = 'public' + new URL(raw, 'http://localhost').pathname;
    try {
      return new Response(readFileSync(path), { status: 200, headers: { 'content-type': 'model/gltf-binary' } });
    } catch {
      return new Response(null, { status: 404 });
    }
  }) as typeof fetch;
  return () => {
    globals.fetch = saved.fetch;
    globals.Request = saved.Request;
    if (saved.ProgressEvent === undefined) delete globals.ProgressEvent;
    else globals.ProgressEvent = saved.ProgressEvent;
    if (saved.document === undefined) delete globals.document;
    else globals.document = saved.document;
  };
}

interface HeldSample {
  position: Vector3;
  rotation: Quaternion;
  holderVisible: boolean;
  attachedToRightSocket: boolean;
  model: Object3D;
}

/** Project the drawn weapon vertices: at least one lies inside the frustum and the whole visible weapon stays right of centre. */
function frustumCheck(model: Object3D, camera: PerspectiveCamera): { minX: number; inside: number; count: number } {
  const inverse = camera.matrixWorld.clone().invert();
  const point = new Vector3();
  let minX = Infinity,
    inside = 0,
    count = 0;
  model.updateMatrixWorld(true);
  model.traverse(node => {
    if (!(node instanceof Mesh)) return;
    for (let ancestor: Object3D | null = node; ancestor && ancestor !== model.parent; ancestor = ancestor.parent)
      if (!ancestor.visible) return;
    const position = node.geometry.getAttribute('position');
    if (!position) return;
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld);
      if (point.clone().applyMatrix4(inverse).z >= -camera.near) continue;
      const ndc = point.clone().project(camera);
      count++;
      minX = Math.min(minX, ndc.x);
      if (Math.abs(ndc.x) <= 1 && Math.abs(ndc.y) <= 1 && ndc.z >= -1 && ndc.z <= 1) inside++;
    }
  });
  return { minX, inside, count };
}

test('first-person held weapons stay fixed to the camera across yaw, pitch, fast turns and weapon states', async () => {
  const globals = globalThis as unknown as BrowserGlobals;
  const restoreGlobals = installBrowserShims(globals);
  const albedo = vi.spyOn(AssetRegistry.prototype, 'skinAlbedo').mockResolvedValue(new DataTexture());
  const { world } = await loadMission('L6' as never, 1);
  const scene = new Scene();
  const materials = new Materials(new Lighting(scene));
  const character = new CharacterView();
  await character.init(materials, false, false, 'survivor', true, undefined, ['female'], [], {
    female: 'survivor-female',
    male: 'survivor-male',
  });
  const actions = new ActionView(world, character, materials, undefined as never, () => undefined);
  try {
    await actions.init();
    const combat = world.systems.combat!,
      loadout = combat.runner.loadout,
      player = world.entities.get(1)!,
      rightSocket = character.socket('RIGHT')!.socket;
    const l6Weapons = [...loadout.state.LEFT.rack, ...loadout.state.RIGHT.rack].map(slot => slot.id);
    const weapons = Object.values(catalog)
      .filter(def => (def.category === 'melee' || def.category === 'ranged') && !def.bareHands && !def.kick)
      .map(def => def.id);
    for (const id of l6Weapons) expect(weapons, `L6 carried weapon ${id} is covered`).toContain(id);
    await actions.prewarmActions(weapons.filter(id => !l6Weapons.includes(id)));

    const savedRack = loadout.state.RIGHT.rack,
      savedIndex = loadout.state.RIGHT.index,
      savedSide = loadout.state.selectedSide,
      savedTick = world.tick;
    const basePose: SurvivorState = structuredClone(player.survivor!);
    const camera = new PerspectiveCamera(63, 16 / 9, 0.1, 600);
    // Matches PlatformView's eye above CourierPresenter's character origin (camera at player.y - feetOffset + eyeHeight,
    // character at player.y - 0.7) plus a lateral wall-clearance offset of the kind clearEye applies near pillars.
    const eyeDelta = courierEyeHeight + 0.7 - 0.72,
      clearanceX = 0.12,
      clearanceZ = -0.09;
    const cameraPosition = new Vector3();
    let tick = 60,
      travelX = 0;

    const sample = (weaponId: string, state: 'idle' | 'walk' | 'fire' | 'reload', yaw: number, pitch: number): HeldSample => {
      const def = loadout.definition(weaponId);
      loadout.state.selectedSide = 'RIGHT';
      loadout.state.RIGHT.rack = [rackSlot(weaponId)];
      loadout.state.RIGHT.index = 0;
      loadout.current('RIGHT').reloadUntil = state === 'reload' ? tick + 30 : 0;
      const direction = new Vector3(Math.cos(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch));
      cameraPosition.set(travelX + clearanceX, eyeDelta, clearanceZ);
      camera.position.copy(cameraPosition);
      camera.lookAt(cameraPosition.clone().add(direction));
      camera.updateMatrixWorld();
      const pose = structuredClone(basePose);
      pose.variant = 'female';
      pose.gearTier = 4;
      pose.animation = state === 'walk' ? 'walk' : state === 'fire' ? (def.category === 'melee' ? 'swing' : 'shoot') : 'idle';
      pose.animationTick = tick;
      pose.velocity = state === 'walk' ? { x: 2, z: 0 } : { x: 0, z: 0 };
      pose.attack =
        state === 'fire'
          ? { actionId: weaponId, combo: 0, started: tick, activeAt: tick + 1, recoveryAt: tick + 2, endsAt: tick + 12 }
          : undefined;
      world.tick = tick;
      character.position.set(travelX, 0, 0);
      if (state === 'fire' && def.category === 'ranged') {
        actions.aimGun({ x: Math.cos(yaw), z: Math.sin(yaw) });
        (actions as unknown as { gunUntil: number }).gunUntil = tick + 12;
      }
      character.setSight(camera, def.category === 'melee');
      // Evaluate the same animation time at every look direction; the first pass advances one tick when the state changes.
      const animator = character.characterFor('female')!.animator as unknown as { evaluations: number };
      animator.evaluations = 0;
      character.update(pose, tick, 1);
      actions.update();
      character.updateMatrixWorld(true);
      const held = (actions as unknown as { held: Record<string, { id: string; model: Object3D; holder: Object3D }> }).held.RIGHT;
      const matrix = new Matrix4().copy(camera.matrixWorld).invert().multiply(held.model.matrixWorld);
      const position = new Vector3(),
        rotation = new Quaternion(),
        scale = new Vector3();
      matrix.decompose(position, rotation, scale);
      return {
        position,
        rotation,
        holderVisible: held.holder.visible,
        attachedToRightSocket: held.holder.parent === rightSocket,
        model: held.model,
      };
    };

    const expectFixed = (
      label: string,
      reference: HeldSample,
      samples: readonly HeldSample[],
    ): { maxPosition: number; maxAngle: number } => {
      let maxPosition = 0,
        maxAngle = 0;
      for (const sample of samples) {
        maxPosition = Math.max(maxPosition, sample.position.distanceTo(reference.position));
        maxAngle = Math.max(maxAngle, sample.rotation.angleTo(reference.rotation) * (180 / Math.PI));
      }
      expect(maxPosition, `${label}: camera-space position drift`).toBeLessThan(0.01);
      expect(maxAngle, `${label}: camera-space rotation drift`).toBeLessThan(1);
      return { maxPosition, maxAngle };
    };

    const idleReferences = new Map<string, HeldSample>(),
      frustumChecks = new Map<string, { minX: number; inside: number; count: number }>();
    for (const id of weapons) {
      const states: ('idle' | 'walk' | 'fire' | 'reload')[] = ['idle', 'walk', 'fire'];
      if (loadout.definition(id).category === 'ranged' && loadout.definition(id).reloadTime > 0) states.push('reload');
      for (const state of states) {
        tick += state === 'idle' ? 60 : 1;
        if (state === 'walk') travelX += 2 / 60;
        const reference = sample(id, state, 0, NEUTRAL_PITCH);
        if (state === 'idle') {
          idleReferences.set(id, reference);
          frustumChecks.set(id, frustumCheck(reference.model, camera));
        }
        expect(reference.holderVisible, `${id}/${state} drawn`).toBe(true);
        expect(reference.attachedToRightSocket, `${id}/${state} held in the right hand`).toBe(true);
        expectFixed(
          `${id}/${state} yaw sweep`,
          reference,
          YAW_STEPS.map(yaw => sample(id, state, yaw, NEUTRAL_PITCH)),
        );
        expectFixed(
          `${id}/${state} pitch sweep`,
          reference,
          PITCH_STEPS.map(pitch => sample(id, state, Math.PI / 4, pitch)),
        );
        if (state === 'walk')
          expectFixed(
            `${id} fast turn`,
            reference,
            FAST_TURNS.map(yaw => sample(id, state, yaw, NEUTRAL_PITCH)),
          );
      }
      const reference = idleReferences.get(id)!;
      expect(reference.position.x, `${id} right of the eye`).toBeGreaterThan(0);
      expect(reference.position.z, `${id} in front of the eye`).toBeLessThan(0);
      const frustum = frustumChecks.get(id)!;
      expect(frustum.count, `${id} has drawn vertices`).toBeGreaterThan(0);
      expect(frustum.inside, `${id} enters the view frustum`).toBeGreaterThan(0);
      expect(frustum.minX, `${id} stays on the right side`).toBeGreaterThan(0);
    }

    // Swapping carried weapons while turning fast keeps each weapon's camera-space transform fixed.
    tick += 60;
    const references = new Map(l6Weapons.map(id => [id, sample(id, 'idle', 0, NEUTRAL_PITCH)]));
    for (let i = 0; i < FAST_TURNS.length * 2; i++) {
      const id = l6Weapons[i % l6Weapons.length];
      const current = sample(id, 'idle', FAST_TURNS[i % FAST_TURNS.length], NEUTRAL_PITCH);
      expectFixed(`fast-turn swap to ${id}`, references.get(id)!, [current]);
    }

    loadout.state.RIGHT.rack = savedRack;
    loadout.state.RIGHT.index = savedIndex;
    loadout.state.selectedSide = savedSide;
    world.tick = savedTick;
  } finally {
    actions.dispose();
    character.dispose();
    materials.dispose();
    albedo.mockRestore();
    restoreGlobals();
  }
}, 120_000);
