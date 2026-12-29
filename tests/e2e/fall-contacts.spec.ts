import { boot, expect, test, testUrl } from './fixtures';

// QA248. Runner starts 0.85 m from the face, looking back at a shotgun 2.5 m away.
const spots = [
  { level: 'L4', name: 'counter', x: -23.95, z: 0.2, dx: -1, dz: 0 },
  { level: 'L4', name: 'generator', x: -21.4, z: 7.82, dx: 0, dz: -1 },
  { level: 'L10', name: 'end wall', x: 526.05, z: 2.695, dx: -1, dz: 0 },
  { level: 'L10', name: 'rail', x: 528.8, z: -5.45, dx: 0, dz: -1 },
  { level: 'L1', name: 'shelter', x: -69.1, z: -5.6, dx: 0, dz: -1 },
  { level: 'L7', name: 'parked APC', x: 255.9131, z: 7.0395, dx: -1, dz: 0 },
  { level: 'L7', name: 'barrier', x: 288.8, z: 15.2, dx: 1, dz: 0 },
];

for (const tier of ['high', 'low'] as const)
  test(`QA248 drawn fall joints stay outside solids (${tier})`, async ({ page }) => {
    test.setTimeout(240_000);
    await boot(page, testUrl.replace('high', tier) + '&scenelab=1');
    for (const spot of spots) {
      const result = await page.evaluate(
        async ({ level, name, x, z, dx, dz, tier }) => {
          const a = window.__SS__!;
          const game = window.__SCENE__!.game;
          if (game.world.scenario !== level) {
            a.settings.set({ quality: tier });
            await a.loadLevel(level, { seed: 1 });
            a.pause();
            if (a.missions.state()!.phase === 'briefing') a.missions.begin();
            a.cheats.god(true);
            a.debug.figureJoints(true);
            await a.step(level === 'L4' ? 2130 : 30);
          }
          if (game.quality.tier !== tier) throw Error('Wrong quality tier');
          const world = game.world;
          const origin = { x: x - dx * 2.5, z: z - dz * 2.5 };
          // Match the second L7 shot (runner #109 at tick 315) after the APC fall.
          if (name === 'barrier') await a.step(315 - world.tick - 59);
          a.teleport(1, origin);
          await a.step(57);
          const id = a.spawn('infected.runner', { x, z }, { state: 'chase', yaw: Math.atan2(dz, -dx) });
          await a.step(2);
          // Apply the same shot on a fixed tick, independent of OS mouse scheduling.
          world.systems.combat!.damage.apply({
            sourceId: 1,
            targetId: id,
            attackId: name === 'barrier' ? 2 : 1,
            actionId: 'weapon.shotgun',
            type: 'bullet',
            direction: { x: dx, z: dz },
            origin,
            base: 240,
            multiplier: 1,
            knockback: 1.8,
            stagger: 0.65,
          });
          const e = world.entities.get(id)!;
          if (!e.body?.lying || e.health.current > 0) throw Error('Shot did not produce a downed body');
          let peak = -Infinity,
            worst = '',
            rest = -Infinity,
            face = false;
          for (let tick = 1; tick <= 96; tick++) {
            // PostFX can otherwise reuse the preceding render within a single RAF.
            game.view.renderer.nextNodeFrame();
            await a.step(1);
            const joints = a.crowdFigures().find(f => f.id === id && f.drawn)?.joints;
            if (!joints?.head || !joints.hip) throw Error(`Missing render sample #${id} at ${world.tick}`);
            // Read the gameplay boxes independently of the presentation contact solver.
            world.systems.infected!.infectedNav.visitSolids(x, z, 2, (wall, key) => {
              if (
                wall.routeOnly ||
                wall.navOnly ||
                wall.y + wall.halfY <= e.transform.y - 0.6 ||
                wall.y - wall.halfY >= e.transform.y + 0.65
              )
                return;
              const b = wall.navFootprint ?? wall;
              const c = Math.cos(wall.navFootprint?.yaw ?? 0),
                s = Math.sin(wall.navFootprint?.yaw ?? 0);
              const depth = (u: number, v: number) => Math.min(b.halfX - Math.abs(u * c - v * s), b.halfZ - Math.abs(u * s + v * c));
              if (Math.abs(depth(x + 0.85 * dx - b.x, z + 0.85 * dz - b.z)) < 0.01) face = true;
              for (const [part, [jx, jy, jz]] of Object.entries(joints)) {
                const d = Math.min(depth(jx - b.x, jz - b.z), wall.halfY - Math.abs(jy - wall.y));
                if (tick >= 60) rest = Math.max(rest, d);
                if (d > peak) {
                  peak = d;
                  worst = `${part} against ${key} at ${world.tick}`;
                }
              }
            });
          }
          return { face, peak, rest, worst };
        },
        { ...spot, tier },
      );
      const label = `${spot.level} ${spot.name} ${result.worst}`;
      console.log(label, result);
      expect(result.face, label).toBe(true);
      expect(Number.isFinite(result.rest), label).toBe(true);
      expect.soft(result.rest, label).toBeLessThanOrEqual(0.02);
      expect.soft(result.peak, label).toBeLessThanOrEqual(0.02);
    }
  });
