/** combat-body (PO 2026-12-19): hit zones, sever rules, lost-limb gameplay and body-state persistence (death, rise,
 * checkpoint restore, save/load). Rules and schema: docs/reports/combat-body/README.md. */
import { afterEach, describe, expect, test } from 'vitest';
import { phaseOf } from '../../src/core/agent';
import { keyed } from '../../src/sim/world/AgentKeys';
import { allyState } from '../../src/sim/npc/types';
import { SimWorld } from '../../src/sim/root/SimWorld';
import type { EntitySnapshot, GameEvent } from '../../src/sim/world/types';
import type { DamageEvent } from '../../src/sim/combat/Damage';
import { hitZone } from '../../src/sim/combat/hitZone';
import { severFor, severable } from '../../src/sim/combat/severRules';
import { canGrab, crawling, cut, gait, isMissing, oneHanded, piece, transferBody, wound } from '../../src/sim/body/bodyState';
import type { ResolvedHit, BodySeveredEvent } from '../../src/sim/combat/BodyDamage';
import { lostLimbGameplay, severClassOf, severRules } from '../../src/data/bodyDamage';
import { moveAgent } from '../../src/sim/locomotion/AgentMotion';
import { resolve as resolveStrike } from '../../src/sim/ai/infected/melee';
import { yieldToDownedCourier } from '../../src/sim/ai/infected/courierYield';
import { migrateBodyState } from '../../src/sim/progression/Save';
import { testInternals } from '../../src/sim/missions/Mission';
import { actionDeadlines } from '../../src/sim/combat/actionDeadlines';
import { loadLevel } from '../qa/invariants/world';
import type { CoverWall } from '../../src/sim/combat/HitQuery';
import { boxContact, type SolidBox } from '../../src/sim/world/SolidGeometry';
import { getUpS, knockdownS } from '../../src/data/motionTimings';
import { embedded } from '../../src/sim/combat/fallModel';
import { feetPlanted } from '../../src/sim/body/motion';
import { ticks } from '../../src/core/maths';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds) w.dispose();
  worlds.length = 0;
});
async function arena(seed = 1): Promise<SimWorld> {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('horde-arena', seed);
  w.systems.combat!.damage.god = true;
  return w;
}
const step = (w: SimWorld, n: number) => {
  for (let i = 0; i < n; i++) w.update();
};
/** A plain upright runner snapshot facing +x (yaw 0: right side is +z). */
function body(over: Partial<EntitySnapshot> = {}): EntitySnapshot {
  return {
    id: 7,
    kind: 'infected',
    archetype: 'infected.runner',
    faction: 'infected',
    health: { current: 40, max: 40 },
    transform: { x: 0, y: 0.7, z: 0, yaw: 0 },
    infected: { recoverAt: -1 } as EntitySnapshot['infected'],
    combat: { radius: 0.35, armor: 0, shield: false, staggerUntil: 0, attacking: false, damageMultiplier: 1, statuses: [] },
    ...over,
  };
}
const shot = (over: Partial<DamageEvent> = {}): DamageEvent => ({
  attackId: 3,
  actionId: 'weapon.assault-rifle',
  sourceId: 1,
  targetId: 7,
  origin: { x: -5, z: 0 },
  direction: { x: 1, z: 0 },
  base: 26,
  multiplier: 1,
  type: 'bullet',
  knockback: 0,
  stagger: 0,
  ...over,
});
const courier = body({ id: 1, kind: 'player', archetype: 'player', faction: 'player', transform: { x: -5, y: 0.7, z: 0, yaw: 0 } });

describe('hit zones', () => {
  test('deterministic per (seed, tick, attack, source, victim) and independent of call order', () => {
    const a = hitZone(1, 100, shot(), body(), courier),
      b = hitZone(1, 100, shot(), body(), courier);
    expect(a).toEqual(b);
    const zones = new Set(Array.from({ length: 40 }, (_, i) => hitZone(1, 100 + i, shot(), body(), courier).zone));
    expect(zones.size, 'the seeded spread reaches several zones').toBeGreaterThan(2);
  });
  test('a shot ray passing the victim on its right lands on the right arm; level shots never reach the head up close', () => {
    // Victim faces +x toward... the shooter stands at -x, so the victim's right is +z. Ray 0.3 m to +z of the centre.
    const right = shot({ origin: { x: -5, z: 0.3 }, aim: { x: 1, y: 0, z: 0 } });
    let arms = 0,
      heads = 0;
    for (let t = 0; t < 60; t++) {
      const r = hitZone(1, t, right, body(), courier);
      expect(r.zone).not.toBe('armL');
      if (r.zone === 'armR') arms++;
      if (r.zone === 'head') heads++;
      expect(r.point.z).toBeGreaterThan(0.2);
    }
    expect(arms, 'outer-half shots are arm hits unless they drop to the legs or rise to the head').toBeGreaterThan(30);
    expect(heads, 'level shots from the hip rarely reach the head').toBeLessThan(10);
  });
  test('a rising shot reaches the head; a kick is a leg hit; a crawling attacker bites low', () => {
    const up = hitZone(1, 5, shot({ aim: { x: 1, y: 0.12, z: 0 } }), body(), courier);
    expect(up.heightM).toBeGreaterThan(1.5);
    expect(up.zone).toBe('head');
    expect(up.direction.y).toBeGreaterThan(0);
    for (let t = 0; t < 30; t++) {
      const kick = hitZone(1, t, shot({ type: 'melee', actionId: 'weapon.kick', aim: undefined, origin: { x: -1, z: 0 } }), body(), courier);
      expect(kick.zone === 'legL' || kick.zone === 'legR', `kick at ${kick.heightM.toFixed(2)} m`).toBe(true);
    }
    const crawler = body({ id: 9, body: { v: 1, missing: ['legL', 'legR'], wounds: [] } });
    const bite = hitZone(1, 3, shot({ type: 'melee', actionId: 'infected.runner', sourceId: 9, targetId: 1, aim: undefined, origin: { x: 1, z: 0 } }), courier, crawler);
    expect(bite.heightM).toBeLessThan(0.45);
  });
  test('lying bodies take every hit near the ground', () => {
    const down = body({ health: { current: 0, max: 40 } });
    for (let t = 0; t < 20; t++) {
      const r = hitZone(1, t, shot(), down, courier);
      expect(r.prone).toBe(true);
      expect(r.heightM).toBeLessThanOrEqual(0.45);
    }
  });
});

