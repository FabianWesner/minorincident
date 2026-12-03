/** Owns screenshot pauses, heap collection, capture diagnostics and presentation metadata for a browser session. */
import type { Page } from 'playwright';
import type { Game } from '../../src/game/Game';
import type { SessionOptions } from './types';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
export function createSessionCapture(page: Page, o: SessionOptions, heapProbe: boolean, log: (entry: object) => void) {
  const capture = async (name: string): Promise<string> => {
    const file = `captures/${o.tag}-${name.replace(/[^a-z0-9-]+/gi, '-')}.jpg`;
    let resume = false;
    try {
      if (process.env.PLAYTEST_THREAT_AUDIT === '1')
        resume = await page.evaluate(() => {
          // Exclude only the RAF interval spanning an intentional screenshot pause.
          const audit = (window as unknown as { __threatPlaytestAudit?: { captureEpoch: number } }).__threatPlaytestAudit;
          if (audit) audit.captureEpoch++;
          const g = (window.__SCENE__ as unknown as { game?: Game })?.game;
          if (!g || g.clock.paused || g.world.systems.missions?.state.phase !== 'playing') return false;
          window.__SS__!.pause();
          return true;
        });
      if (heapProbe && resume) {
        const cdp = await page.context().newCDPSession(page);
        try {
          await cdp.send('HeapProfiler.collectGarbage');
          const heap = await cdp.send('Runtime.getHeapUsage');
          const at = await page.evaluate(() => {
            const g = (window.__SCENE__ as unknown as { game: Game }).game;
            return { level: g.world.scenario, tick: g.world.tick };
          });
          log({ collectedHeap: { ...at, usedMB: heap.usedSize / 1_000_000, backingStorageMB: heap.backingStorageSize / 1_000_000 } });
        } finally {
          await cdp.detach();
        }
      }
      await page.screenshot({ path: join(o.out, file), type: 'jpeg', quality: 72 });
      // PLAYTEST_MESH_AUDIT=1 (l4-hold-fair D3, floor weapon litter): every drawn instanced batch with instances lying low (< 0.5 m above
      // the courier's feet) within 10 m of her, by batch name and parent, beside the capture.
      if (process.env.PLAYTEST_MESH_AUDIT === '1')
        writeFileSync(
          join(o.out, file.replace(/\.jpg$/, '.mesh.json')),
          JSON.stringify(
            await page.evaluate(() => {
              const g = (window.__SCENE__ as unknown as { game: Game }).game as unknown as {
                world: Game['world'];
                view: { scene: import('three/webgpu').Scene };
              };
              const p = g.world.entities.get(1)!.transform,
                out: { mesh: string; parent: string; count: number; capacity: number; low: number; near: number }[] = [];
              g.view.scene.traverse(o => {
                const m = o as unknown as {
                  count?: number;
                  instanceMatrix?: { array: Float32Array; count: number };
                  name: string;
                  parent: { name: string } | null;
                  visible: boolean;
                };
                if (!m.instanceMatrix || !m.count || !m.visible) return;
                let low = 0,
                  near = 0;
                const a = m.instanceMatrix.array;
                for (let i = 0; i < m.count; i++) {
                  const x = a[i * 16 + 12],
                    y = a[i * 16 + 13],
                    z = a[i * 16 + 14];
                  if (Math.hypot(x - p.x, z - p.z) < 10) {
                    near++;
                    if (y - p.y < -0.2) low++;
                  }
                }
                if (near)
                  out.push({ mesh: m.name, parent: m.parent?.name ?? '', count: m.count, capacity: m.instanceMatrix.count, low, near });
              });
              const props = [...g.world.entities.iterate()].filter(
                e => e.droppedProp && Math.hypot(e.transform.x - p.x, e.transform.z - p.z) < 10,
              ).length;
              const holders = [...g.world.entities.iterate()].filter(
                e => e.appearance?.handProp && e.health.current > 0 && Math.hypot(e.transform.x - p.x, e.transform.z - p.z) < 10,
              ).length;
              return { tick: g.world.tick, courier: { ...p }, droppedPropsNear: props, liveHoldersNear: holders, batches: out };
            }),
            null,
            1,
          ),
        );
      if (
        process.env.PLAYTEST_MESH_BISECT === '1' &&
        /-t\d+$|checkpoint/.test(name) &&
        Number(name.split('-t').at(-1)) >= Number(process.env.PLAYTEST_MESH_BISECT_MIN_TICK ?? 0)
      )
        await (await import('./mesh-bisect')).meshBisect(page, o.out, file.replace(/\.jpg$/, ''));
      // Reveal diagnostics beside each capture (courier, camera, see-through cut placements, foreground state).
      if (process.env.PLAYTEST_REVEAL_AUDIT === '1')
        writeFileSync(
          join(o.out, file.replace(/\.jpg$/, '.json')),
          JSON.stringify(
            await page.evaluate(() => {
              const g = (window.__SCENE__ as unknown as { game: Game }).game as unknown as {
                world: Game['world'];
                clock: { paused: boolean };
                view: {
                  districts?: { seeThroughAudit(): unknown };
                  view: { getState(): unknown };
                  marker?: import('three/webgpu').Group;
                  courierForeground?: boolean;
                };
              };
              const p = g.world.entities.get(1)!.transform,
                a = window.__SS__!;
              const render = a.getState().render as { backend: string; quality: string; healthBars?: unknown };
              const figures = new Map(a.crowdFigures().map(f => [f.id, f]));
              const bodies = [...g.world.entities.iterate()]
                .filter(e => e.health.current <= 0 && Math.hypot(e.transform.x - p.x, e.transform.z - p.z) <= 12)
                .slice(0, 30)
                .map(e => ({
                  id: e.id,
                  archetype: e.archetype,
                  at: { ...e.transform },
                  corpse: !!e.corpse,
                  state: e.infected?.state,
                  lod: figures.get(e.id)?.lod,
                  clip: figures.get(e.id)?.clip,
                  drawn: figures.get(e.id)?.drawn,
                }));
              const followers = (window.__playtestCompanion(g.world).roster ?? [])
                .filter(r => r.status === 'following')
                .map(r => {
                  const e = g.world.entities.get(r.id)!,
                    figure = figures.get(r.id);
                  return {
                    id: e.id,
                    hp: e.health.current,
                    at: { ...e.transform },
                    state: e.civilian?.state,
                    knockedUntil: e.civilian?.knockedUntil,
                    clip: figure?.clip,
                    lod: figure?.lod,
                    drawn: figure?.drawn,
                    joints: figure?.joints,
                  };
                });
              const cue = document.querySelector<HTMLElement>('[data-testid=survivor-world-cue]'),
                box = cue?.getBoundingClientRect();
              const alarmCue = cue
                ? {
                    text: cue.innerText,
                    hidden: cue.hidden,
                    alarm: cue.dataset.alarm,
                    opacity: getComputedStyle(cue).opacity,
                    box: box && { x: box.x, y: box.y, width: box.width, height: box.height },
                  }
                : null;
              const marker = g.view.marker,
                mission = g.world.systems.missions;
              const hud = (id: string) => {
                const e = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
                return e
                  ? {
                      text: e.textContent,
                      visible: !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden',
                      style: e.getAttribute('style'),
                    }
                  : null;
              };
              const objective = {
                markerId: mission?.state.marker,
                authoredAnchors: mission?.def.anchors,
                activeSteps: mission?.def.steps
                  .filter(s => mission.state.steps[s.id].status === 'active')
                  .map(s => ({ id: s.id, anchor: s.anchor, started: mission.state.steps[s.id].started })),
                marker: marker && {
                  visible: marker.visible,
                  position: marker.getWorldPosition(marker.position.clone()).toArray(),
                  children: marker.children.map(c => ({
                    visible: c.visible,
                    position: c.getWorldPosition(c.position.clone()).toArray(),
                  })),
                },
                tracker: hud('mission-tracker'),
                pin: hud('mission-marker'),
                minimap: hud('minimap-objective'),
                route: hud('minimap-route'),
              };
              const companions = [...g.world.entities.iterate()]
                .filter(e => !!e.companion)
                .map(e => ({
                  id: e.id,
                  archetype: e.archetype,
                  health: { ...e.health },
                  hidden: !!e.hidden,
                  passengerOf: e.passengerOf,
                  state: e.companion?.state,
                  transform: { ...e.transform },
                }));
              const vehicles = [...(g.world.systems.vehicles?.cars.values() ?? [])]
                .filter(
                  c =>
                    c.entity.id === g.world.systems.vehicles?.active ||
                    c.entity.vehicle?.driver != null ||
                    (c.entity.vehicle?.attached.length ?? 0) > 0 ||
                    (c.entity.vehicle?.passengers?.length ?? 0) > 0,
                )
                .map(c => ({
                  id: c.entity.id,
                  archetype: c.entity.archetype,
                  transform: { ...c.entity.transform },
                  vehicle: c.entity.vehicle,
                }));
              return {
                tick: g.world.tick,
                objective,
                companions,
                vehicles,
                alarmCue,
                paused: g.clock.paused,
                backend: render.backend,
                quality: render.quality,
                healthBars: render.healthBars,
                bodies,
                followers,
                player: { x: p.x, y: p.y, z: p.z },
                camera: g.view.view.getState(),
                audit: g.view.districts?.seeThroughAudit(),
                courierForeground: g.view.courierForeground,
              };
            }),
            null,
            1,
          ),
        );
    } catch {
      /* page busy */
    } finally {
      if (resume) await page.evaluate(() => window.__SS__!.resume()).catch(() => undefined);
    }
    return file;
  };
  const photoPresentation = () =>
    page.evaluate(() => {
      const a = window.__SS__!,
        render = a.getState().render as { camera: { zoom: number; targetZoom: number }; quality: string; healthBars?: unknown };
      const world = (window as unknown as { __SCENE__: { game: Game } }).__SCENE__.game.world;
      const followedActors = [...world.entities.iterate()]
        .filter(
          e =>
            e.id !== 1 &&
            !e.companion &&
            !e.hidden &&
            !e.infection &&
            !e.infected &&
            !e.corpse &&
            e.health.current > 0 &&
            (e.civilian?.survivor?.mode === 'follow' || e.civilian?.ally?.follow?.targetId === 1 || e.escort?.state === 'follow'),
        )
        .map(e => ({ id: e.id, hp: e.health.current, maxHp: e.health.max }));
      const courier = world.entities.get(1)?.survivor;
      return {
        captureTick: world.tick,
        actualZoom: render.camera.zoom,
        targetZoom: render.camera.targetZoom,
        actualQuality: render.quality,
        survivor: courier && { variant: courier.variant, gearTier: courier.gearTier },
        healthBars: render.healthBars,
        followedActors,
      };
    });

  return { capture, photoPresentation };
}
