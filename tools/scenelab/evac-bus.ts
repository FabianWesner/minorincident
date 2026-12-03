import type { VehicleOccupant } from '../../src/render/characters/VehicleOccupant';
import { levelQaPackages } from '../qa/acceptance/levels/registry';
import type { EvacPolicy, EvacFields } from '../qa/acceptance/levels/evacPolicy';
/** Production-level EVAC passenger audit and capture matrix (headless). */
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { SceneSession, stopServer } from './session';
import type { Game } from '../../src/game/Game';

declare global {
  interface Window {
    __EVAC_GAME__?: Game;
  }
}
const tier = process.env.REVIEW_TIER === 'low' ? 'low' : 'high';
const backend = process.env.REVIEW_BACKEND === 'webgpu' ? 'webgpu' : 'webgl2';
const negative = process.env.EVAC_NEGATIVE === '1';
const occluded = process.env.EVAC_OCCLUDED === '1';
const policies = levelQaPackages().flatMap(qa => (qa.evac ? [qa.evac] : []));
const rosterSize = Number(process.env.REVIEW_ROSTER ?? 24);
const out = `test-results/r4-bus/${negative ? 'negative-' : occluded ? 'occluded-' : (policies.map(policy => policy.outputPrefix(process.env.REVIEW_LEVELS, rosterSize)).find(Boolean) ?? '')}${backend}-${tier}`;
const session = new SceneSession({ tier, backend });
const receipt: unknown[] = [];
mkdirSync(out, { recursive: true });
async function load(level: string) {
  await session.page.evaluate(
    async ({ level, tier }) => {
      const api = window.__SS__!;
      api.settings.set({ quality: tier === 'low' ? 'low' : 'high' });
      await api.loadLevel(level, { seed: 1 });
      api.pause();
      window.__EVAC_GAME__ = (window.__SCENE__ as unknown as { game: Game }).game;
      api.missions.begin();
      api.pause();
      api.cheats.god(true);
      await api.screenshotReady();
    },
    { level, tier },
  );
}
/** Canvas pixels that change when the one passenger is hidden, around its projected centre; asserts it shows. */
async function passengerPixelCount(name: string, zoom: number): Promise<number> {
  // Same paused simulation frame, canvas only: UI pulses cannot count as
  // passenger pixels. Restore normal presentation before the next shot.
  const point = await session.page.evaluate(() => {
    const game = window.__EVAC_GAME__!;
    const assets = (game.view as unknown as { entityAssets: { passengers: Map<number, VehicleOccupant> } }).entityAssets;
    const copy = [...assets.passengers.values()].find(copy => copy.visible)!;
    const centre = copy.localToWorld(copy.position.clone().set(0, 0.25, 0));
    return game.view.project(centre.x, centre.y, centre.z);
  });
  const shown = PNG.sync.read(await session.page.locator('canvas').first().screenshot());
  await session.page.evaluate(() => {
    const assets = (
      window.__EVAC_GAME__!.view as unknown as {
        entityAssets: { updatePassengers(): void; restorePassengers?: () => void; passengers: Map<number, { visible: boolean }> };
      }
    ).entityAssets;
    assets.restorePassengers = assets.updatePassengers;
    assets.updatePassengers = () => {
      for (const copy of assets.passengers.values()) copy.visible = false;
    };
  });
  await session.ready();
  const hidden = PNG.sync.read(await session.page.locator('canvas').first().screenshot());
  await session.page.evaluate(() => {
    const assets = (window.__EVAC_GAME__!.view as unknown as { entityAssets: { updatePassengers(): void; restorePassengers?: () => void } })
      .entityAssets;
    assets.updatePassengers = assets.restorePassengers!;
    delete assets.restorePassengers;
  });
  await session.ready();
  let passengerPixels = 0;
  const screenX = (point[0] * 0.5 + 0.5) * shown.width,
    screenY = (0.5 - point[1] * 0.5) * shown.height;
  for (let y = Math.max(0, Math.floor(screenY - 55 / zoom)); y < Math.min(shown.height, screenY + 55 / zoom); y++)
    for (let x = Math.max(0, Math.floor(screenX - 30 / zoom)); x < Math.min(shown.width, screenX + 30 / zoom); x++) {
      const i = (y * shown.width + x) * 4;
      // A 12/255 change includes the dark clothing in the night coach.
      if (
        Math.abs(shown.data[i] - hidden.data[i]) > 12 ||
        Math.abs(shown.data[i + 1] - hidden.data[i + 1]) > 12 ||
        Math.abs(shown.data[i + 2] - hidden.data[i + 2]) > 12
      )
        passengerPixels++;
    }
  assert.ok(
    passengerPixels >= 100 / zoom ** 2,
    `${name} z${zoom}: only ${passengerPixels} passenger pixels; passenger must be visible through the hull`,
  );
  return passengerPixels;
}
async function capture(name: string, at: number[], expected?: number, busId?: number) {
  for (const zoom of [0.5, 1, 1.5]) {
    await session.page.evaluate(
      async ({ at, zoom }) => {
        const api = window.__SS__!,
          r = 19 * zoom,
          polar = Math.PI * 0.3;
        api.camera.follow();
        api.camera.zoom(zoom);
        api.camera.cinematic(
          {
            position: [at[0] + (r * Math.sin(polar)) / Math.SQRT2, at[1] + r * Math.cos(polar), at[2] + (r * Math.sin(polar)) / Math.SQRT2],
            target: at as [number, number, number],
          },
          true,
        );
        await api.screenshotReady();
      },
      { at, zoom },
    );
    for (const policy of policies) await policy.prepareCapture({ session, name, expected, negative, occluded });
    await session.screenshot(`${out}/${name}-z${zoom}.png`);
    let passengerPixels: number | undefined;
    if (expected === 1) passengerPixels = await passengerPixelCount(name, zoom);
    const readCapture = (busId: number | undefined, readers: readonly EvacPolicy['read'][]) => {
      const api = window.__SS__!,
        render = api.getState().render;
      const actor = render.entityAssets?.actors.find(a => a.id === busId);
      const assets = (
        window.__EVAC_GAME__!.view as unknown as { entityAssets?: { passengers: Map<number, { position: { x: number; z: number } }> } }
      ).entityAssets;
      const passengerPositions = actor?.passengers.map(id => assets!.passengers.get(id)!.position);
      return {
        backend: api.perf().backend,
        quality: render.quality,
        passengers: actor?.passengers,
        passengerPositions,
        ...(Object.assign({}, ...readers.map(read => read(window.__EVAC_GAME__!, api))) as EvacFields),
        lod: actor?.lod,
        camera: render.camera,
      };
    };
    const actual = (await session.page.evaluate(
      `(${readCapture.toString()})(${JSON.stringify(busId) ?? 'undefined'},[${policies.map(policy => `(${policy.read.toString()})`).join(',')}])`,
    )) as ReturnType<typeof readCapture>;
    for (const policy of policies) policy.verifyCapture(name, actual);
    if (expected !== undefined) assert.equal(actual.passengers?.length, expected, `${name} z${zoom}: visible passenger copies`);
    assert.equal(actual.backend, backend === 'webgl2' ? 'webgl' : 'webgpu');
    assert.equal(actual.quality, tier);
    for (const seat of actual.passengerPositions ?? [])
      assert.ok(seat.x > -4.25 && seat.x < 3.12 && Math.abs(seat.z) < 1.1, 'passenger remains inside the cabin');
    receipt.push({ name, zoom, expected, busId, passengerPixels, actual });
    console.log(`${backend}/${tier} ${name} z${zoom} passengers=${actual.passengers?.length ?? 'static'}`);
  }
  writeFileSync(`${out}/receipt.json`, JSON.stringify({ tier, backend, rows: receipt, errors: session.errors }, null, 2));
}
async function audit() {
  try {
    await session.open();
    session.page.on('framenavigated', frame => {
      if (frame === session.page.mainFrame()) console.log(`navigation: ${frame.url()}`);
    });
    for (const policy of policies)
      if (policy.selected(process.env.REVIEW_LEVELS, negative)) await policy.run({ session, load, capture, out, rosterSize });
  } finally {
    writeFileSync(`${out}/receipt.json`, JSON.stringify({ tier, backend, rows: receipt, errors: session.errors }, null, 2));
    await session.close();
    stopServer();
  }
}
await audit();