describe('sever rules', () => {
  const zoneOf = (zone: 'armL' | 'legR' | 'head' | 'torso', distanceM = 1) => ({ ...hitZone(1, 1, shot(), body(), courier), zone, distanceM });
  const machete = (attackId: number) => shot({ actionId: 'weapon.machete', type: 'melee', attackId, aim: undefined });
  test('a machete arm hit above the threshold severs some of the time, below it never', () => {
    let cuts = 0;
    for (let i = 0; i < 200; i++) {
      const parts = severFor(1, 10, machete(i), body(), zoneOf('armL'), 1, false);
      if (parts.length) {
        cuts++;
        expect(parts[0]).toMatch(/^(hand|foreArm|arm)L$/);
      }
      expect(severFor(1, 10, machete(i), body(), zoneOf('armL'), severRules.blade.minFraction - 0.01, false)).toEqual([]);
    }
    expect(cuts / 200).toBeGreaterThan(severRules.blade.arm.chance - 0.12);
    expect(cuts / 200).toBeLessThan(severRules.blade.arm.chance + 0.12);
  });
  test('the head only comes off on a killing hit; rifles only sever up close; fire and bats never sever', () => {
    let heads = 0;
    for (let i = 0; i < 100; i++) {
      expect(severFor(1, 10, machete(i), body(), zoneOf('head'), 2, false)).toEqual([]);
      if (severFor(1, 10, machete(i), body(), zoneOf('head'), 2, true).includes('head')) heads++;
      expect(severFor(1, 10, shot({ attackId: i }), body(), zoneOf('legR', 9), 1, false), 'rifle beyond 6 m').toEqual([]);
      expect(severFor(1, 10, shot({ attackId: i, actionId: 'weapon.bat', type: 'melee' }), body(), zoneOf('armL'), 2, true)).toEqual([]);
      expect(severFor(1, 10, shot({ attackId: i, type: 'status', fire: true }), body(), zoneOf('armL'), 2, true)).toEqual([]);
    }
    expect(heads).toBeGreaterThan(15);
    expect(severable(body({ archetype: 'infected.alpha' }))).toBe(true);
    expect(severable(body({ archetype: 'infected.dog' }))).toBe(false);
    expect(severable(body())).toBe(true);
  });
  test('the handgun bullet profile has no sever class (handgun, pistol, machine-gun, army-mg)', () => {
    for (const actionId of ['weapon.handgun', 'weapon.pistol', 'weapon.machine-gun', 'weapon.army-mg']) {
      expect(severClassOf[actionId]).toBeUndefined();
      for (let i = 0; i < 100; i++)
        expect(
          severFor(1, 10, shot({ actionId, attackId: i }), body(), zoneOf('armL'), 1, true),
          `${actionId} never severs limbs`,
        ).toEqual([]);
    }
  });
  test('a fresh Alpha requires the full health-scaled threshold and a lethal hit for the head', () => {
    for (const max of [300, 450, 3000]) {
      const alpha = body({ archetype: 'infected.alpha', health: { current: max, max } });
      const threshold = max * severRules.blade.minFraction;
      let heads = 0;
      for (let i = 0; i < 100; i++) {
        expect(severFor(1, 10, machete(i), alpha, zoneOf('armL'), (threshold - 1) / max, false)).toEqual([]);
        expect(severFor(1, 10, machete(i), alpha, zoneOf('head'), threshold / max, false)).toEqual([]);
        if (severFor(1, 10, machete(i), alpha, zoneOf('head'), threshold / max, true).includes('head')) heads++;
      }
      expect(heads).toBeGreaterThan(15);
    }
  });
  test('blasts close to the centre take up to two extremities', () => {
    let any = 0;
    for (let i = 0; i < 100; i++) {
      const parts = severFor(1, 10, shot({ attackId: i, type: 'explosive', actionId: 'weapon.grenade', radius: 5 }), body(), zoneOf('torso', 1), 1, false);
      expect(parts.length).toBeLessThanOrEqual(2);
      if (parts.length) any++;
      expect(severFor(1, 10, shot({ attackId: i, type: 'explosive', actionId: 'weapon.grenade', radius: 5 }), body(), zoneOf('torso', 4), 1, false)).toEqual([]);
    }
    expect(any).toBeGreaterThan(30);
  });
});

describe('body state', () => {
  test('a cut removes its descendants once; a later outer cut folds the earlier one', () => {
    const e = body();
    expect(cut(e, 'handL')).toEqual(['handL']);
    expect(cut(e, 'handL')).toEqual([]);
    expect(piece(e.body, 'armL'), 'the arm piece has no hand left').toEqual(['armL', 'foreArmL']);
    expect(cut(e, 'armL')).toEqual(['armL', 'foreArmL']);
    expect(e.body!.missing).toEqual(['armL']);
    expect(isMissing(e.body, 'handL')).toBe(true);
    expect(cut(e, 'foreArmL'), 'no second forearm from a missing arm').toEqual([]);
  });
  test('gameplay: limp, crawl, one-handed, armless', () => {
    const e = body();
    expect(gait(e)).toBe(1);
    cut(e, 'shinL');
    expect(gait(e)).toBe(lostLimbGameplay.limpSpeed);
    expect(crawling(e)).toBe(false);
    cut(e, 'legR');
    expect(gait(e)).toBe(lostLimbGameplay.crawlSpeed);
    expect(crawling(e)).toBe(true);
    expect(oneHanded(e)).toBe(false);
    cut(e, 'foreArmR');
    expect(oneHanded(e)).toBe(true);
    expect(canGrab(e)).toBe(true);
    cut(e, 'handL');
    expect(canGrab(e)).toBe(false);
    const heir = body({ id: 8 });
    transferBody(e, heir);
    expect(heir.body).toEqual(e.body);
  });
});

