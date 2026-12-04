/** Vehicle-contact motion diagnostic. Run under e2e-lock with SCENE_PORT=49xx. */
import { mkdirSync } from 'node:fs';
import { SceneSession, readSpec, stopServer, writeJson } from './session';
import type { Game } from '../../src/game/Game';
import type { CrowdFootwork } from '../../src/render/characters/CrowdLocomotion';
import { airborneFootTrack, footYaw, summarizeMotion } from '../../src/debug/scenelab/motion';
const out = 'test-results/s83-vehicleslide/native-contact';
mkdirSync(out, { recursive: true });
const scenes = ['ram', 'surrounded', 'clinging', 'push', 'prop-push', 'prop-momentum', 'reach-recovery', 'ram-survivor'];
if (process.env.VEHICLE_MOTION_SCENE && !scenes.includes(process.env.VEHICLE_MOTION_SCENE)) throw new Error('Unknown VEHICLE_MOTION_SCENE');
try {
  for (const tier of ['high', 'low'] as const) {
    const session = new SceneSession({ tier });
    try {
      await session.open();
      for (const name of scenes.filter(name => !process.env.VEHICLE_MOTION_SCENE || name === process.env.VEHICLE_MOTION_SCENE)) {
        await session.load(readSpec(`tests/scenes/l9-apc/${name}.json`));
        await session.ready();
        // Match the production vehicle AI path; Scene Lab's L1 search controller
        // otherwise walks away from a hidden driver instead of pursuing the hull.
        await session.page.evaluate(forceCheap => {
          const game = (window.__SCENE__ as unknown as { game: Game }).game,
            w = game.world;
          if (forceCheap) {
            const footwork = (game.view as unknown as { actors: { crowd: { footwork: CrowdFootwork } | null } }).actors.crowd?.footwork;
            if (!footwork) throw new Error('Missing crowd footwork');
            // Exhaust the presentation budget, never actor stats or physics.
            footwork.cap = 0;
          }
          for (const e of w.systems.infected!.active) {
            delete e.infected!.human;
            e.infected!.state = 'chase';
          }
          const probe = window as unknown as {
            __s83Rams: { tick: number; id: number; distance: number; health: number }[];
            __s83PropImpulses: { tick: number; prop: string; magnitude: number; nearbyInfected: number[] }[];
            __s83Knockback?: Game['world']['knockback']['apply'];
            __s83Shoves: { tick: number; id: number; distance: number }[];
          };
          probe.__s83Shoves = [];
          probe.__s83PropImpulses = [];
          probe.__s83Rams = [];
          for (const prop of w.systems.props?.items ?? []) {
            const applyImpulse = prop.body.applyImpulse.bind(prop.body);
            prop.body.applyImpulse = (impulse, wake) => {
              const magnitude = Math.hypot(impulse.x, impulse.z);
              if (magnitude > 0)
                probe.__s83PropImpulses.push({
                  tick: w.tick,
                  prop: prop.id,
                  magnitude,
                  nearbyInfected: w.systems
                    .infected!.active.filter(
                      e =>
                        e.health.current > 0 &&
                        Math.hypot(e.transform.x - prop.pose.p[0], e.transform.z - prop.pose.p[2]) <= prop.radius + 0.4,
                    )
                    .map(e => e.id),
                });
              applyImpulse(impulse, wake);
            };
          }
          const knockback = (probe.__s83Knockback ??= w.knockback.apply.bind(w.knockback));
          w.knockback.apply = (entity, direction, impulse, ticks) => {
            const x = entity.transform.x,
              z = entity.transform.z;
            knockback(entity, direction, impulse, ticks);
            // Vehicles' overlap resolver issues this exact authored nudge.
            // Record its actual resolved displacement, including blocked nudges.
            if (entity.infected && impulse === 0.12)
              probe.__s83Shoves.push({ tick: w.tick, id: entity.id, distance: Math.hypot(entity.transform.x - x, entity.transform.z - z) });
            if (entity.infected && impulse >= 3)
              probe.__s83Rams.push({
                tick: w.tick,
                id: entity.id,
                distance: Math.hypot(entity.transform.x - x, entity.transform.z - z),
                health: entity.health.current,
              });
          };
        }, name === 'reach-recovery');
        const cells: { frame: number; jpeg: Buffer }[] = [];
        const attachmentTrack = [];
        const cheapFrames: number[] = [];
        const ramEvidence: {
          tick: number;
          id: number;
          health: number;
          speed: number;
          clip: string | null;
          phase: number | null;
          reactionHeavy: boolean;
          slideActive: boolean;
        }[] = [];
        for (let frame = 1; frame <= 300; frame++) {
          if (name === 'prop-momentum' && frame === 1)
            await session.page.evaluate(() => {
              const w = (window.__SCENE__ as unknown as { game: Game }).game.world;
              const prop = w.systems.props!.items[0];
              if (!prop || !w.systems.props!.kick(prop.entityId, { x: 1, z: 0 }))
                throw new Error('Momentum fixture must launch a kickable prop');
            });
          await session.step(1);
          if (name === 'ram-survivor')
            ramEvidence.push(
              ...(await session.page.evaluate(() => {
                const game = (window.__SCENE__ as unknown as { game: Game }).game,
                  w = game.world;
                const hits = w.events.events().filter(e => e.type === 'combat.hit' && e.actionId === 'vehicle.military-apc');
                return w.systems
                  .infected!.active.filter(e => e.health.current > 0 && hits.some(h => h.type === 'combat.hit' && h.targetId === e.id))
                  .map(e => ({
                    tick: w.tick,
                    id: e.id,
                    health: e.health.current,
                    speed: e.motion?.speed ?? 0,
                    clip: game.view.crowdFigures().find(f => f.id === e.id)?.clip ?? null,
                    phase: game.view.crowdFigures().find(f => f.id === e.id)?.phase ?? null,
                    reactionHeavy: !!e.combat?.reaction?.heavy,
                    slideActive: !!e.knockbackSlide,
                  }));
              })),
            );
          if (name === 'reach-recovery')
            cheapFrames.push(
              await session.page.evaluate(() => {
                const game = (window.__SCENE__ as unknown as { game: Game }).game;
                const footwork = (game.view as unknown as { actors: { crowd: { footwork: CrowdFootwork } | null } }).actors.crowd?.footwork;
                return footwork?.cap === 0 ? [...footwork.far.keys()].filter(id => game.world.entities.get(id)?.infected).length : 0;
              }),
            );
          if (name === 'clinging')
            attachmentTrack.push(
              await session.page.evaluate(() => {
                const w = (window.__SCENE__ as unknown as { game: Game }).game.world;
                const car = [...w.systems.vehicles!.cars.values()][0].entity,
                  p = car.transform;
                const c = Math.cos(p.yaw),
                  s = Math.sin(p.yaw);
                return {
                  tick: w.tick,
                  car: { x: p.x, y: p.y, z: p.z, yaw: p.yaw },
                  actors: w.systems.infected!.active.map(e => ({
                    id: e.id,
                    attached: e.attachedTo === car.id,
                    along: (e.transform.x - p.x) * c - (e.transform.z - p.z) * s,
                    side: (e.transform.x - p.x) * s + (e.transform.z - p.z) * c,
                    height: e.transform.y - p.y,
                    speed: e.motion?.speed ?? null,
                  })),
                };
              }),
            );
          if (
            tier === 'high' &&
            ((name === 'surrounded' && frame >= 140 && frame <= 145) || (name === 'reach-recovery' && frame >= 146 && frame <= 151))
          ) {
            await session.ready();
            cells.push({
              frame,
              jpeg: await session.page.screenshot({ type: 'jpeg', quality: 85, clip: { x: 400, y: 180, width: 480, height: 360 } }),
            });
          }
        }
        if (cells.length) await session.makeSheet(cells, `${out}/${name === 'surrounded' ? 'apc' : 'reach-recovery'}-consecutive.jpg`, 480);
        const metrics = await session.metrics();
        const propMotion = await session.page.evaluate(() => {
          const w = (window.__SCENE__ as unknown as { game: Game }).game.world;
          return (w.systems.props?.items ?? []).map(p => ({
            id: p.id,
            travelM: Math.hypot(p.pose.p[0] - p.home.p[0], p.pose.p[2] - p.home.p[2]),
          }));
        });
        const shoves = await session.page.evaluate(
          () => (window as unknown as { __s83Shoves: { tick: number; id: number; distance: number }[] }).__s83Shoves,
        );
        const rams = await session.page.evaluate(
          () => (window as unknown as { __s83Rams: { tick: number; id: number; distance: number; health: number }[] }).__s83Rams,
        );
        const events = await session.page.evaluate(() => {
          const w = (window.__SCENE__ as unknown as { game: Game }).game.world;
          return w.events.events().filter(e => e.type.startsWith('vehicle.') || e.type === 'combat.hit');
        });
        const runOverBodies = await session.page.evaluate(() => {
          const w = (window.__SCENE__ as unknown as { game: Game }).game.world;
          return [...w.entities.iterate()]
            .filter(e => e.infected)
            .map(e => ({ id: e.id, hp: e.health.current, corpse: !!e.corpse, squashed: !!e.squashed }));
        });
        const propImpulses = await session.page.evaluate(
          () =>
            (window as unknown as { __s83PropImpulses: { tick: number; prop: string; magnitude: number; nearbyInfected: number[] }[] })
              .__s83PropImpulses,
        );
        const actors = Object.entries(metrics.actors).filter(([id]) => id.startsWith('infected'));
        const shoveWindows = shoves.map(shove => {
          const actor = actors.find(([, actor]) => actor.entity === shove.id);
          const samples = (actor?.[1].track ?? []).filter(f => f.frame >= shove.tick - 2 && f.frame <= shove.tick + 6);
          return {
            ...shove,
            actor: actor?.[0] ?? null,
            from: shove.tick - 2,
            to: shove.tick + 6,
            frames: samples.length,
            clips: [...new Set(samples.map(f => f.clip))],
            motion: summarizeMotion(
              samples.map(f => ({ ...f, feet: f.feet.map(foot => ({ ...foot, yaw: footYaw(foot.heel, foot.toe) })) })),
            ),
          };
        });
        const airborneChecks =
          name === 'clinging'
            ? actors.map(([id, actor]) => {
                const proof = airborneFootTrack(
                  (actor.track ?? []).filter(f => f.frame >= 181 && f.frame <= 300),
                  120,
                  2,
                );
                return { actor: id, ...proof, pass: proof.complete && proof.clearanceMinCm >= 1.2 && proof.travelMinM >= 2 };
              })
            : [];
        const boardingChecks =
          name === 'clinging'
            ? actors.map(([id, actor]) => ({
                actor: id,
                pass:
                  actor.drawnFrames === 300 &&
                  actor.track?.length === 300 &&
                  actor.track.every(
                    f =>
                      Number.isFinite(f.floor) &&
                      f.feet.length === 2 &&
                      f.feet.every(foot => [foot.heel, foot.toe].every(point => point.length === 3 && point.every(Number.isFinite))),
                  ) &&
                  (actor.motion.slideP95Cm === null
                    ? actor.motion.contacts === 0
                    : actor.motion.slideP95Cm <= 5 && actor.motion.slideMaxCm <= 15),
              }))
            : [];
        const checks = actors.map(([id, actor]) => ({
          actor: id,
          contacts: actor.motion.contacts,
          p95Cm: actor.motion.slideP95Cm,
          maxCm: actor.motion.slideMaxCm,
          pass:
            actor.motion.contacts >= 5 && actor.motion.slideP95Cm !== null && actor.motion.slideP95Cm <= 5 && actor.motion.slideMaxCm <= 15,
        }));
        const runOverIds = events.flatMap(e => (e.type === 'vehicle.infected-hit' && e.runOver ? [e.targetId] : []));
        const runOverProven =
          runOverIds.length >= 6 &&
          runOverIds.every(id =>
            events.some(
              e =>
                e.type === 'combat.hit' && e.targetId === id && e.actionId === 'vehicle.military-apc' && e.amount > 0 && e.knockback === 0,
            ),
          );
        const contactProven =
          name === 'prop-momentum'
            ? events.some(e => e.type === 'combat.hit' && e.actionId === 'prop.momentum')
            : name === 'prop-push'
              ? propMotion.some(p => p.travelM >= 0.2) && propImpulses.some(p => p.nearbyInfected.length > 0)
              : ['push', 'reach-recovery', 'ram', 'ram-survivor'].includes(name)
                ? runOverProven
                : name === 'clinging'
                  ? events.some(e => e.type === 'vehicle.grabbed')
                  : events.filter(e => e.type === 'vehicle.attack-windup').length >= 4 &&
                    events.some(e => e.type === 'vehicle.durability-hit');
        let vehicleTravelM = 0;
        for (let i = 1; i < attachmentTrack.length; i++)
          vehicleTravelM += Math.hypot(
            attachmentTrack[i].car.x - attachmentTrack[i - 1].car.x,
            attachmentTrack[i].car.z - attachmentTrack[i - 1].car.z,
          );
        const movingAttachmentProven = name !== 'clinging' || vehicleTravelM >= 2;
        const motionProven =
          name === 'clinging'
            ? airborneChecks.length === 4 && airborneChecks.every(check => check.pass) && boardingChecks.every(check => check.pass)
            : checks.every(check => check.pass);
        const cheapProven = name !== 'reach-recovery' || cheapFrames.filter(count => count === 6).length >= 120;
        const livingRamProven =
          name === 'ram-survivor'
            ? ramEvidence.some(e => e.health > 0 && e.reactionHeavy)
            : !['ram', 'push', 'reach-recovery'].includes(name) ||
              runOverIds.every(id => runOverBodies.some(body => body.id === id && body.hp === 0 && body.corpse && body.squashed));
        const pass =
          contactProven && cheapProven && livingRamProven && movingAttachmentProven && motionProven && session.errors.length === 0;
        if (!pass) process.exitCode = 1;
        writeJson(`${out}/${tier}-${name}.json`, {
          pass,
          contactProven,
          runOverProven,
          runOverBodies,
          cheapProven,
          livingRamProven,
          ramEvidence,
          rams,
          cheapFrames,
          movingAttachmentProven,
          vehicleTravelM,
          checks,
          airborneChecks,
          boardingChecks,
          metrics,
          events,
          attachmentTrack,
          shoves,
          shoveWindows,
          propMotion,
          propImpulses,
        });
        console.log(
          JSON.stringify({
            tier,
            name,
            events: events.length,
            actors: Object.fromEntries(
              Object.entries(metrics.actors)
                .filter(([id]) => id.startsWith('infected'))
                .map(([id, actor]) => [id, actor.motion]),
            ),
          }),
        );
      }
    } finally {
      await session.close();
    }
  }
} finally {
  stopServer();
}