describe('in the sim', () => {
  test('a crawling body moves at the crawl share of an intact one; armless strikes never hold', async () => {
    const w = await arena();
    const ai = w.systems.infected!;
    const intact = w.entities.get(ai.spawn('infected.runner', { x: 6, z: 6 }))!,
      legless = w.entities.get(ai.spawn('infected.runner', { x: 6, z: 9 }))!;
    cut(legless, 'legL');
    cut(legless, 'legR');
    const x0 = intact.transform.x,
      x1 = legless.transform.x;
    for (let i = 1; i <= 60; i++) {
      moveAgent(intact, 2, 0, ai.infectedNav, w.tick + i);
      moveAgent(legless, 2, 0, ai.infectedNav, w.tick + i);
    }
    const ratio = (legless.transform.x - x1) / (intact.transform.x - x0);
    expect(intact.transform.x - x0).toBeGreaterThan(1);
    expect(ratio).toBeCloseTo(lostLimbGameplay.crawlSpeed, 1);

    const player = w.entities.get(1)!.transform;
    const strike = (armless: boolean) => {
      const e = w.entities.get(ai.spawn('infected.crawler', { x: player.x + 0.6, z: player.z }))!;
      if (armless) {
        cut(e, 'armL');
        cut(e, 'armR');
      }
      Object.assign(e.infected!, { state: 'attack', until: w.tick, activeUntil: w.tick + 120, dx: -1, dz: 0, grabUntil: 0 });
      resolveStrike(ai, e);
      return e.infected!.grabUntil;
    };
    expect(strike(false), 'an armed crawler holds').toBeGreaterThan(w.tick);
    expect(strike(true), 'an armless crawler only bites').toBe(0);
  });

  test('a machete record carries the join key, zone and outcome; cut parts become records; the body rises unchanged', async () => {
    const w = await arena();
    const ai = w.systems.infected!;
    const records: ResolvedHit[] = [],
      severed: BodySeveredEvent[] = [];
    w.events.on('combat.resolved', (e: GameEvent) => void (e.type === 'combat.resolved' && records.push(e)));
    w.events.on('body.severed', (e: GameEvent) => void (e.type === 'body.severed' && severed.push(e)));
    // Deterministic search: the first attack id whose machete blow on a runner cuts something (seeded, no shared stream).
    let victim: EntitySnapshot | undefined;
    for (let attackId = 1; attackId < 80 && !victim?.body?.missing.length; attackId++) {
      victim = w.entities.get(ai.spawn('infected.runner', { x: 4, z: 4 + (attackId % 8) }))!;
      w.systems.combat!.damage.apply({
        attackId,
        actionId: 'weapon.machete',
        sourceId: 1,
        targetId: victim.id,
        origin: { x: victim.transform.x - 1, z: victim.transform.z },
        direction: { x: 1, z: 0 },
        base: 999,
        multiplier: 1,
        type: 'melee',
        knockback: 0.2,
        stagger: 0.2,
      });
    }
    expect(victim!.body!.missing.length).toBeGreaterThan(0);
    const record = records.at(-1)!;
    expect(record).toMatchObject({ type: 'combat.resolved', sourceId: 1, targetId: victim!.id, actionId: 'weapon.machete', damageType: 'melee' });
    expect(['downed', 'permanent']).toContain(record.outcome);
    expect(record.severed?.length).toBeGreaterThan(0);
    expect(severed.map(s => s.id)).toEqual(expect.arrayContaining(record.severed!));
    expect(severed.at(-1)).toMatchObject({ owner: victim!.id, tick: w.tick });
    expect(w.systems.combat!.damage.body.parts.some(p => p.owner === victim!.id)).toBe(true);
    if (record.outcome === 'downed') {
      expect(record.recoverAt).toBe(victim!.infected!.recoverAt);
      const missing = [...victim!.body!.missing];
      step(w, victim!.infected!.recoverAt - w.tick + 2);
      const risen = w.entities.get(victim!.id)!;
      expect(risen.health.current, 'got up').toBeGreaterThan(0);
      expect(risen.body!.missing, 'rises with the same missing parts').toEqual(missing);
    } else expect(record.headLost).toBe(true);
  });

  test('the record carries the allowed displacement and the landing of a multi-tick shove', async () => {
    const w = await arena();
    const records: ResolvedHit[] = [];
    w.events.on('combat.resolved', (e: GameEvent) => void (e.type === 'combat.resolved' && records.push(e)));
    const e = w.entities.get(w.systems.infected!.spawn('infected.brute', { x: 6, z: 0 }))!;
    w.systems.combat!.damage.apply({
      attackId: 5,
      actionId: 'weapon.shotgun',
      sourceId: 1,
      targetId: e.id,
      origin: { x: 3, z: 0 },
      direction: { x: 1, z: 0 },
      base: 10,
      multiplier: 1,
      type: 'bullet',
      knockback: 1.6,
      stagger: 0.4,
    });
    const r = records.at(-1)!;
    expect(r.outcome).toBe('stagger');
    expect(r.displacement.x).toBeGreaterThan(0.5);
    step(w, 30);
    expect(w.entities.get(e.id)!.transform.x).toBeCloseTo(r.landing.x, 1);
  });

  test('deadlines are read-only views of the running clocks', async () => {
    const w = await arena();
    const d = actionDeadlines(w, 1)!;
    expect(d.id).toBe(1);
    expect(Array.isArray(d.actions) && Array.isArray(d.throws)).toBe(true);
  });
});

describe('persistence', () => {
  test('checkpoint restore and save/load keep body states and loose parts; legacy records migrate', { timeout: 120_000 }, async () => {
    const w = await loadLevel('L1', 1);
    worlds.push(w);
    const ai = w.systems.infected!,
      mission = w.systems.missions!,
      internals = testInternals(mission);
    const e = w.entities.get(ai.spawn('infected.runner', { x: 30, z: 30 }))!;
    cut(e, 'foreArmL');
    w.systems.combat!.damage.body.parts.push({
      id: 99, owner: e.id, part: 'foreArmL', includes: ['foreArmL', 'handL'], tick: w.tick, attackId: 1, actionId: 'weapon.machete',
      x: 30, y: 1, z: 30, vx: 1, vy: 1, vz: 0, yaw: 0,
    });
    internals.checkpoints.set('body-probe', internals.capture());
    cut(e, 'shinR');
    w.systems.combat!.damage.body.parts.length = 0;
    mission.restore('body-probe');
    const restored = w.entities.get(e.id)!;
    expect(restored.body!.missing, 'the abandoned future is discarded').toEqual(['foreArmL']);
    expect(w.systems.combat!.damage.body.parts.map(p => p.id)).toEqual([99]);

    const resume = JSON.parse(JSON.stringify(mission.saveResume()));
    const fresh = await loadLevel('L1', 1);
    worlds.push(fresh);
    fresh.systems.missions!.loadResume(resume);
    expect(fresh.entities.get(e.id)?.body?.missing).toEqual(['foreArmL']);
    expect(fresh.systems.combat!.damage.body.parts.map(p => p.id)).toEqual([99]);

    expect(migrateBodyState(undefined, { legLost: true }), 'the old crawler flag means both legs').toEqual({ v: 1, missing: ['legL', 'legR'], wounds: [] });
    expect(migrateBodyState({ v: 1, missing: ['head'], wounds: [] }, {})).toEqual({ v: 1, missing: ['head'], wounds: [] });
    expect(migrateBodyState({ v: 9, junk: true }, {}), 'unknown shapes are dropped').toBeUndefined();
    expect(migrateBodyState(undefined, { legLost: false })).toBeUndefined();
  });
});

/** Apply one lethal death cause to the courier: a seeded head-zone melee blow, an explosion or a fire status. */
function killCourier(w: SimWorld, cause: 'melee' | 'explosion' | 'fire'): void {
  const player = w.entities.get(1)!,
    ai = w.systems.infected!,
    damage = w.systems.combat!.damage;
  player.survivor!.invulnerableUntil = 0;
  if (cause === 'melee') {
    const at = player.transform,
      attackerId = ai.spawn('infected.runner', { x: at.x + 0.6, z: at.z });
    ai.holdBrain(attackerId);
    const attacker = w.entities.get(attackerId)!,
      base: DamageEvent = {
        attackId: 1,
        actionId: 'weapon.fists',
        sourceId: attackerId,
        targetId: 1,
        origin: { x: attacker.transform.x, z: attacker.transform.z },
        direction: { x: -1, z: 0 },
        base: player.health.max + 10,
        multiplier: 1,
        type: 'melee',
        knockback: 0,
        stagger: 0,
      };
    let headAttack = 0;
    for (let id = 1; id < 200 && !headAttack; id++)
      if (hitZone(w.seed, w.tick, { ...base, attackId: id }, player, attacker).zone === 'head') headAttack = id;
    expect(headAttack, 'seeded head-zone hit').toBeGreaterThan(0);
    expect(damage.apply({ ...base, attackId: headAttack }), 'lethal melee hit landed').toBeGreaterThan(0);
  } else if (cause === 'explosion')
    expect(
      damage.apply({
        attackId: 0,
        actionId: 'explosion.pipe-bomb',
        sourceId: 1,
        targetId: 1,
        origin: { ...player.transform },
        direction: { x: 1, z: 0 },
        base: 2000,
        multiplier: 1,
        type: 'explosive',
        knockback: 0,
        stagger: 0,
      }),
      'lethal explosion landed',
    ).toBeGreaterThan(0);
  else
    expect(
      damage.apply({
        attackId: 0,
        actionId: 'hazard.fire',
        sourceId: 1,
        targetId: 1,
        origin: { ...player.transform },
        direction: { x: 1, z: 0 },
        base: 2000,
        multiplier: 1,
        type: 'status',
        permanent: true,
        fire: true,
        knockback: 0,
        stagger: 0,
      }),
      'lethal fire landed',
    ).toBeGreaterThan(0);
}

describe('courier respawn', () => {
  test(
    'head hits and melee, explosion and fire deaths leave the courier without body state or caps; respawn and retry clear her and the companions',
    { timeout: 180_000 },
    async () => {
      expect(severable(courier), 'the courier is never severable').toBe(false);
      const headZone = { ...hitZone(1, 1, shot(), body(), courier), zone: 'head' as const, distanceM: 1 };
      const headBlow = shot({ attackId: 1, actionId: 'weapon.fire-axe', type: 'melee', sourceId: 7, targetId: 1, aim: undefined });
      expect(severFor(1, 10, headBlow, courier, headZone, 2, true), 'no head cap for the courier').toEqual([]);
      for (const level of ['L1', 'L2'] as const) {
        const w = await loadLevel(level, 1);
        worlds.push(w);
        const mission = w.systems.missions!,
          player = w.entities.get(1)!;
        mission.restore('start');
        step(w, 5);
        w.systems.combat!.damage.god = false;
        const severed: GameEvent[] = [];
        w.events.on('body.severed', e => void (e.type === 'body.severed' && e.owner === 1 && severed.push(e)));
        expect([...w.entities.iterate()].find(e => !!e.companion), `${level} has the corgi`).toBeDefined();
        const ally = [...w.entities.iterate()].find(e => !!e.civilian?.ally);
        if (ally) wound(ally, 'head', 'cut', w.tick, 1.6);
        for (const cause of ['melee', 'explosion', 'fire'] as const) {
          killCourier(w, cause);
          expect(player.health.current, `${level} ${cause}: courier died`).toBe(0);
          expect(player.survivor!.diedAt, `${level} ${cause}: death recorded`).not.toBeNull();
          expect(player.body, `${level} ${cause}: courier has no BodyState`).toBeUndefined();
          expect(severed, `${level} ${cause}: courier never severs`).toEqual([]);
          const epoch = w.entities.restoreEpoch;
          step(w, 130);
          expect(player.health.current, `${level} ${cause}: courier respawned at full health`).toBe(player.health.max);
          expect(player.survivor!.diedAt).toBeNull();
          expect(player.body, `${level} ${cause}: no body state after respawn`).toBeUndefined();
          expect(w.systems.combat!.damage.body.parts.some(p => p.owner === 1), `${level} ${cause}: no courier loose part`).toBe(false);
          if (level === 'L1') expect(w.entities.restoreEpoch, 'L1 keeps the live world on death').toBe(epoch);
          else expect(w.entities.restoreEpoch, 'L2 restores the checkpoint on death').toBeGreaterThan(epoch);
          expect([...w.entities.iterate()].find(e => !!e.companion)?.body, `${level} ${cause}: corgi has no body`).toBeUndefined();
          if (level === 'L2' && ally)
            expect(w.entities.get(ally.id)?.body, `${level} ${cause}: allied wounds return to the checkpoint`).toBeUndefined();
        }
        w.dispose();
      }
    },
  );
});

const crowbar = (w: SimWorld, e: EntitySnapshot, attackId: number, origin: { x: number; z: number }, base = 999) =>
  w.systems.combat!.damage.apply({
    attackId,
    actionId: 'weapon.crowbar',
    sourceId: 1,
    targetId: e.id,
    origin,
    direction: { x: 0, z: 1 },
    base,
    multiplier: 1,
    type: 'melee',
    knockback: 0.3,
    stagger: 0.2,
  });
const insideWall = (walls: readonly CoverWall[], p: { x: number; y: number; z: number }, margin: number) =>
  walls.some(
    wall =>
      !wall.navOnly &&
      !wall.routeOnly &&
      Math.abs(p.y - wall.y) < wall.halfY + 0.7 &&
      Math.abs(p.x - wall.x) < wall.halfX + margin &&
      Math.abs(p.z - wall.z) < wall.halfZ + margin,
  );
/** World-scale lying body capsules sampled from the baked knockdown/death clips (head at local -x, feet +x). */
const bodySamples: readonly { part: string; x: number; z: number; r: number }[] = [
  { part: 'head', x: -0.85, z: 0, r: 0.12 },
  { part: 'crown', x: -0.94, z: 0, r: 0.08 },
  { part: 'chest', x: -0.62, z: 0, r: 0.18 },
  { part: 'hip', x: -0.52, z: 0, r: 0.16 },
  { part: 'handR', x: -0.52, z: 0.47, r: 0.08 },
  { part: 'handL', x: -0.53, z: -0.44, r: 0.08 },
  { part: 'knockHandR', x: -0.25, z: 0.48, r: 0.08 },
  { part: 'knockHandL', x: -0.26, z: -0.46, r: 0.08 },
  { part: 'footR', x: 0.31, z: 0.27, r: 0.08 },
  { part: 'footL', x: 0.32, z: -0.2, r: 0.08 },
  { part: 'shinR', x: -0.29, z: 0.2, r: 0.09 },
  { part: 'shinL', x: -0.29, z: -0.13, r: 0.09 },
];
/** Deepest penetration (m) of any sampled lying body capsule into any static box, cover and vehicle hull around `e`. */
function bodyPenetration(w: SimWorld, e: EntitySnapshot): { depth: number; part: string; box: string } {
  const t = e.transform,
    c = Math.cos(t.yaw),
    s = Math.sin(t.yaw),
    contact = { depth: 0, nx: 0, nz: 0, inside: false };
  let worst = { depth: -Infinity, part: '', box: '' };
  const test = (box: SolidBox, id: string | number) => {
    if (box.y + box.halfY <= t.y - 0.6 || box.y - box.halfY >= t.y + 0.65) return;
    for (const part of bodySamples) {
      const px = t.x + c * part.x + s * part.z,
        pz = t.z - s * part.x + c * part.z;
      const hit = boxContact(box, px, pz, part.r, contact);
      if (hit.depth > worst.depth) worst = { depth: hit.depth, part: part.part, box: String(id) };
    }
  };
  w.solids.visitSolids({ x: t.x, y: t.y, z: t.z }, 4.5, e, test);
  const query = w.systems.combat!.query;
  for (const list of [query.walls, query.dynamicWalls] as const)
    for (const wall of list) {
      const f = wall.navFootprint;
      test(
        f
          ? { x: f.x, y: wall.y, z: f.z, halfX: f.halfX, halfY: wall.halfY, halfZ: f.halfZ, yaw: f.yaw }
          : { x: wall.x, y: wall.y, z: wall.z, halfX: wall.halfX, halfY: wall.halfY, halfZ: wall.halfZ },
        `wall:${wall.x},${wall.z}`,
      );
    }
  return worst;
}

describe('fall model', () => {
  test('hit from the left next to a wall on the right: contact with the wall, rebound, landing on the near side', async () => {
    const w = await arena();
    const walls = w.systems.combat!.query.walls as CoverWall[];
    // Wall face at z = 0.7; the runner faces +x (its right is +z) and is struck from its left (blow toward +z).
    walls.push({ x: 6, y: 1, z: 0.8, halfX: 3, halfY: 1, halfZ: 0.1 });
    const records: ResolvedHit[] = [];
    w.events.on('combat.resolved', (e: GameEvent) => void (e.type === 'combat.resolved' && records.push(e)));
    const e = w.entities.get(w.systems.infected!.spawn('infected.runner', { x: 6, z: 0 }, { yaw: 0 }))!;
    crowbar(w, e, 1, { x: 6, z: -1 });
    const f = records.at(-1)!.fall!;
    expect(f, 'a killing blow knocks the body down').toBeDefined();
    expect(f.direction.z).toBeGreaterThan(0.8);
    expect(f.contact?.kind).toBe('wall');
    expect(f.contact!.normal.z).toBeLessThan(-0.95);
    expect(f.contact!.point.z).toBeCloseTo(0.7, 1);
    expect(f.contact!.tick).toBeGreaterThan(w.tick);
    expect(f.contact!.tick).toBeLessThanOrEqual(f.landsAt);
    expect(f.reboundM).toBeGreaterThan(0);
    // The body travels the planned path over the natural 39-tick fall and ends on the landing.
    let deepest = e.transform.z;
    for (let i = 0; i < 45; i++) {
      step(w, 1);
      deepest = Math.max(deepest, e.transform.z);
    }
    expect(deepest + e.combat!.radius, 'never into the wall on the way (sub-millimetre sweep tolerance)').toBeLessThanOrEqual(0.7 + 1e-3);
    expect(e.transform.z + e.combat!.radius, 'lands on the near side, never inside the wall').toBeLessThanOrEqual(0.7 + 1e-6);
    expect(f.landing).toMatchObject({ x: e.transform.x, z: e.transform.z });
    expect(records.at(-1)!.displacement.z).toBeCloseTo(e.transform.z, 5);
    // Same blow without the wall: the body travels the full family distance toward +z.
    walls.pop();
    const free = w.entities.get(w.systems.infected!.spawn('infected.runner', { x: 12, z: 0 }, { yaw: 0 }))!;
    crowbar(w, free, 1, { x: 12, z: -1 });
    expect(records.at(-1)!.fall!.contact).toBeUndefined();
    step(w, 45);
    expect(free.transform.z).toBeGreaterThan(0.45);
  });

  test('a falling body bumps a standing figure; supine when pushed backwards; deterministic per seed', async () => {
    const run = async () => {
      const w = await arena(4);
      const ai = w.systems.infected!;
      const records: ResolvedHit[] = [];
      w.events.on('combat.resolved', (e: GameEvent) => void (e.type === 'combat.resolved' && records.push(e)));
      const victim = w.entities.get(ai.spawn('infected.runner', { x: 6, z: 0 }, { yaw: Math.PI / 2 }))!; // faces -z
      const stander = w.entities.get(ai.spawn('infected.runner', { x: 6, z: 0.8 }))!;
      crowbar(w, victim, 7, { x: 6, z: -1 });
      return { f: records.at(-1)!.fall!, stander, w, victim };
    };
    const a = await run(),
      b = await run();
    expect(a.f).toEqual(b.f);
    expect(a.f.supine, 'struck from the front and pushed backwards').toBe(true);
    expect(a.f.contact?.kind).toBe('body');
    expect(a.f.contact?.otherId).toBe(a.stander.id);
    expect(a.stander.combat!.staggerUntil).toBeGreaterThan(a.w.tick);
  });

  test('courier, ally and civilian keep their planted positions until standing', async () => {
    const w = await arena();
    const courier = w.entities.get(1)!;
    const person = (x: number) => w.entities.get(w.systems.npcs!.civilians.spawn('cashier', { x, z: 5 }))!;
    const ally = person(-4), civilian = person(4);
    ally.civilian!.ally = allyState('soldier');
    const until = w.tick + ticks(knockdownS);
    courier.survivor!.knockdown = { started: w.tick, until, by: [] };
    ally.civilian!.knockedUntil = civilian.civilian!.knockedUntil = until;
    const positions = () => [courier, ally, civilian].map(({ transform: { x, z } }) => [x, z]);
    step(w, until - ticks(getUpS) - w.tick - 1);
    const start = positions();
    while (w.tick < until - 1) {
      w.update();
      expect(positions()).toEqual(start);
    }
  });

  test('a recovered firefighter can decide to wander during the rise and walk as soon as it stands', async () => {
    const w = await arena();
    w.debug.inspectionGhost = true;
    const e = w.entities.get(w.systems.infected!.spawn('infected.firefighter', { x: 6, z: 6 }))!;
    // Place its staggered four-second wander decision inside the get-up, as in the perimeter replay.
    const beat = 480 - phaseOf(keyed(e), 240);
    const start = beat - 107;
    e.health.current = 0;
    e.infected!.state = 'dead';
    e.infected!.recoverAt = start;
    step(w, start - w.tick);
    const { x, z } = e.transform;
    expect(e.health.current).toBeGreaterThan(0);
    const until = start + ticks(getUpS);
    while (w.tick < until - 1) {
      w.update();
      expect([e.transform.x, e.transform.z]).toEqual([x, z]);
    }
    expect(e.infected!.state).toBe('wander');
    step(w, 10);
    expect(Math.hypot(e.transform.x - x, e.transform.z - z)).toBeGreaterThan(0);
  });

  test('natural knockdown and get-up windows: feet stay planted through recovery', async () => {
    const w = await arena();
    const e = w.entities.get(w.systems.infected!.spawn('infected.runner', { x: 6, z: 6 }))!;
    w.systems.combat!.damage.apply({
      attackId: 3, actionId: 'weapon.kick', sourceId: 1, targetId: e.id, origin: { x: 5, z: 6 }, direction: { x: 1, z: 0 },
      base: 1, multiplier: 1, type: 'melee', knockback: 0.5, stagger: 0.2, knockdown: true,
    });
    const r = e.combat!.reaction!;
    expect(r.heavy).toBe(true);
    expect(r.until - r.started).toBe(ticks(knockdownS));
    expect(e.infected!.cooldown).toBeGreaterThanOrEqual(r.until);
    const riseStart = r.until - ticks(getUpS);
    expect(e.combat!.staggerUntil).toBe(riseStart + ticks(0.45));
    // The impact and separation still own the landing. The very first get-up tick must already be stationary.
    expect(feetPlanted(e, riseStart - 1)).toBe(false);
    expect(feetPlanted(e, riseStart)).toBe(true);
    step(w, riseStart - 1 - w.tick);
    const { x, z } = e.transform;
    // A downed courier inside the guard radius requests a back-off throughout the get-up.
    const courier = w.entities.get(1)!;
    Object.assign(courier.transform, { x: x + 1.4, z });
    courier.survivor!.knockdown = { started: w.tick, until: r.until + 60, by: [e.id] };
    while (w.tick < r.until - 1) {
      w.update();
      expect([e.transform.x, e.transform.z]).toEqual([x, z]);
      expect(e.combat!.attacking).toBe(false);
    }
    expect(feetPlanted(e, r.until)).toBe(false);
    step(w, 10);
    expect(e.transform.x).toBeLessThan(x);
  });

  test.each(['L1', 'L4', 'L6', 'L7', 'L10'] as const)('%s: seeded falls next to walls never land the lying body inside a solid', { timeout: 180_000 }, async level => {
    let samples = 0,
      contacts = 0;
    for (const seed of [1, 2, 3]) {
      const w = await loadLevel(level, seed);
      worlds.push(w);
      w.systems.combat!.damage.god = true;
      const ai = w.systems.infected!;
      const walls = (w.systems.combat!.query.walls as CoverWall[]).filter(x => !x.navOnly && !x.routeOnly && x.halfY > 0.3);
      const records: ResolvedHit[] = [];
      w.events.on('combat.resolved', (e: GameEvent) => void (e.type === 'combat.resolved' && records.push(e)));
      const stride = Math.max(1, Math.floor(walls.length / 40));
      for (let i = (seed - 1) % stride; i < walls.length && samples < 24 * seed; i += stride) {
        const wall = walls[i];
        for (const side of [1, -1]) {
          const at = { x: wall.x + side * (wall.halfX + 0.5), y: wall.y - wall.halfY + 0.7, z: wall.z };
          if (Math.abs(at.y - 0.7) > 0.4 && Math.abs(at.y) > 3) continue;
          if (insideWall(walls, at, 0.4) || !w.solids.clear(at, 0.4, undefined, false)) continue;
          let id: number;
          try {
            id = ai.spawn('infected.runner', at, { yaw: 0 });
          } catch {
            continue;
          }
          const e = w.entities.get(id)!;
          if (Math.hypot(e.transform.x - at.x, e.transform.z - at.z) > 0.05) continue;
          const r = e.combat!.radius;
          // Melee needs a reachable height: the courier stands on the sample's floor for the blow.
          w.entities.get(1)!.transform.y = e.transform.y;
          crowbar(w, e, 100 + samples, { x: at.x + side * 1, z: at.z });
          for (let k = 0; k < 60 && e.knockbackSlide; k++) w.knockback.slide(e);
          const f = records.at(-1)?.fall;
          samples++;
          if (!f) continue;
          if (f.contact) contacts++;
          expect(embedded(w, e), `${level} seed ${seed} wall ${i} side ${side}: landing inside cover or a solid`).toBe(false);
          // Axis-aligned walls (no rotated footprint): the box itself, independent of the sim's own probe.
          const boxes = walls.filter(x => !x.navFootprint);
          expect(insideWall(boxes, e.transform, r * 0.5), `${level} seed ${seed} wall ${i} side ${side}: landing inside a wall box`).toBe(false);
          expect(w.solids.clear(e.transform, r * 0.8, e.id, false), `${level} seed ${seed} wall ${i}: landing inside a static solid`).toBe(true);
          const body = bodyPenetration(w, e);
          expect(body.depth, `${level} seed ${seed} wall ${i} side ${side}: ${body.part} inside ${body.box}`).toBeLessThanOrEqual(0.02);
        }
      }
    }
    expect(samples, `${level}: sampled positions next to walls`).toBeGreaterThan(15);
    expect(contacts, `${level}: some falls met the wall (${samples} samples)`).toBeGreaterThan(0);
  });

  test('QA positions: seeded shotgun falls beside the counter, generator, rail, end wall, shelter and barrier land clear with rebound', { timeout: 180_000 }, async () => {
    type Spot = { level: 'L1' | 'L4' | 'L7' | 'L10'; name: string; x: number; z: number; dx: number; dz: number };
    const spots: readonly Spot[] = [
      { level: 'L4', name: 'counter', x: -23.95, z: 0.2, dx: -1, dz: 0 },
      { level: 'L4', name: 'generator', x: -21.4, z: 7.82, dx: 0, dz: -1 },
      { level: 'L10', name: 'end wall', x: 526.05, z: 2.695, dx: -1, dz: 0 },
      { level: 'L10', name: 'rail', x: 528.8, z: -5.45, dx: 0, dz: -1 },
      { level: 'L1', name: 'shelter', x: -69.1, z: -5.6, dx: 0, dz: -1 },
      { level: 'L7', name: 'barrier', x: 288.8, z: 15.2, dx: 1, dz: 0 },
    ];
    const records: ResolvedHit[] = [];
    for (const level of ['L1', 'L4', 'L7', 'L10'] as const) {
      const w = await loadLevel(level, 1);
      worlds.push(w);
      w.systems.combat!.damage.god = true;
      const ai = w.systems.infected!;
      w.events.on('combat.resolved', (e: GameEvent) => void (e.type === 'combat.resolved' && records.push(e)));
      step(w, 30);
      for (const spot of spots.filter(s => s.level === level)) {
        records.length = 0;
        const origin = { x: spot.x - spot.dx * 2.5, z: spot.z - spot.dz * 2.5 };
        const id = ai.spawn('infected.runner', { x: spot.x, z: spot.z }, { state: 'chase', yaw: Math.atan2(spot.dz, -spot.dx) });
        const e = w.entities.get(id)!;
        step(w, 2);
        w.systems.combat!.damage.apply({
          sourceId: 1,
          targetId: id,
          attackId: 1,
          actionId: 'weapon.shotgun',
          type: 'bullet',
          direction: { x: spot.dx, z: spot.dz },
          origin,
          base: 240,
          multiplier: 1,
          knockback: 1.8,
          stagger: 0.65,
        });
        const f = records.at(-1)?.fall;
        expect(f, `${level} ${spot.name}: shotgun produced a fall`).toBeDefined();
        step(w, 90);
        expect(f!.contact?.kind, `${level} ${spot.name}: wall contact`).toBe('wall');
        expect(f!.reboundM, `${level} ${spot.name}: rebound after wall contact`).toBeGreaterThan(0.05);
        const body = bodyPenetration(w, e);
        expect(body.depth, `${level} ${spot.name}: ${body.part} inside ${body.box}`).toBeLessThanOrEqual(0.02);
        expect(w.solids.clear(e.transform, (e.combat?.radius ?? 0.35) * 0.8, e.id, false), `${level} ${spot.name}: root clear`).toBe(true);
      }
    }
  });
});

test('only the Mega Alpha approaches a downed courier beyond 3 m while attacks stay on cooldown', async () => {
  const w = await arena();
  const ai = w.systems.infected!,
    courier = w.entities.get(1)!;
  const { x, z } = courier.transform;
  const alpha = w.entities.get(ai.spawn('infected.alpha', { x: x + 4, z }))!;
  const mega = w.entities.get(ai.spawn('infected.alpha', { x: x - 4, z }, { variant: 'inf.mega-alpha' }))!;
  const until = w.tick + 90;
  courier.survivor!.knockdown = { started: w.tick, until, by: [alpha.id, mega.id] };
  expect(yieldToDownedCourier(ai, alpha, alpha.infected!, courier)).toBe(true);
  mega.transform.x = x - 3.01;
  expect(yieldToDownedCourier(ai, mega, mega.infected!, courier)).toBe(false);
  expect(mega.infected!.cooldown).toBe(until);
  mega.transform.x = x - 3;
  expect(yieldToDownedCourier(ai, mega, mega.infected!, courier)).toBe(true);
});

describe('courier knockdown guard', () => {
  test('no re-knockdown until she stood 1 s, halved damage while down, the attacker holds at 2.5 m', async () => {
    const w = await arena();
    w.systems.combat!.damage.god = false;
    const ai = w.systems.infected!,
      courier = w.entities.get(1)!;
    const brute = w.entities.get(ai.spawn('infected.runner', { x: courier.transform.x + 1, z: courier.transform.z }))!;
    const blow = (base: number, knockdownTicks?: number) =>
      w.systems.combat!.damage.apply({
        attackId: 9, actionId: 'infected.runner', sourceId: brute.id, targetId: 1, origin: brute.transform, direction: { x: -1, z: 0 },
        base, multiplier: 1, type: 'melee', knockback: 0, stagger: 0, ...(knockdownTicks ? { knockdownTicks } : {}),
      });
    blow(5, 72);
    const down = courier.survivor!.knockdown!;
    expect(down.until - down.started).toBe(ticks(knockdownS));
    expect(down.by).toEqual([brute.id]);
    expect(courier.survivor!.knockdownGuardUntil).toBe(down.until + 60);
    courier.survivor!.invulnerableUntil = 0;
    const hp = courier.health.current;
    expect(blow(10)).toBe(5);
    expect(courier.health.current).toBe(hp - 5);
    courier.survivor!.invulnerableUntil = 0;
    blow(1, 72);
    expect(courier.survivor!.knockdown!.started, 'no re-knockdown while down').toBe(down.started);
    step(w, 90);
    const d = Math.hypot(brute.transform.x - courier.transform.x, brute.transform.z - courier.transform.z);
    expect(d, 'the attacker backed off').toBeGreaterThanOrEqual(2.4);
    expect(brute.infected!.state).not.toBe('attack');
  });

  test('Alpha grab, pounce and slam cannot start or resolve on a down or guarded courier until she stood 1 s', async () => {
    const w = await arena(1);
    w.systems.combat!.damage.god = false;
    const ai = w.systems.infected!,
      courier = w.entities.get(1)!,
      brute = w.entities.get(ai.spawn('infected.alpha', { x: courier.transform.x + 1.5, z: courier.transform.z }, { alphaType: 'brute', state: 'chase' }))!,
      leaper = w.entities.get(ai.spawn('infected.alpha', { x: courier.transform.x, z: courier.transform.z + 1.5 }, { alphaType: 'leaper', state: 'chase' }))!;
    const target = () => ({ id: 1, x: courier.transform.x, z: courier.transform.z });
    const area = (e: EntitySnapshot) => ({ x: e.transform.x, z: e.transform.z, radius: 4, dx: -1, dz: 0 });
    const attempt = (actor: EntitySnapshot, move: 'alpha.grab-human' | 'alpha.pounce' | 'alpha.ground-slam') => {
      for (const a of [brute, leaper]) {
        const b = a.infected!;
        delete b.specialAttack;
        b.cooldown = 0;
        b.specialRecoveryUntil = 0;
        b.specialCooldowns = {};
        b.alphaSpecialStarted = -Infinity;
        b.state = 'chase';
      }
      return ai.startSpecial(actor.id, move, target(), area(actor));
    };
    // An Alpha grab already winding up when she is knocked down must resolve without grabbing or replacing her knockdown.
    expect(ai.startSpecial(brute.id, 'alpha.grab-human', target(), area(brute))).toBe(true);
    w.systems.combat!.damage.apply({
      sourceId: brute.id,
      targetId: 1,
      attackId: 900,
      actionId: 'weapon.crowbar',
      origin: brute.transform,
      direction: { x: -1, z: 0 },
      base: 5,
      multiplier: 1,
      type: 'melee',
      knockback: 0,
      stagger: 0,
      knockdownTicks: 90,
    });
    const down = { ...courier.survivor!.knockdown! };
    expect(down.until - down.started).toBe(ticks(knockdownS));
    expect(courier.survivor!.knockdownGuardUntil).toBe(down.until + 60);
    w.systems.combat!.damage.god = true;
    step(w, 45);
    expect(courier.survivor!.knockdown, 'active grab did not replace the knockdown').toEqual(down);
    expect(brute.infected!.specialAttack?.grabbedId, 'the grab did not hold her').toBeUndefined();
    // While down and through the 1 s after standing, none of the Alpha grab, pounce or slam may start.
    for (const t of [w.tick, down.until, down.until + 30, down.until + 59]) {
      w.tick = t;
      expect(
        [attempt(brute, 'alpha.grab-human'), attempt(leaper, 'alpha.pounce'), attempt(brute, 'alpha.ground-slam')],
        `blocked at tick ${t} (guard until ${down.until + 60})`,
      ).toEqual([false, false, false]);
    }
    w.tick = down.until + 60;
    expect(
      [attempt(brute, 'alpha.grab-human'), attempt(leaper, 'alpha.pounce'), attempt(brute, 'alpha.ground-slam')],
      'allowed after she has stood 1 s',
    ).toEqual([true, true, true]);
  });
});
