import { levelIds } from '../../src/sim/level/level';
import { bindL10LabFixture } from '../../src/levels/L10/labFixtures';
import { installPursuitSpecials } from '../../src/levels/L10/mega/startSpecial';
import { l10PursuitOf } from '../../src/levels/L10/services';
import { setArenaBoss } from '../../src/levels/L8/actorState';
import { level8Hooks } from '../../src/levels/L8/hooks';
import { chargeArrival } from '../../src/levels/L10/encounters/assault';
// Infected AI core: the shared state machine (idle → chase → attack → down/dead), perception, telegraphs and body
// separation drive every enemy role in every level.
import { rebaseTicks } from '../../src/core/ticks';
import { infectedTicks } from '../../src/sim/world/entityTicks';
import { afterEach, expect, test } from 'vitest';
import { action } from '../../src/data/actions/catalog';
import { alphaMoveFits } from '../../src/sim/ai/infected/archetypeBrain';
import {
  animalInfected,
  humanInfected,
  infectedDefinitions,
  infectedRecovery,
  INFECTED_TOUGHNESS,
  validateInfected,
  infectedSpecialMoves,
} from '../../src/data/infected';
import { infectedContactDistance, meleeRing } from '../../src/sim/ai/CharacterSeparation';
import type { DamageEvent } from '../../src/sim/combat/Damage';
import type { CoverWall } from '../../src/sim/combat/HitQuery';
import type { EntitySnapshot, GameEvent } from '../../src/sim/world/types';
import { clickable } from '../../src/input/ClickPick';
import { campaignTuning } from '../../src/data/campaignTuning';
import { megaAlpha } from '../../src/levels/L10/mega/constants';
import { installMegaPursuit } from '../../src/levels/L10/mega/install';
import { alphaTypeFor, alphaTypes, type AlphaType } from '../../src/data/alphaTypes';
import { levelPackages } from '../../src/levels/registry';
import { l3 } from '../../src/levels/L3/data';
import { l6HatchAlphas } from '../../src/levels/L6/data';
import { PropSystem } from '../../src/sim/interact/PropSystem';
import { damageAmount } from '../../src/sim/combat/Damage';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { followFrustum } from '../../tools/qa/acceptance/frustum';
import { loadLevel, loadMission } from '../../tools/sim-runner/load';
import { followTenFrustum } from '../../tools/qa/acceptance/levels/L10/runner';
import { emptyInput } from '../../src/core/InputFrame';
import { boxContact } from '../../src/sim/world/SolidGeometry';
import { l10EncountersOf } from '../../src/levels/L10/services';
import { l3Of } from '../../src/levels/L3/access';
import { testInternals as combatInternals } from '../../src/sim/combat/Combat';
import { testInternals as l3Internals } from '../../src/levels/L3/LevelThreeCollapse';
import { hiddenNear } from '../../src/sim/ai/hiddenWays';
import { spawnDummy } from '../../src/debug/dummies';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds) w.dispose();
  worlds.length = 0;
});
async function arena(seed = 1, god = true) {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('horde-arena', seed);
  w.systems.combat!.damage.god = god;
  return w;
}
const step = (w: SimWorld, n: number) => {
  for (let i = 0; i < n; i++) w.update();
};
const spawn = (w: SimWorld, role: string, x: number, z = 0, state: 'chase' | 'idle' = 'chase') =>
  w.entities.get(w.systems.infected!.spawn(`infected.${role}`, { x, z }, { state }))!;
function hit(w: SimWorld, e: EntitySnapshot, type: DamageEvent['type'] = 'melee', base = 999, origin = { x: 0, z: 0 }): number {
  return w.systems.combat!.damage.apply({
    attackId: 1,
    actionId: type === 'explosive' ? 'weapon.grenade' : 'weapon.bat',
    sourceId: 1,
    targetId: e.id,
    origin,
    direction: { x: 1, z: 0 },
    base,
    multiplier: 1,
    type,
    knockback: 0,
    stagger: 0,
  });
}
const [lowS, highS] = infectedRecovery.downS;

async function alphaTypeContracts() {
  const firstWorld = worlds.length;
  try {
    const mix = (level: keyof typeof levelPackages): readonly AlphaType[] | null => levelPackages[level].rules.infected.alphaMix;
    expect(mix('L1')).toBeNull();
    expect(alphaTypeFor(mix('L1'), 18)).toBe('brute');
    expect(alphaTypeFor(mix('L2'), 18)).toBe('brute');
    expect(alphaTypeFor(mix('L5'), 92)).not.toBe(alphaTypeFor(mix('L5'), 99));
    expect([75, 76, 137, 173].map(id => alphaTypeFor(mix('L7'), id))).toEqual(expect.arrayContaining(['brute', 'thrower', 'screamer']));
    // r42: the authored route Alphas read the level's mix (L7 slots include the Screamer; L3 data and L6 hatch fronts use mix types).
    expect(mix('L7')).toEqual(expect.arrayContaining(['brute', 'thrower', 'screamer']));
    for (const a of l3.density.alphas) expect(mix('L3')).toContain(a.type);
    for (const type of Object.values(l6HatchAlphas)) expect(mix('L6')).toContain(type);
    for (const level of ['L3', 'L4', 'L5', 'L6', 'L7', 'L9', 'L10'] as const) {
      const present = new Set(Array.from({ length: 80 }, (_, id) => alphaTypeFor(mix(level), id)));
      expect(present.size, level).toBeGreaterThan(1);
    }
    expect(alphaTypes.brute.moves).toEqual(expect.arrayContaining(['alpha.charge', 'alpha.ground-slam', 'alpha.grab-human']));
    expect(alphaTypes.thrower.moves).toEqual(expect.arrayContaining(['alpha.grab-throw', 'alpha.living-missile', 'alpha.barrage']));
    expect(alphaTypes.screamer.moves).toContain('alpha.roar');
    expect(alphaTypes.leaper.moves).toContain('alpha.pounce');
    expect(alphaTypes.armoured.moves).toContain('alpha.shield-bash');
    for (const [type, definition] of Object.entries(alphaTypes))
      for (const move of definition.moves) {
        const moveWorld = await arena(),
          alpha = moveWorld.entities.get(
            moveWorld.systems.infected!.spawn(
              'infected.alpha',
              { x: 8, z: 0 },
              { alphaType: type as keyof typeof alphaTypes, state: 'chase' },
            ),
          )!;
        const player = moveWorld.entities.get(1)!;
        Object.assign(player.survivor!.velocity, { x: 3, z: 1.5 });
        const target = { id: 1, x: player.transform.x, z: player.transform.z },
          area = { x: 8, z: 0, radius: 2, dx: -1, dz: 0 };
        expect(moveWorld.systems.infected!.startSpecial(alpha.id, move, target, area), `${type}.${move}`).toBe(true);
        const locked = {
          id: 1,
          x: target.x + (3 * infectedSpecialMoves[move].windup) / 60,
          z: target.z + (1.5 * infectedSpecialMoves[move].windup) / 60,
        };
        expect(alpha.infected!.specialAttack!.target, `${type}.${move}: predicts the moving target`).toEqual(locked);
        target.x += 10;
        player.survivor!.velocity.x = -3;
        expect(alpha.infected!.specialAttack!.target, `${type}.${move}: target stays locked`).toEqual(locked);
        if (move === 'alpha.roar' || move === 'alpha.grab-human')
          expect(alpha.infected!.specialAttack!.area.radius).toBe(move === 'alpha.roar' ? 8 : 2.5);
        expect(moveWorld.systems.infected!.startSpecial(alpha.id, move, target, area), `${type}.${move}: overlap`).toBe(false);
        expect(
          moveWorld.events.events().some(event => event.type === 'telegraph' && event.sourceId === alpha.id && event.special === move),
          `${type}.${move}`,
        ).toBe(true);
        moveWorld.dispose();
        worlds.splice(worlds.indexOf(moveWorld), 1);
      }
    {
      // A planted area move (slam around the body) starts only when a walking victim will still stand in its band.
      const w = await arena(),
        brute = w.entities.get(w.systems.infected!.spawn('infected.alpha', { x: 3.5, z: 0 }, { alphaType: 'brute', state: 'chase' }))!,
        player = w.entities.get(1)!,
        fits = (vx: number) => {
          Object.assign(player.survivor!.velocity, { x: vx, z: 0 });
          return alphaMoveFits(w.systems.infected!, brute, brute.infected!, 'alpha.ground-slam', 3.5, undefined, player);
        };
      expect([fits(0), fits(3), fits(-3)], 'slam band at the active tick').toEqual([true, true, false]);
      w.dispose();
      worlds.splice(worlds.indexOf(w), 1);
    }
    // Each move resolves a real effect after its tell, then exposes a punish/cooldown window.
    for (const [type, definition] of Object.entries(alphaTypes))
      for (const move of definition.moves) {
        const w = await arena(1, false),
          ai = w.systems.infected!,
          player = w.entities.get(1)!;
        player.health.current = player.health.max = 1000;
        const x =
          move === 'alpha.ground-slam'
            ? 3.5
            : move === 'alpha.grab-human' || move === 'alpha.shield-bash'
              ? 1.8
              : move === 'alpha.roar'
                ? 4
                : move === 'alpha.barrage'
                  ? 7
                  : 10;
        const alpha = w.entities.get(
          ai.spawn('infected.alpha', { x, z: 0 }, { alphaType: type as keyof typeof alphaTypes, state: 'chase' }),
        )!;
        const addProp = (i: number) => {
          w.systems.props ??= new PropSystem(w);
          return w.systems.props.spawn({
            id: `alpha-debris-${i}`,
            assetId: 'prop.traffic-cone',
            position: [x + 0.8, 0, i * 0.55 - 0.55],
            yaw: 0,
            scale: [1, 1, 1],
            minTier: 0,
            maxTier: 5,
            allowRoad: true,
            lightGroup: '',
            visualAabb: { min: [x, 0, -1], max: [x + 1, 1, 1] },
          });
        };
        let missile: EntitySnapshot | undefined;
        if (move === 'alpha.grab-throw') {
          const id = spawnDummy(w, 'corpse.fixture', { x: x + 0.8, z: 0 });
          missile = w.entities.get(id)!;
          missile.health.current = 0;
          missile.corpse = true;
        }
        if (move === 'alpha.living-missile') missile = spawn(w, 'runner', x + 0.8, 0, 'idle');
        if (move === 'alpha.barrage') for (let i = 0; i < 3; i++) addProp(i);
        if (move === 'alpha.roar') for (let i = 0; i < 12; i++) spawn(w, 'runner', 4 + (i % 3), 3 + Math.floor(i / 3), 'idle');
        const advance = (n: number) => {
          for (let i = 0; i < n; i++) {
            w.systems.props?.prePhysics();
            step(w, 1);
            w.systems.props?.postPhysics();
          }
        };
        // Close Brute moves overlap: put the other move on cooldown to probe each available AI choice.
        if (move === 'alpha.ground-slam' || move === 'alpha.grab-human') {
          alpha.infected!.specialCooldowns = { 'alpha.charge': 1_000_000 };
          if (move === 'alpha.grab-human') alpha.infected!.specialCooldowns['alpha.ground-slam'] = 1_000_000;
        }
        advance(1);
        expect(alpha.infected!.specialAttack?.move, `${move}: selected by the AI`).toBe(move);
        const attackId = alpha.infected!.specialAttack!.attackId;
        if (missile) expect(missile.transform.y, `${move}: visible overhead pickup`).toBeGreaterThan(2);
        advance(infectedSpecialMoves[move].windup - 1);
        expect(
          w.events.events().filter(e => e.type === 'combat.hit' && e.attackId === attackId && e.sourceId === alpha.id),
          `${move}: no early damage`,
        ).toHaveLength(0);
        for (let i = 0; i < 240 && alpha.infected!.specialAttack?.stage !== 'recovery'; i++) advance(1);
        expect(alpha.infected!.specialAttack?.stage, `${move}: finishes`).toBe('recovery');
        expect(alpha.infected!.specialAttack!.projectile, `${move}: releases projectile ownership`).toBeUndefined();
        expect(alpha.infected!.specialAttack!.recoveryUntil - w.tick, `${move}: punish duration`).toBeGreaterThanOrEqual(48);
        expect(ai.startSpecial(alpha.id, move, { id: 1, x: 0, z: 0 }, { x, z: 0, radius: 1, dx: -1, dz: 0 }), `${move}: cooldown`).toBe(
          false,
        );
        if (move === 'alpha.roar') {
          const calls = w.events.events().filter(e => e.type === 'infected.roar-buff' && e.sourceId === alpha.id && e.stage === 'active');
          expect(calls.length).toBeGreaterThanOrEqual(6);
          expect(calls.length).toBeLessThanOrEqual(10);
          expect(player.combat!.statuses.some(e => e.kind === 'stunned')).toBe(true);
        } else if (move === 'alpha.living-missile') {
          expect(missile!.health.current).toBeGreaterThan(0);
          expect(missile!.attachedTo).toBeUndefined();
          expect(missile!.combat!.staggerUntil - w.tick).toBeGreaterThanOrEqual(35);
        } else if (move === 'alpha.barrage') {
          expect(w.events.events().filter(e => e.type === 'infected.prop-thrown' && e.attackId === attackId)).toHaveLength(3);
          expect(w.systems.props!.items.every(p => p.body.translation().x < x - 1)).toBe(true);
        } else {
          expect(
            w.events.events().some(e => e.type === 'infected.attack' && e.sourceId === alpha.id && e.targetId === 1 && e.amount > 0),
            `${move}: real contact`,
          ).toBe(true);
          if (move === 'alpha.grab-human') {
            // Continuous courier knockback: the authored throw distance still lands, in swept steps over ticks.
            for (let i = 0; i < 120 && player.knockbackSlide; i++) advance(1);
            expect(Math.hypot(player.transform.x, player.transform.z)).toBeGreaterThan(5);
          }
          if (move === 'alpha.pounce') expect(ai.playerPinned()).toBe(true);
        }
        if (move === 'alpha.grab-throw') {
          Object.assign(missile!.transform, { x: 5, z: 5 }); // Another thrower can now move this retained corpse.
          ai.cancelSpecial(alpha.id);
          expect([missile!.transform.x, missile!.transform.z], 'the old throw cannot reclaim a reused corpse').toEqual([5, 5]);
        }
        w.dispose();
        worlds.splice(worlds.indexOf(w), 1);
      }
    // Interrupt/counter controls use the same resolver, including a zero-stagger hit during the inhale.
    for (const type of ['brute', 'screamer', 'leaper', 'armoured'] as const) {
      const w = await arena(1, false),
        ai = w.systems.infected!,
        x = type === 'armoured' ? 1.8 : type === 'leaper' ? 10 : 6,
        alpha = w.entities.get(ai.spawn('infected.alpha', { x, z: 0 }, { alphaType: type, state: 'chase' }))!;
      const move = type === 'brute' ? 'alpha.charge' : alphaTypes[type].moves[0];
      ai.startSpecial(alpha.id, move, { id: 1, x: 0, z: 0 }, { x, z: 0, radius: 1, dx: -1, dz: 0 });
      if (type === 'screamer') {
        hit(w, alpha, 'melee', 0.01);
        expect(alpha.infected!.specialAttack?.stage).toBe('recovery');
      } else w.solids.relocate(w.entities.get(1)!, { x: 0, y: 0.7, z: 6 }, 'scripted.teleport');
      step(w, 150);
      expect(
        w.events.events().filter(e => e.type === 'infected.attack' && e.sourceId === alpha.id && e.amount > 0),
        `${type}: counter avoids special`,
      ).toHaveLength(0);
      w.dispose();
      worlds.splice(worlds.indexOf(w), 1);
    }
    {
      const w = await arena(),
        armour = w.entities.get(w.systems.infected!.spawn('infected.alpha', { x: 8, z: 0 }, { alphaType: 'armoured' }))!;
      const bullet: DamageEvent = {
        attackId: 8,
        actionId: 'weapon.handgun',
        sourceId: 1,
        targetId: armour.id,
        origin: { x: 10, z: 0 },
        direction: { x: -1, z: 0 },
        base: 100,
        multiplier: 1,
        type: 'bullet',
        knockback: 0,
        stagger: 0,
      };
      expect(damageAmount(bullet, armour)).toBe(25);
      expect(damageAmount({ ...bullet, origin: { x: 6, z: 0 } }, armour)).toBe(50);
      expect(damageAmount({ ...bullet, type: 'explosive' }, armour)).toBe(100);
    }
    {
      const w = await arena(),
        ai = w.systems.infected!,
        alpha = w.entities.get(ai.spawn('infected.alpha', { x: 10, z: 0 }, { alphaType: 'armoured' }))!;
      const target = w.entities.get(spawnDummy(w, 'test.brace', { x: 11, z: 0 }, { hp: 300, faction: 'environment' }))!;
      target.kind = 'physics-prop';
      expect(ai.attackObstacle(alpha.id, target.id)).toBe(true);
      expect(ai.attackObstacle(alpha.id, target.id)).toBe(false);
      step(w, 31);
      expect(target.health.current).toBe(200);
    }
    // Big wrecks are reached at their surface; the actor cannot stand inside their hull to pick them up.
    {
      const w = await arena(),
        ai = w.systems.infected!,
        alpha = w.entities.get(ai.spawn('infected.alpha', { x: 10, z: 0 }, { alphaType: 'thrower', state: 'chase' }))!;
      w.systems.props = new PropSystem(w);
      const wreck = w.systems.props.spawn({
        id: 'alpha-wreck',
        assetId: 'veh.wreck',
        position: [14, 0, 0],
        yaw: 0,
        scale: [1, 1, 1],
        minTier: 0,
        maxTier: 5,
        allowRoad: true,
        lightGroup: '',
        visualAabb: { min: [11, 0, -1], max: [17, 2, 1] },
      });
      expect(wreck.mass).toBeLessThan(1500);
      expect(ai.props.nearestObject(alpha, 2)?.id).toBe(wreck.entityId);
      wreck.braced = true;
      expect(ai.props.nearestObject(alpha, 2)).toBeUndefined();
      wreck.braced = false;
      expect(ai.startSpecial(alpha.id, 'alpha.grab-throw', { id: 1, x: -10, z: 0 }, { x: 10, z: 0, radius: 1, dx: -1, dz: 0 })).toBe(true);
      step(w, 48);
      expect(alpha.infected!.specialAttack!.projectile).toMatchObject({ objectId: wreck.entityId, physics: true, range: 20 });
      expect(wreck.body.linvel().x).toBeLessThan(-10);
      const before = structuredClone(alpha.infected!);
      rebaseTicks(before, infectedTicks, 120);
      ai.rearmRestored(before);
      expect(before.alphaSpecialStarted).toBe(alpha.infected!.alphaSpecialStarted! + 120);
      expect(before.specialAttack!.projectile!.started).toBe(alpha.infected!.specialAttack!.projectile!.started + 120);
      expect(before.specialAttack!.projectile!.restoreVelocity).toBe(true);
    }
    {
      const w = await arena(1, false),
        ai = w.systems.infected!,
        brute = w.entities.get(ai.spawn('infected.alpha', { x: 8, z: 0 }, { alphaType: 'brute', state: 'chase' }))!;
      ai.startSpecial(brute.id, 'alpha.charge', { id: 1, x: 0, z: 0 }, { x: 8, z: 0, radius: 1, dx: -1, dz: 0 });
      (w.systems.combat!.query.dynamicWalls as CoverWall[]).push({ x: 5, z: 0, y: 1, halfX: 0.2, halfY: 2, halfZ: 3 });
      w.systems.combat!.query.invalidate();
      for (let i = 0; i < 120 && brute.infected!.specialAttack?.stage !== 'recovery'; i++) step(w, 1);
      expect(brute.infected!.specialAttack?.stage).toBe('recovery');
      expect(brute.combat!.staggerUntil - w.tick).toBe(90);
      expect(brute.infected!.specialAttack!.recoveryUntil - w.tick).toBe(90);
      expect(w.entities.get(1)!.health.current).toBe(w.entities.get(1)!.health.max);
    }
    {
      const rateWorld = await arena(1, false),
        alphas = [0, 1, 2].map(
          i =>
            rateWorld.entities.get(
              rateWorld.systems.infected!.spawn('infected.alpha', { x: 12 + i * 2, z: 0 }, { alphaType: 'brute', state: 'chase' }),
            )!,
        );
      alphas[1]!.infected!.pursuit = true;
      alphas[1]!.transform.x = 2; // The Mega shares the same admission slots.
      const start = (alpha: EntitySnapshot, follower = false) =>
        rateWorld.systems.infected!.startSpecial(
          alpha.id,
          'alpha.charge',
          { id: 1, x: 0, z: 0 },
          { x: alpha.transform.x, z: 0, radius: 1, dx: -1, dz: 0 },
          follower,
        );
      expect(start(alphas[0]!)).toBe(true);
      expect(start(alphas[1]!)).toBe(true);
      expect(start(alphas[2]!)).toBe(false);
      expect(start(alphas[2]!, true)).toBe(false);
      step(rateWorld, 60);
      expect(start(alphas[2]!)).toBe(true);
    }
    {
      const effectWorld = await arena(1, false),
        player = effectWorld.entities.get(1)!;
      const civilian = effectWorld.entities.get(effectWorld.systems.npcs!.civilians.spawn('civilian', { x: 1, z: 2 }))!;
      civilian.combat!.staggerUntil = effectWorld.tick + 60;
      const screamer = effectWorld.entities.get(
        effectWorld.systems.infected!.spawn('infected.alpha', { x: 4, z: 0 }, { alphaType: 'screamer', state: 'chase' }),
      )!;
      expect(
        effectWorld.systems.infected!.startSpecial(
          screamer.id,
          'alpha.roar',
          { id: 1, x: 0, z: 0 },
          { x: 4, z: 0, radius: 8, dx: -1, dz: 0 },
        ),
      ).toBe(true);
      step(effectWorld, 60);
      expect(player.combat!.statuses.some(status => status.kind === 'stunned' && status.expires > effectWorld.tick)).toBe(true);
      expect(civilian.combat!.staggerUntil).toBe(effectWorld.tick + 60);
      const position = { ...civilian.transform };
      step(effectWorld, 30);
      expect(civilian.transform.x).toBeCloseTo(position.x, 6);
      expect(civilian.transform.z).toBeCloseTo(position.z, 6);
      player.combat!.staggerUntil = effectWorld.tick;
      player.combat!.statuses.length = 0;
      const brute = effectWorld.entities.get(
        effectWorld.systems.infected!.spawn('infected.alpha', { x: 8, z: 0 }, { alphaType: 'brute', state: 'chase' }),
      )!;
      expect(
        effectWorld.systems.infected!.startSpecial(
          brute.id,
          'alpha.ground-slam',
          { id: 1, x: 0, z: 0 },
          { x: 8, z: 0, radius: 4, dx: -1, dz: 0 },
        ),
      ).toBe(true);
      step(effectWorld, 61);
      expect(brute.infected!.specialAttack?.stage).toBe('recovery');
      const amount = effectWorld.systems.combat!.damage.apply({
        attackId: 88,
        actionId: 'weapon.bat',
        sourceId: 1,
        targetId: brute.id,
        origin: { x: 0, z: 0 },
        direction: { x: 1, z: 0 },
        base: 10,
        multiplier: 1,
        type: 'melee',
        knockback: 0,
        stagger: 0,
      });
      expect(amount).toBe(15);
    }
    {
      const missileWorld = await arena(1, false);
      missileWorld.systems.infected!.configureHumanBrain();
      const thrower = missileWorld.entities.get(
        missileWorld.systems.infected!.spawn('infected.alpha', { x: 10, z: 0 }, { alphaType: 'thrower', state: 'chase' }),
      )!;
      const missile = missileWorld.entities.get(
        missileWorld.systems.infected!.spawn('infected.runner', { x: 9, z: 0 }, { state: 'idle' }),
      )!;
      expect(
        missileWorld.systems.infected!.startSpecial(
          thrower.id,
          'alpha.living-missile',
          { id: 1, x: 0, z: 0 },
          { x: 10, z: 0, radius: 1, dx: -1, dz: 0 },
        ),
      ).toBe(true);
      for (let i = 0; i < 100 && thrower.infected!.specialAttack?.stage !== 'recovery'; i++) step(missileWorld, 1);
      expect(missile.health.current).toBeGreaterThan(0);
      expect(missile.infected!.human!.targetId).toBe(1);
      expect(missile.infected!.human!.mode).toBe('chase');
      expect(missile.combat!.staggerUntil - missileWorld.tick).toBeGreaterThanOrEqual(35);
      expect(Math.hypot(missile.transform.x, missile.transform.z)).toBeGreaterThanOrEqual(1.5);
      expect(Math.hypot(missile.transform.x, missile.transform.z)).toBeLessThanOrEqual(3);
      step(missileWorld, 37);
      expect(['chase', 'attack']).toContain(missile.infected!.state);
    }
    {
      const thrownWorld = await arena(57, false),
        player = thrownWorld.entities.get(1)!;
      player.health.current = player.health.max = 1000;
      bindL10LabFixture(thrownWorld);
      const pursuit = installMegaPursuit(thrownWorld, { introduceTick: null, resident: () => true });
      const mega = thrownWorld.entities.get(pursuit.introduce({ x: 20, z: 0 }))!;
      const thrown = spawn(thrownWorld, 'runner', 21.5, 0, 'idle');
      mega.infected!.specialCooldowns = { 'alpha.roar': Infinity, 'alpha.grab-throw': Infinity };
      step(thrownWorld, 1);
      expect(mega.infected!.specialAttack?.move).toBe('alpha.living-missile');
      expect(mega.infected!.specialAttack!.activeTick - mega.infected!.specialAttack!.startTick).toBe(
        megaAlpha.moves['alpha.living-missile'].windup,
      );
      step(thrownWorld, 160);
      expect(thrown.infected!.thrownBy).toBeUndefined();
      expect(thrown.health.current).toBeLessThan(thrown.health.max);
      expect(
        thrownWorld.events
          .events()
          .some(
            event =>
              event.type === 'infected.attack' &&
              event.sourceId === mega.id &&
              event.targetId === player.id &&
              event.special === 'alpha.living-missile' &&
              event.amount === 20,
          ),
      ).toBe(true);
      expect(player.survivor!.knockdown?.until).toBeGreaterThan(thrownWorld.tick);
      const existingDown = { started: thrownWorld.tick - 10, until: thrownWorld.tick + 10 };
      player.survivor!.knockdown = { ...existingDown };
      thrownWorld.systems.combat!.damage.apply({
        sourceId: mega.id,
        targetId: player.id,
        attackId: 999999,
        actionId: 'infected.alpha.living-missile',
        origin: mega.transform,
        direction: { x: -1, z: 0 },
        base: 20,
        multiplier: 1,
        type: 'projectile',
        knockback: 0,
        stagger: 0,
        knockdownTicks: 48,
      });
      expect(player.survivor!.knockdown).toEqual(existingDown);

      const bystander = spawn(thrownWorld, 'runner', 40, 0, 'idle');
      const impact = {
        sourceId: mega.id, targetId: bystander.id, attackId: 999998, actionId: 'infected.alpha.living-missile',
        origin: mega.transform, direction: { x: 1, z: 0 }, base: 15, multiplier: 1,
        type: 'projectile' as const, knockback: 0, stagger: 0,
      };
      expect(thrownWorld.systems.combat!.damage.apply(impact)).toBe(0);
      expect(thrownWorld.systems.combat!.damage.apply({ ...impact, actionId: 'infected.throw-fall' })).toBeGreaterThan(0);

      const debrisWorld = await arena(59, false),
        debrisPlayer = debrisWorld.entities.get(1)!;
      debrisPlayer.health.current = debrisPlayer.health.max = 1000;
      bindL10LabFixture(debrisWorld);
      const debrisPursuit = installMegaPursuit(debrisWorld, { introduceTick: null, resident: () => true });
      const debrisMega = debrisWorld.entities.get(debrisPursuit.introduce({ x: 20, z: 0 }))!;
      debrisMega.infected!.specialCooldowns = { 'alpha.roar': Infinity, 'alpha.living-missile': Infinity };
      debrisWorld.systems.props = new PropSystem(debrisWorld);
      debrisWorld.systems.props.spawn({
        id: 'mega-test-debris',
        assetId: 'prop.traffic-cone',
        position: [21, 0, 0],
        yaw: 0,
        scale: [1, 1, 1],
        minTier: 0,
        maxTier: 5,
        allowRoad: true,
        lightGroup: '',
        visualAabb: { min: [20.5, 0, -0.5], max: [21.5, 1, 0.5] },
      });
      step(debrisWorld, 1);
      expect(debrisMega.infected!.specialAttack?.move).toBe('alpha.grab-throw');
      expect(
        debrisWorld.events
          .events()
          .some(
            event =>
              event.type === 'telegraph' &&
              event.sourceId === debrisMega.id &&
              event.special === 'alpha.grab-throw' &&
              event.duration >= 0.8,
          ),
      ).toBe(true);
      for (let i = 0; i < 190; i++) {
        debrisWorld.systems.props.prePhysics();
        step(debrisWorld, 1);
        debrisWorld.systems.props.postPhysics();
      }
      expect(debrisWorld.events.events().some(event => event.type === 'infected.prop-thrown' && event.sourceId === debrisMega.id)).toBe(
        true,
      );
      expect(
        debrisWorld.events
          .events()
          .some(
            event =>
              event.type === 'infected.attack' &&
              event.sourceId === debrisMega.id &&
              event.targetId === debrisPlayer.id &&
              event.special === 'alpha.grab-throw' &&
              event.amount === 25,
          ),
      ).toBe(true);
      expect(debrisPlayer.survivor!.knockdown?.until).toBeGreaterThan(debrisWorld.tick);
      expect(
        debrisWorld.events.events().filter(event => event.type === 'mega.move-impact' && event.sourceId === debrisMega.id),
      ).toHaveLength(1);

      const leapWorld = await arena(58, false),
        courier = leapWorld.entities.get(1)!;
      courier.health.current = courier.health.max = 1000;
      bindL10LabFixture(leapWorld);
      const leapPursuit = installMegaPursuit(leapWorld, { introduceTick: null, resident: () => true });
      const leaper = leapWorld.entities.get(leapPursuit.introduce({ x: 20, z: 0 }))!;
      expect(
        leapWorld.systems.infected!.startSpecial(
          leaper.id,
          'alpha.pounce',
          { id: courier.id, x: 0, z: 0 },
          { x: 20, z: 0, radius: 4, dx: -1, dz: 0 },
        ),
      ).toBe(true);
      expect(leaper.infected!.specialAttack!.activeTick - leaper.infected!.specialAttack!.startTick).toBe(54);
      step(leapWorld, 130);
      expect(
        leapWorld.events
          .events()
          .some(
            event =>
              event.type === 'infected.attack' && event.sourceId === leaper.id && event.targetId === courier.id && event.amount === 30,
          ),
      ).toBe(true);
      expect(courier.health.current).toBe(970);
      expect(courier.survivor!.knockdown?.until).toBeGreaterThan(leapWorld.tick);
      expect(leapWorld.events.events().filter(event => event.type === 'mega.move-impact' && event.sourceId === leaper.id)).toHaveLength(1);
      expect(leapWorld.events.events().some(event => event.type === 'vfx.effect' && event.kind === 'explosion')).toBe(false);

      // Even after recovery, a different move must wait three seconds from the last start.
      leaper.infected!.specialAttack = undefined;
      leaper.infected!.specialRecoveryUntil = 0;
      leaper.infected!.cooldown = 0;
      leaper.infected!.state = 'chase';
      leaper.infected!.alphaSpecialStarted = leapWorld.tick - 179;
      const target = { id: courier.id, x: courier.transform.x, z: courier.transform.z };
      const area = { x: leaper.transform.x, z: leaper.transform.z, radius: 30, dx: 1, dz: 0 };
      expect(leapWorld.systems.infected!.startSpecial(leaper.id, 'alpha.roar', target, area)).toBe(false);
      leaper.infected!.alphaSpecialStarted = leapWorld.tick - 180;
      expect(leapWorld.systems.infected!.startSpecial(leaper.id, 'alpha.roar', target, area)).toBe(true);

      const rangedWorld = await arena(60, false);
      bindL10LabFixture(rangedWorld);
      const rangedPursuit = installMegaPursuit(rangedWorld, { introduceTick: null, resident: () => true });
      const rangedMega = rangedWorld.entities.get(rangedPursuit.introduce({ x: 20, z: 0 }))!;
      rangedMega.infected!.specialCooldowns = { 'alpha.roar': Infinity, 'alpha.grab-throw': Infinity };
      step(rangedWorld, 1);
      expect(rangedMega.infected!.specialAttack?.move).toBe('alpha.pounce');

      const roarWorld = await arena(63, false);
      bindL10LabFixture(roarWorld);
      const roarPursuit = installMegaPursuit(roarWorld, { introduceTick: null, resident: () => true });
      const roaringMega = roarWorld.entities.get(roarPursuit.introduce({ x: 20, z: 0 }))!;
      roarWorld.systems.infected!.hearing.lineOfSight = () => false;
      roarWorld.systems.infected!.director.inPlayerView = () => false;
      expect(roarWorld.systems.infected!.alphaSupport.tryStart(roaringMega, roarWorld.entities.get(1)!)).toBe(true);
      expect(roaringMega.infected!.specialAttack?.move).toBe('alpha.roar');

      const rubbleWorld = await arena(61, false);
      for (let i = 0; i < 4; i++) rubbleWorld.systems.hazards!.debris.spawn(i, { x: 50, z: 50 }, rubbleWorld.tick);
      expect(rubbleWorld.systems.hazards!.debris.pieces).toHaveLength(32);
      bindL10LabFixture(rubbleWorld);
      const rubblePursuit = installMegaPursuit(rubbleWorld, { introduceTick: null, resident: () => true });
      const rubbleMega = rubbleWorld.entities.get(rubblePursuit.introduce({ x: 20, z: 0 }))!;
      rubbleMega.infected!.specialCooldowns = { 'alpha.roar': Infinity };
      step(rubbleWorld, 1);
      expect(rubbleMega.infected!.specialAttack?.move).toBe('alpha.grab-throw');
      const chunk = rubbleWorld.systems.hazards!.debris.pieces.find(piece => piece.material === 'concrete');
      expect(rubbleWorld.systems.hazards!.debris.pieces).toHaveLength(33);
      expect(chunk?.body.collider(0).collisionGroups()).toBe(0x00010001);
      step(rubbleWorld, 120);
      expect(rubbleWorld.events.events().some(event => event.type === 'infected.prop-thrown' && event.sourceId === rubbleMega.id)).toBe(
        true,
      );
      expect(chunk!.body.isEnabled()).toBe(true);

      const dodgeWorld = await arena(62, false),
        dodger = dodgeWorld.entities.get(1)!;
      dodger.health.current = dodger.health.max = 1000;
      bindL10LabFixture(dodgeWorld);
      const dodgePursuit = installMegaPursuit(dodgeWorld, { introduceTick: null, resident: () => true });
      const throwerMega = dodgeWorld.entities.get(dodgePursuit.introduce({ x: 20, z: 0 }))!;
      throwerMega.infected!.specialCooldowns = { 'alpha.roar': Infinity };
      step(dodgeWorld, 1);
      expect(throwerMega.infected!.specialAttack?.move).toBe('alpha.grab-throw');
      // A sidestep begins at the tell and clears the landing radius before launch.
      for (let i = 0; i < 60; i++) {
        dodger.transform.z += 0.06;
        dodgeWorld.spatial.set(dodger.id, dodger.transform.x, dodger.transform.z);
        step(dodgeWorld, 1);
      }
      expect(dodger.transform.z).toBeGreaterThan(3.5);
      step(dodgeWorld, 160);
      expect(dodger.health.current).toBe(1000);

      const aimWorld = await arena(64, false),
        movingCourier = aimWorld.entities.get(1)!;
      bindL10LabFixture(aimWorld);
      const aimPursuit = installMegaPursuit(aimWorld, { introduceTick: null, resident: () => true });
      const aimingMega = aimWorld.entities.get(aimPursuit.introduce({ x: 20, z: 0 }))!;
      movingCourier.survivor!.velocity = { x: 0, z: 3 };
      expect(
        aimWorld.systems.infected!.startSpecial(
          aimingMega.id,
          'alpha.grab-throw',
          { id: movingCourier.id, x: 0, z: 0 },
          { x: 20, z: 0, radius: 1, dx: -1, dz: 0 },
        ),
      ).toBe(true);
      const aim = aimingMega.infected!.specialAttack!;
      expect(aim.target.z).toBeCloseTo(3);
      const aimLength = Math.hypot(aim.target.x - 20, aim.target.z);
      expect(aim.area.dx).toBeCloseTo((aim.target.x - 20) / aimLength);
      expect(aim.area.dz).toBeCloseTo(aim.target.z / aimLength);

      const wallWorld = await arena(65, false);
      bindL10LabFixture(wallWorld);
      const wallPursuit = installMegaPursuit(wallWorld, { introduceTick: null, resident: () => true });
      const chargingMega = wallWorld.entities.get(wallPursuit.introduce({ x: 20, z: 0 }))!;
      expect(
        wallWorld.systems.infected!.startSpecial(
          chargingMega.id,
          'alpha.charge',
          { id: 1, x: 0, z: 0 },
          { x: 20, z: 0, radius: 1, dx: -1, dz: 0 },
        ),
      ).toBe(true);
      const wall = { x: 10, z: 0, y: 1, halfX: 0.3, halfZ: 5, halfY: 1 };
      wallWorld.solids.setBarrier('mega-charge-test', wall);
      for (let i = 0; i < 120 && !chargingMega.infected!.specialAttack?.obstructionUntil; i++) step(wallWorld, 1);
      expect((chargingMega.infected!.specialAttack?.obstructionUntil ?? 0) - wallWorld.tick).toBe(120);
      expect(chargingMega.combat!.staggerUntil - wallWorld.tick).toBe(120);
    }
  } finally {
    for (const world of worlds.splice(firstWorld)) world.dispose();
  }
}

test('every human and animal role validates and spawns with its catalog health and speed; every attack is telegraphed', async () => {
  await alphaTypeContracts();
  // Mission-specific acquisition ranges must not change the ordinary runner.
  for (const level of levelIds) {
    const w = await arena();
    w.scenario = level;
    w.systems.infected!.configureHumanBrain();
    const e = spawn(w, 'runner', 2),
      brain = e.infected!.human!;
    brain.mode = 'chase';
    brain.targetId = 1;
    brain.pauseUntil = 0;
    step(w, 1);
    expect(
      w.events.events().some(event => event.type === 'telegraph' && event.sourceId === e.id),
      `${level}: shared lunge acquisition`,
    ).toBe(true);
    expect(e.health.max, `${level}: shared runner toughness`).toBe(humanInfected[0].hp * INFECTED_TOUGHNESS);
    expect(e.combat!.damageMultiplier, `${level}: no mission damage multiplier`).toBe(1);
  }
  {
    const w = await arena();
    w.scenario = 'L3';
    w.systems.infected!.configureHumanBrain();
    const e = spawn(w, 'runner', 1.8),
      b = e.infected!,
      brain = b.human!;
    brain.mode = 'chase';
    brain.targetId = 1;
    brain.pauseUntil = 0;
    step(w, 1);
    const first = w.events.events().find(event => event.type === 'telegraph' && event.sourceId === e.id)!;
    expect(first).toBeDefined();
    // Interrupt a real windup with nonlethal hits (lunge poise absorbs the first light one). The original attack
    // cycle still owns recovery; a short flinch must not grant an immediate retry.
    for (let shot = 0; shot < 2; shot++) w.systems.combat!.damage.apply({
      attackId: 999,
      actionId: 'weapon.handgun',
      sourceId: 1,
      targetId: e.id,
      origin: { x: 0, z: 0 },
      direction: { x: 1, z: 0 },
      base: 0.01,
      multiplier: 1,
      type: 'bullet',
      knockback: 0,
      stagger: 0.25,
    });
    step(w, Math.round(campaignTuning.infected.attackCycleS * 60) - 1);
    expect(w.events.events().filter(event => event.type === 'telegraph' && event.sourceId === e.id)).toHaveLength(1);
    step(w, 1);
    expect(w.events.events().filter(event => event.type === 'telegraph' && event.sourceId === e.id)).toHaveLength(2);
  }
  {
    const w = await arena(1, false);
    w.scenario = 'L5';
    w.systems.infected!.configureHumanBrain();
    const e = spawn(w, 'runner', 9),
      brain = e.infected!.human!;
    brain.mode = 'chase';
    brain.targetId = 1;
    brain.pauseUntil = 0;
    for (let i = 0; i < 180 && e.infected!.state !== 'attack'; i++) step(w, 1);
    expect(brain.mode, 'an active windup is not counted as chasing').toBe('attack');
    const start = e.transform.x;
    expect(start).toBeGreaterThan(2);
    expect(start).toBeLessThanOrEqual(campaignTuning.infected.lungeRangeM);
    const warning = w.events.events().find(event => event.type === 'telegraph' && event.sourceId === e.id);
    expect(warning).toMatchObject({ target: { id: 1 }, duration: 0.35 });
    step(w, 19);
    expect(e.transform.x, 'the L5 approach keeps moving during its warning').toBeLessThan(start - 1);
    expect(
      w.events.events().filter(event => event.type === 'combat.hit' && event.sourceId === e.id),
      'no damage before the telegraph finishes',
    ).toHaveLength(0);
    let returnedToChase = false;
    for (let i = 0; i < 45; i++) {
      const attacking = e.infected!.state === 'attack';
      step(w, 1);
      if (attacking && e.infected!.state !== 'attack' && brain.mode === 'chase') returnedToChase = true;
    }
    const hits = w.events.events().filter(event => event.type === 'combat.hit' && event.sourceId === e.id && event.targetId === 1);
    expect(hits.length, 'the moving approach must physically reach a stationary courier').toBeGreaterThan(0);
    expect(Math.hypot(e.transform.x, e.transform.z), 'the attack never extends its physical strike reach').toBeLessThanOrEqual(1.25);
    expect(returnedToChase, 'a resolved attack returns to chase intent').toBe(true);

    const resting = await arena();
    resting.scenario = 'L5';
    resting.systems.infected!.configureHumanBrain();
    const stopped = spawn(resting, 'runner', 6),
      stoppedBrain = stopped.infected!.human!;
    stoppedBrain.mode = 'chase';
    stoppedBrain.targetId = 1;
    stoppedBrain.pauseUntil = 0;
    step(resting, 1);
    expect(
      resting.events.events().some(event => event.type === 'telegraph' && event.sourceId === stopped.id),
      'a stopped attacker cannot claim extra approach distance it has not built speed to cover',
    ).toBe(false);
  }

  {
    for (const moving of [false, true]) {
      const w = await arena(1, false);
      w.scenario = 'L6';
      const e = spawn(w, 'runner', 4.3);
      if (moving) w.setInput({ move: { x: -1, z: 0 } });
      step(w, 1);
      const cue = w.events.events().find(event => event.type === 'telegraph' && event.sourceId === e.id);
      expect(cue, 'a distant ordinary runner must close before its shared warning').toBeUndefined();
      step(w, 179);
      const damage = w.events.events().filter(event => event.type === 'combat.hit' && event.targetId === 1 && event.amount > 0);
      expect(damage.length > 0, 'an out-of-reach runner can still be outrun').toBe(!moving);
      if (!moving) expect(damage[0]).toMatchObject({ amount: 10 });
    }
    const close = await arena(1, false);
    close.scenario = 'L2';
    const reaching = spawn(close, 'runner', 1.3);
    close.setInput({ move: { x: -1, z: 0 } });
    step(close, 20);
    expect(
      close.events.events().some(event => event.type === 'combat.hit' && event.sourceId === reaching.id),
      'windup stays readable',
    ).toBe(false);
    step(close, 40);
    const graze = close.events.events().find(event => event.type === 'combat.hit' && event.sourceId === reaching.id && event.amount > 0);
    const planted = await arena(1, false);
    planted.scenario = 'L2';
    const fullContact = spawn(planted, 'runner', 1.3);
    step(planted, 60);
    const plantedHit = planted.events
      .events()
      .find(event => event.type === 'combat.hit' && event.sourceId === fullContact.id && event.amount > 0);
    expect(plantedHit, 'a planted target still takes the authored wound').toMatchObject({ amount: 10 });
    expect(graze?.type === 'combat.hit' && graze.amount, 'a moving lunge lands the same damage as a planted target').toBe(
      plantedHit?.type === 'combat.hit' && plantedHit.amount,
    );

    const late = await arena(1, false);
    late.scenario = 'L6';
    const unchanged = spawn(late, 'runner', 1.3);
    late.setInput({ move: { x: -1, z: 0 } });
    step(late, 60);
    expect(
      late.events.events().find(event => event.type === 'combat.hit' && event.sourceId === unchanged.id && event.amount > 0),
      'later campaigns retain their authored moving damage',
    ).toMatchObject({ amount: 10 });

    for (const moving of [false, true]) {
      const ruined = await arena(1, false);
      ruined.scenario = 'L7';
      const runner = spawn(ruined, 'runner', 1.3);
      if (moving) ruined.setInput({ move: { x: -1, z: 0 } });
      step(ruined, 60);
      expect(
        ruined.events.events().find(event => event.type === 'combat.hit' && event.sourceId === runner.id && event.amount > 0),
        'L7 ordinary runner lunges retain their authored damage',
      ).toMatchObject({ amount: 10 });
    }

    const closing = await arena(1, false);
    closing.scenario = 'L2';
    const pursuer = spawn(closing, 'runner', 8);
    let warningDistance = 0;
    closing.events.on('telegraph', event => {
      if (event.type === 'telegraph' && event.sourceId === pursuer.id) {
        const player = closing.entities.get(1)!.transform;
        warningDistance = Math.hypot(pursuer.transform.x - player.x, pursuer.transform.z);
        expect(Math.hypot(event.target!.x - player.x, event.target!.z - player.z), 'ordinary lunge lead is bounded').toBeLessThanOrEqual(
          1.600001,
        );
      }
    });
    for (let i = 0; i < 240 && !warningDistance; i++) {
      closing.setInput({ move: { x: -1, z: 0 }, walk: true });
      closing.update();
    }
    expect(warningDistance, 'a closing pursuer must warn before entering the old contact-only start ring').toBeGreaterThan(
      campaignTuning.infected.lungeRangeM,
    );
  }

  {
    const w = await arena();
    w.scenario = 'L6';
    w.systems.infected!.configureHumanBrain();
    const e = spawn(w, 'runner', 1.8),
      decoy = spawnDummy(w, 'human.decoy', { x: 24, z: 0 }, { faction: 'civilian' });
    const b = e.infected!,
      brain = b.human!;
    brain.mode = 'chase';
    brain.targetId = 1;
    brain.pauseUntil = 0;
    b.heardTargetId = decoy;
    step(w, 1);
    expect(w.events.events().find(event => event.type === 'telegraph' && event.sourceId === e.id)).toMatchObject({ target: { id: 1 } });
  }

  validateInfected();
  expect(infectedDefinitions.every(def => def.bar)).toBe(true);
  expect(() => validateInfected([{ ...humanInfected[0], windup: 0.1 }])).toThrow();
  const w = await arena();
  for (const [i, def] of [...humanInfected, ...animalInfected].entries()) {
    const e = w.entities.get(w.systems.infected!.spawn(def.id, { x: i * 2 - 12, z: 10 }, { perched: false }))!;
    expect(e.health.max, def.id).toBe(def.hp * INFECTED_TOUGHNESS);
    expect(e.infected!.speed, def.id).toBe(def.speed);
    if (e.infected!.hidden) {
      w.solids.relocate(e, { x: 2, y: 0.7, z: 0 }, 'scripted.teleport');
      step(w, 6);
    }
    expect(e.combat!.radius, def.id).toBe(def.radius);
    expect(clickable(e), def.id).toBe(true);
    expect(w.systems.combat!.query.nearby(e.transform, 0.001), def.id).toContain(e.id);
    expect(
      w.systems.combat!.query.melee(1, e.transform, { x: 1, z: 0 }, 0.001, 360, 100).map(t => t.id),
      def.id,
    ).toContain(e.id);
    expect(w.systems.combat!.query.ray(1, e.transform, { x: 1, z: 0 }, 0.001)?.id, def.id).toBe(e.id);
    expect(hit(w, e, 'melee', 0.01, e.transform), def.id).toBeGreaterThan(0);
  }
  for (const def of infectedDefinitions) {
    const t = await arena(1, false),
      e = spawn(t, def.id.slice(9), 0.9);
    if (def.special === 'explode') e.health.current = 0;
    step(t, 130);
    const log = t.events.events(),
      hits = log.filter(
        event =>
          event.type === 'combat.hit' &&
          (event.actionId.startsWith('infected.') || event.actionId.startsWith('alpha.')) &&
          event.amount > 0,
      );
    if (def.special !== 'scream') expect(hits.length, def.id).toBeGreaterThan(0);
    for (const event of hits) {
      if (event.type !== 'combat.hit') continue;
      const telegraph = log.find(
        entry => entry.type === 'telegraph' && entry.sourceId === event.sourceId && entry.attackId === event.attackId,
      );
      expect(telegraph, def.id).toBeDefined();
      expect(event.tick - telegraph!.tick, def.id).toBeGreaterThanOrEqual(def.special === 'charge' ? 48 : 21);
    }
  }
  // An approach windup must represent a real reachable attack, rather than
  // increasing the threat ledger with a leap that cannot reach its victim.
  const approach = await arena(1, false);
  approach.scenario = 'L10';
  const courier = approach.entities.get(1)!;
  courier.health.current = courier.health.max = 1000;
  const dog = spawn(approach, 'dog', 7),
    contacts: { tick: number; distance: number; amount: number }[] = [];
  approach.events.on('infected.attack', event => {
    if (event.type === 'infected.attack' && event.sourceId === dog.id && event.targetId === 1)
      contacts.push({
        tick: event.tick,
        amount: event.amount,
        distance: Math.hypot(dog.transform.x - courier.transform.x, dog.transform.z - courier.transform.z),
      });
  });
  step(approach, 420);
  const warning = approach.events.events().find(e => e.type === 'telegraph' && e.sourceId === dog.id);
  expect(warning?.type === 'telegraph' && 'duration' in warning && warning.duration).toBeGreaterThanOrEqual(0.6);
  expect(contacts.length, 'the telegraphed approach reaches a stationary courier').toBeGreaterThan(1);
  for (let i = 0; i < contacts.length; i++) {
    expect(contacts[i].distance, 'actual bite reach').toBeLessThanOrEqual(2);
    expect(contacts[i].amount, 'unarmored bite damage').toBe(10);
    if (i) expect(contacts[i].tick - contacts[i - 1].tick, 'bite cooldown').toBeGreaterThanOrEqual(120);
  }

  // Shared attack families must connect with actual running input. A cue or
  // attempted attack is insufficient: require accepted damage while moving.
  for (const role of [...infectedDefinitions.filter(def => def.special !== 'scream').map(def => def.id.slice(9)), 'mega-alpha']) {
    const w = await arena(1, false),
      player = w.entities.get(1)!;
    player.health.current = player.health.max = 10_000;
    const attacker = spawn(w, role === 'mega-alpha' ? 'alpha' : role, 1.3);
    attacker.infected!.hidden = false;
    attacker.infected!.perched = false;
    if (role === 'mega-alpha') {
      installPursuitSpecials(w);
      attacker.infected!.pursuit = true;
      attacker.infected!.speed = megaAlpha.cruiseMs;
    }
    let movingHits = 0,
      pendingHits = 0;
    w.events.on('infected.attack', event => {
      if (event.type === 'infected.attack' && event.sourceId === attacker.id && event.targetId === 1 && event.amount > 0) pendingHits++;
    });
    for (let i = 0; i < 600; i++) {
      const dx = player.transform.x + 3,
        dz = player.transform.z,
        radius = Math.hypot(dx, dz),
        correction = (3 - radius) * 2;
      const x = -dz + dx * correction,
        z = dx + dz * correction,
        length = Math.hypot(x, z);
      const before = { x: player.transform.x, z: player.transform.z };
      w.setInput({ move: { x: x / length, z: z / length } });
      w.update();
      if (Math.hypot(player.transform.x - before.x, player.transform.z - before.z) * 60 > 0.2) movingHits += pendingHits;
      pendingHits = 0;
    }
    expect(movingHits, `${role}: a running circle cannot suppress every attack`).toBeGreaterThan(0);
    w.dispose();
    worlds.pop();
  }
  // Light firearm hits keep a visible reaction while preserving heavy/Alpha windups.
  const fire = (w: SimWorld, target: EntitySnapshot) =>
    w.systems.combat!.damage.apply({
      attackId: w.tick + 1,
      actionId: 'weapon.flamethrower',
      sourceId: 1,
      targetId: target.id,
      origin: { x: 0, z: 0 },
      direction: { x: 1, z: 0 },
      base: 1,
      multiplier: 1,
      type: 'bullet',
      knockback: 0.1,
      stagger: 0.15,
    });
  for (const role of ['brute', 'butcher', 'armored', 'bloated', 'screamer', 'alpha']) {
    const w = await arena(),
      e = spawn(w, role, 2);
    e.infected!.state = 'attack';
    e.infected!.until = w.tick + 60;
    e.combat!.attacking = true;
    for (let i = 0; i < 20; i++) {
      fire(w, e);
      step(w, 1);
    }
    expect(e.infected!.state, `${role}: windup state survives automatic fire`).toBe('attack');
    expect(e.combat!.attacking, `${role}: attack remains live`).toBe(true);
    expect(e.combat!.staggerUntil, `${role}: bullets do not install a stagger`).toBe(0);
  }
  {
    const w = await arena(),
      e = spawn(w, 'runner', 2);
    fire(w, e);
    const first = e.combat!.staggerUntil;
    expect(first).toBeGreaterThan(w.tick);
    for (let i = 0; i < 20; i++) {
      fire(w, e);
      step(w, 1);
    }
    expect(e.combat!.staggerUntil).toBe(first);
    step(w, 31);
    fire(w, e);
    expect(e.combat!.staggerUntil).toBe(w.tick + 9);
  }
  {
    const w = await arena(),
      e = spawn(w, 'brute', 2);
    fire(w, e);
    const first = e.combat!.staggerUntil;
    expect(first).toBe(w.tick + 9);
    step(w, 20);
    fire(w, e);
    expect(e.combat!.staggerUntil).toBe(first);
    step(w, 73);
    fire(w, e);
    expect(e.combat!.staggerUntil).toBe(w.tick + 9);
  }
  {
    const w = await arena(),
      e = spawn(w, 'runner', 2);
    e.infected!.state = 'attack';
    e.infected!.until = w.tick + 1;
    e.combat!.attacking = true;
    fire(w, e);
    expect(e.combat!.staggerUntil, 'ordinary final-half windup is committed').toBe(0);
    expect(e.combat!.attacking).toBe(true);
    // Lunge poise: the first light hit early in a runner's windup is shrugged off, a second one cancels it.
    e.infected!.attackId = 777;
    e.infected!.until = w.tick + 21;
    fire(w, e);
    expect(e.combat!.staggerUntil, 'lunge windup absorbs one light hit').toBe(0);
    expect(e.combat!.attacking).toBe(true);
    fire(w, e);
    expect(e.combat!.staggerUntil, 'a second light hit in the same windup cancels it').toBeGreaterThan(w.tick);
  }
  {
    const w = await arena(),
      e = spawn(w, 'elephant', 2);
    setArenaBoss(e, { arena: 'elephant', slot: 0, engaged: true, exposedUntil: 0, readyAt: 0 });
    w.level = { ...w.level!, hooks: level8Hooks };
    fire(w, e);
    const first = e.combat!.staggerUntil;
    step(w, 20);
    fire(w, e);
    expect(e.combat!.staggerUntil, 'zoo boss light-hit poise uses the heavy cooldown').toBe(first);
    e.infected!.state = 'attack';
    e.infected!.until = w.tick + 60;
    e.combat!.attacking = true;
    fire(w, e);
    expect(e.combat!.attacking, 'zoo boss windup survives light gunfire').toBe(true);
  }
  // Real catalog MG damage at contact: a heavy must finish an attack before dying.
  for (const role of ['brute', 'butcher']) {
    const w = await arena(1, false),
      e = spawn(w, role, 1.5),
      gun = action('weapon.army-mg');
    for (let i = 0; i < 600 && e.health.current > 0; i++) {
      if (i % Math.ceil(60 / gun.fireRate!) === 0)
        w.systems.combat!.damage.apply({
          attackId: i + 1,
          actionId: gun.id,
          sourceId: 1,
          targetId: e.id,
          origin: { x: 0, z: 0 },
          direction: { x: 1, z: 0 },
          base: gun.damage,
          multiplier: 1,
          type: 'bullet',
          knockback: gun.knockback,
          stagger: gun.stagger,
        });
      step(w, 1);
    }
    const hits = w.events.events().filter(event => event.type === 'combat.hit' && event.sourceId === e.id && event.targetId === 1);
    if (process.env.S54_PROBE === '1')
      console.info(
        JSON.stringify({ scenario: 'catalog-mg-contact', role, ticks: w.tick, playerHitsLanded: hits.length, targetHp: e.health.current }),
      );
    expect(hits.length, `${role}: reaches contact and attacks before real MG damage kills it`).toBeGreaterThan(0);
  }
  // Native 15 m firing matrix: three campaign gun tiers plus the authored
  // stagger-bearing light-firearm control. Hits use tiny damage to isolate AI.
  const weapons = [
    { id: 'weapon.handgun', every: 20, stagger: 0 },
    { id: 'weapon.hunting-rifle', every: 60, stagger: 0 },
    { id: 'weapon.assault-rifle', every: 8, stagger: 0 },
    { id: 'weapon.army-mg', every: 6, stagger: 0 },
    { id: 'weapon.flamethrower', every: 20, stagger: 0.15 },
    { id: 'weapon.rotary-minigun', every: 3, stagger: 0.1 },
  ];
  for (const role of ['brute', 'butcher', 'alpha', 'runner'])
    for (const weapon of weapons) {
      const w = await arena(1, false),
        e = spawn(w, role, 15);
      if (role === 'alpha') e.infected!.alphaType = 'brute';
      for (let i = 0; i < 600 && e.health.current > 0; i++) {
        if (i % weapon.every === 0)
          w.systems.combat!.damage.apply({
            attackId: i + 1,
            actionId: weapon.id,
            sourceId: 1,
            targetId: e.id,
            origin: { x: 0, z: 0 },
            direction: { x: 1, z: 0 },
            base: 0.01,
            multiplier: 1,
            type: 'bullet',
            knockback: 0,
            stagger: weapon.stagger,
          });
        step(w, 1);
      }
      const hits = w.events.events().filter(event => event.type === 'combat.hit' && event.sourceId === e.id && event.targetId === 1);
      if (process.env.S54_PROBE === '1')
        console.info(
          JSON.stringify({
            scenario: 'horde-arena-15m',
            role,
            weapon: weapon.id,
            ticks: w.tick,
            playerHitsLanded: hits.length,
            targetHp: e.health.current,
          }),
        );
      expect(
        hits.length,
        `${role}/${weapon.id}: attack connects through continuous fire (state=${e.infected!.state}, distance=${Math.hypot(e.transform.x, e.transform.z).toFixed(1)}, tick=${w.tick})`,
      ).toBeGreaterThan(0);
      if (role === 'alpha')
        expect(
          hits.some(event => event.type === 'combat.hit' && event.actionId.startsWith('alpha.')),
          `${weapon.id}: Alpha uses a signature move`,
        ).toBe(true);
    }
  {
    const w = await loadLevel('L10', 1, undefined, 0, { quality: 'low' });
    worlds.push(w);
    // The courier must not die here: a death retry restores the checkpoint (new Mega record and pursuit state).
    w.systems.combat!.damage.god = true;
    const courier = w.entities.get(1)!;
    Object.assign(courier.transform, { x: 1502, z: -30 });
    w.physics.playerBody!.setTranslation({ x: 1502, y: courier.transform.y, z: -30 }, true);
    w.spatial.set(courier.id, 1502, -30);
    w.systems.chunks!.update();
    w.systems.player!.locomotion.reset();
    const pursuit = l10PursuitOf(w)!,
      mega = w.entities.get(pursuit.introduce({ x: 966.9, z: -98.285 }))!;
    expect(w.systems.chunks!.resident(mega.transform.x, mega.transform.z)).toBe(false);
    Object.assign(pursuit.state, { passed: 'cure-route-23', route: ['cure-route-24', 'cure-route-25'], routeAt: -Infinity });
    const start = { x: mega.transform.x, z: mega.transform.z };
    for (let i = 0; i < 1200; i++) {
      followTenFrustum(w);
      w.applyInput(emptyInput(), 'keyboard');
      w.update();
    }
    expect(
      pursuit.state.coarseM,
      `coarse pursuit accumulates route travel from ${start.x.toFixed(1)},${start.z.toFixed(1)}`,
    ).toBeGreaterThan(30);
  }
  {
    const w = await loadLevel('L10', 1, undefined, 0, { quality: 'high' });
    worlds.push(w);
    const courier = w.entities.get(1)!;
    Object.assign(courier.transform, { x: 1498, z: -20 });
    w.physics.playerBody!.setTranslation({ x: 1498, y: courier.transform.y, z: -20 }, true);
    w.systems.combat!.damage.god = true;
    const pursuit = l10PursuitOf(w)!,
      mega = w.entities.get(pursuit.introduce({ x: 1234, z: 43 }))!;
    const barricades = w.systems.districts!.districts.flatMap(d =>
      d.decay.colliders
        .filter(c => c.id.startsWith('decay.makeshift-barricade') && !c.walkable)
        .map(c => ({
          x: (c.aabb.min[0] + c.aabb.max[0]) / 2 + d.origin[0],
          z: (c.aabb.min[2] + c.aabb.max[2]) / 2 + d.origin[1],
          y: 1,
          halfX: (c.aabb.max[0] - c.aabb.min[0]) / 2,
          halfZ: (c.aabb.max[2] - c.aabb.min[2]) / 2,
          halfY: 1,
        })),
    );
    for (let i = 0; i < 9000 && mega.transform.x < 1320; i++) {
      followTenFrustum(w);
      w.applyInput(emptyInput(), 'keyboard');
      w.update();
      if (i % 10 === 0)
        for (const box of barricades)
          if (
            Math.abs(box.x - mega.transform.x) < box.halfX + megaAlpha.radius &&
            Math.abs(box.z - mega.transform.z) < box.halfZ + megaAlpha.radius
          ) {
            expect(
              boxContact(box, mega.transform.x, mega.transform.z, megaAlpha.radius, { depth: 0, nx: 0, nz: 0, inside: false }).depth,
              'coarse detour preserves barricade collision',
            ).toBeLessThanOrEqual(1e-8);
          }
    }
    expect(mega.transform.x, 'unloaded pursuit follows the long barricade detour').toBeGreaterThan(1320);
  }
});

test('a crawler drops its pursuit assignment when the target starts turning or has turned between brain ticks', async () => {
  const { world, mission } = await loadMission('L4', 1);
  worlds.push(world);
  mission.loadCheckpoint('turn');
  const ai = world.systems.infected!;
  const outbreak = world.systems.npcs!.civilians.outbreak!;
  for (const immediate of [false, true]) {
    const target = world.entities.get(outbreak.spawnPedestrian({ x: -64, z: -39.5 }, { model: 'npc.national-guard' }))!;
    const crawler = spawn(world, 'crawler', -66, -39.5);
    expect(ai.press(crawler.id, target.id, world.tick + 600)).toBe(true);
    expect(crawler.infected!.pressureTarget?.id).toBe(target.id);
    if (immediate) outbreak.turnNow(target);
    else outbreak.infect(target, crawler.id);
    expect(target.health.current).toBeGreaterThan(0);
    ai.update();
    expect(crawler.infected!.heardTargetId).not.toBe(target.id);
    expect(crawler.infected!.pressureTarget).toBeUndefined();
    ai.release(crawler);
  }
});

test('perception: sight cone, facing-independent gunshots, silent melee misses, bounded kill noise, screamer radius', async () => {
  // Finale reservations must not sleep their own admitted members.
  {
    const w = await loadLevel('L10', 0, undefined, 0, { quality: 'high' });
    worlds.push(w);
    const ai = w.systems.infected!,
      player = w.entities.get(1)!;
    const x = player.transform.x,
      z = player.transform.z;
    const assault = ai.spawn('infected.dog', { x: x + 12, z }, { state: 'chase' });
    const ambient = ai.spawn('infected.runner', { x: x + 4, z }, { state: 'chase' });
    w.systems.missions!.state.states['cure-installed'] = true;
    l10EncountersOf(w)!.state.spawned['dispersal-assault:service:test'] = assault;
    ai.population.reserve('test', ai.population.cap - 1);
    w.systems.chunks!.update();
    expect(w.entities.get(assault), 'the reserved assault member stays simulated').toBeDefined();
    expect(w.entities.get(ambient), 'nobody vanishes before her eyes').toBeDefined();
    const corner = hiddenNear(w, { x: Math.round(x) + 4, z: Math.round(z) }, 2)!;
    Object.assign(w.entities.get(ambient)!.transform, corner);
    w.systems.chunks!.update();
    expect(w.entities.get(assault), 'the reserved assault member stays simulated').toBeDefined();
    expect(w.entities.get(ambient), 'excess ambient pressure yields its slot as soon as she cannot see him').toBeUndefined();
    // L10-04: the route budget counts that sleeper, since it wakes as soon as the count allows.
    expect(
      w.systems.chunks!.sleepingInfectedNear(player.transform),
      'a trimmed sleeper near the courier still counts',
    ).toBeGreaterThanOrEqual(1);
  }

  const w = await arena();
  // L10 authored assault actors begin beyond ordinary hearing range, but their
  // director press must keep them moving toward the courier until acquired.
  const assault = await arena();
  assault.scenario = 'L10';
  const assaultCourier = assault.entities.get(1)!;
  assaultCourier.transform.x = 0;
  assaultCourier.transform.z = 0;
  const entrant = assault.systems.infected!.spawn(
    'infected.runner',
    { x: -30, z: 0 },
    { state: 'chase', encounterRegion: 'dispersal-complex' },
  );
  const entrantEntity = assault.entities.get(entrant)!;
  chargeArrival(assault.systems.infected!, entrant, 1);
  const startX = entrantEntity.transform.x;
  step(assault, 90);
  expect(entrantEntity.transform.x, 'a pressed finale entrant closes from outside hearing range').toBeGreaterThan(startX + 1);
  expect(entrantEntity.infected!.pressureTarget?.id).toBe(1);
  // L10 roadblocks: a chaser that cannot reach the courier (shut gate) must not spend the shared A* budget every tick
  // ahead of a reachable member (low: hazmat stood 19 min in 'chase'). Since F2 a courier chase follows the shared flow
  // field and queues no A* search at all.
  for (const [i, wall] of [
    { x: 0, z: 4, halfX: 4.5, halfZ: 0.5 },
    { x: 0, z: -4, halfX: 4.5, halfZ: 0.5 },
    { x: 4, z: 0, halfX: 0.5, halfZ: 4.5 },
    { x: -4, z: 0, halfX: 0.5, halfZ: 4.5 },
  ].entries())
    assault.systems.infected!.setInfectedBlocker(990_000 + i, { ...wall, y: 1, halfY: 1 }, true);
  const walled = assault.entities.get(assault.systems.infected!.spawn('infected.firefighter', { x: 25, z: 0 }, { state: 'chase' }))!;
  walled.infected!.heardTargetId = 1;
  step(assault, 2);
  expect(
    assault.systems.infected!.paths.get(walled.agent!.key, assault.tick),
    'an unreachable courier chase queues no A* search',
  ).toBeUndefined();
  // r31-aggro (PO 11-10): a courier hit outranks a director assignment (it used to be ignored while the infected was pressed at a survivor).
  const pressed = spawn(w, 'runner', 4);
  pressed.infected!.pressureTarget = { id: 999, until: w.tick + 600 };
  hit(w, pressed, 'bullet', 1);
  expect(pressed.infected!.provoked?.id).toBe(1);
  expect(pressed.infected!.pressureTarget).toBeUndefined();
  w.systems.infected!.release(pressed);
  const noticedScript = spawn(w, 'runner', 8, 0, 'chase');
  noticedScript.infected!.scripted = { x: 40, z: 0 };
  step(w, 1);
  expect(noticedScript.infected!.scripted, 'scripted AI walks hands over within 9 m').toBeUndefined();
  expect(noticedScript.infected!.heardTargetId).toBe(1);
  const hurtScript = spawn(w, 'runner', 15, 0, 'chase');
  hurtScript.infected!.scripted = { x: 40, z: 0 };
  hit(w, hurtScript, 'bullet', 1);
  step(w, 1);
  expect(hurtScript.infected!.scripted, 'a hit hands a scripted walker over to its attacker').toBeUndefined();
  expect(hurtScript.infected!.heardTargetId).toBe(1);
  const inside = w.systems.infected!.spawn('infected.runner', { x: -10, z: 0 }),
    outside = w.systems.infected!.spawn('infected.runner', { x: 10, z: 0 });
  const far = w.systems.infected!.spawn('infected.runner', { x: -15, z: 0 }),
    angle = w.systems.infected!.spawn('infected.runner', { x: -5, z: 10 });
  step(w, 18);
  expect(w.entities.get(inside)!.infected!.state).toBe('chase');
  for (const id of [outside, far, angle]) expect(w.entities.get(id)!.infected!.state).toBe('idle');
  w.systems.combat!.setLoadout(['weapon.pistol'], ['weapon.grenade']);
  w.setInput({ left: { down: true, held: true, up: false }, aim: { x: 1, z: 0 } });
  step(w, 1);
  w.clearInput();
  step(w, 17);
  for (const id of [outside, far, angle]) expect(w.entities.get(id)!.infected!.state).toBe('chase');

  const n = await arena();
  const near = n.entities.get(n.systems.infected!.spawn('infected.runner', { x: 0, z: 5 }))!,
    beyond = n.entities.get(n.systems.infected!.spawn('infected.runner', { x: 0, z: 7 }))!;
  const swing = () => {
    n.setInput({ left: { down: true, held: true, up: false }, aim: { x: 1, z: 0 } });
    step(n, 1);
    n.clearInput();
    step(n, 30);
  };
  n.systems.combat!.setLoadout(['weapon.bat'], ['weapon.grenade']);
  swing();
  expect(near.infected!.state).toBe('idle');
  expect(n.events.events().filter(e => e.type === 'noise')).toHaveLength(0);
  const victim = n.entities.get(n.systems.infected!.spawn('infected.runner', { x: 1, z: 0 }))!;
  victim.health.current = 1;
  swing();
  expect(near.infected!.state).not.toBe('idle');
  expect(beyond.infected!.state).toBe('idle');
  expect(n.events.events().some(e => e.type === 'noise' && e.actionId === 'weapon.bat' && e.radius === 6)).toBe(true);

  const s = await arena();
  spawn(s, 'screamer', 1);
  const within = spawn(s, 'runner', 20.5, 0, 'idle'),
    past = spawn(s, 'runner', 22, 0, 'idle');
  step(s, 51);
  expect(within.infected!.state).not.toBe('idle');
  expect(past.infected!.state).toBe('idle');

  // A delayed L3 gunfire spill remembers the noise, not the shooter's later
  // live position. Losing a designated officer must not grant a player target.
  const { world: retreat, mission } = await loadMission('L3', 1);
  worlds.push(retreat);
  const player = retreat.entities.get(1)!;
  Object.assign(player.transform, { x: 120, z: 0 });
  followFrustum(retreat);
  for (const e of [...retreat.systems.infected!.active]) retreat.systems.infected!.release(e);
  const state = mission.state.l3!,
    home = { x: -15, z: 0 };
  state.phase = 'corridor';
  state.fallbackAt = 1;
  state.waves = [];
  const door = Object.keys(mission.def.anchors)
    .filter(name => name.startsWith('refuge-door-'))
    .sort(
      (a, b) =>
        Math.hypot(mission.def.anchors[a].x - home.x, mission.def.anchors[a].z - home.z) -
        Math.hypot(mission.def.anchors[b].x - home.x, mission.def.anchors[b].z - home.z),
    )[0];
  const controller = l3Internals(l3Of(mission)!);
  const officer = retreat.entities.get(state.officerIds[0])!;
  officer.health.current = 0;
  for (const targetId of [1, officer.id]) {
    const entry = { id: 0, door, home, segment: 1, at: retreat.tick, kind: 'spill' as const, targetId };
    state.pending = [entry];
    controller.emergePending(true);
    expect(entry.id, 'the native offscreen spill is actually admitted').toBeGreaterThan(0);
    const e = retreat.entities.get(entry.id)!,
      brain = e.infected!.human!;
    expect(brain.focusId, 'noise must not reveal the courier at her new position').not.toBe(1);
    expect([brain.search.originX, brain.search.originZ]).toEqual([home.x, home.z]);
    retreat.systems.infected!.release(e);
  }

  // PO 2026-11-10 ("L3 police team doesn't loose any health"): infected that reach a following squad officer land their normal
  // melee hit (runner damage, no bite), wear his shown health down and kill him with the last hit.
  const { world: duel } = await loadMission('L3', 1);
  worlds.push(duel);
  for (const e of [...duel.systems.infected!.active]) duel.systems.infected!.release(e);
  const ds = duel.systems.missions!.state.l3!,
    cop = duel.entities.get(ds.squadIds[0])!;
  ds.squad = [{ id: cop.id, farSince: 0 }];
  let dmg = 0;
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3,
      r = duel.entities.get(
        duel.systems.infected!.spawn(
          'infected.runner',
          { x: cop.transform.x + Math.cos(a) * 1.4, z: cop.transform.z + Math.sin(a) * 1.4 },
          { state: 'chase' },
        ),
      )!;
    r.health.current = r.health.max = 1e6;
    r.infected!.human!.targetId = cop.id;
    r.infected!.human!.mode = 'chase';
    dmg = 10 * r.combat!.damageMultiplier;
  }
  cop.health.current = 200;
  const hits: number[] = [];
  duel.events.on('infected.attack', ev => {
    if (ev.type === 'infected.attack' && ev.targetId === cop.id && ev.special !== 'bite') hits.push(ev.amount);
  });
  step(duel, 600);
  expect(hits.length, 'a plain melee hit lands on the officer').toBeGreaterThan(0);
  expect(
    hits.some(a => a === dmg),
    'the hit is the runner melee damage',
  ).toBe(true);
  expect(cop.health.current, 'a pack of six wears the officer down to death').toBeLessThan(200);
});

test('all levels recover nonlethal downs after seeded 10-20 s at full HP; explosives and burns kill for good', async () => {
  await checkPipeBombMega();
  const downTicks: number[] = [];
  for (const seed of [1, 2, 3, 1]) {
    const w = await arena(seed);
    w.systems.infected!.configureHumanBrain();
    const e = w.entities.get(w.systems.infected!.spawn('infected.runner', { x: 6, z: 0 }, { yaw: 0, variant: 'inf.cashier' }))!;
    step(w, 2);
    hit(w, e);
    const downAt = w.tick,
      recoverAt = e.infected!.recoverAt;
    expect(e.health.current).toBe(0);
    expect(e.infected!.knockdowns).toBe(1);
    expect(recoverAt - downAt).toBeGreaterThanOrEqual(lowS * 60);
    expect(recoverAt - downAt).toBeLessThanOrEqual(highS * 60);
    downTicks.push(recoverAt - downAt);
    step(w, 200);
    expect(e.corpse).toBeFalsy();
    expect(e.infected!.state).toBe('dead');
    const hitAt = w.tick;
    hit(w, e);
    const reset = e.infected!.recoverAt;
    expect(e.infected!.knockdowns, 'hitting the floor body is not a second knockdown').toBe(1);
    expect(reset - hitAt).toBeGreaterThanOrEqual(lowS * 60);
    step(w, reset - w.tick - 1);
    expect(e.health.current).toBe(0);
    step(w, 2);
    expect(e.health.current).toBe(e.health.max);
    expect(e.infected!.state).not.toBe('dead');
    expect(e.corpse).toBeFalsy();
    hit(w, e);
    expect(e.infected!.knockdowns).toBe(2);
    w.systems.infected!.release(e);
    const replacement = w.entities.get(w.systems.infected!.spawn('infected.runner', { x: 6, z: 0 }))!;
    expect(replacement.infected!.knockdowns, 'a pooled brain must not inherit the policy counter').toBeUndefined();
  }
  expect(downTicks[3]).toBe(downTicks[0]);
  expect(new Set(downTicks.slice(0, 3)).size).toBeGreaterThan(1);

  const w = await arena(3);
  w.systems.infected!.configureHumanBrain();
  const z = (x: number, zz: number) =>
    w.entities.get(w.systems.infected!.spawn('infected.runner', { x, z: zz }, { yaw: 0, variant: 'inf.cashier' }))!;
  const blasted = z(6, 0),
    downed = z(-6, 0),
    burned = z(0, 6);
  step(w, 2);
  hit(w, blasted, 'explosive');
  expect(blasted.infected!.recoverAt).toBe(-1);
  hit(w, downed);
  step(w, 30);
  hit(w, w.entities.get(downed.id)!, 'explosive', 40);
  w.systems.combat!.status.apply(burned, { kind: 'burning', duration: 10, maxStacks: 1, dps: 15, slow: 0 }, 1, 'throw.molotov');
  step(w, 60 * highS + 300);
  for (const e of [blasted, downed, burned]) {
    expect(w.entities.get(e.id)!.health.current).toBe(0);
    expect(w.entities.get(e.id)!.corpse, `${e.id} is a corpse`).toBe(true);
  }
  expect(w.entities.get(burned.id)!.body?.charred, 'a burning runner that would normally recover is a charred corpse').toMatchObject({
    at: expect.any(Number),
  });
  expect(burned.infected!.recoverAt).toBe(-1);
  // A nurse may accelerate a recoverable down, never undo an explosive kill.
  {
    const w = await arena();
    const blasted = spawn(w, 'runner', 4, -1),
      recoverable = spawn(w, 'runner', 4, 1);
    hit(w, blasted, 'explosive');
    hit(w, recoverable);
    const nurse = spawn(w, 'nurse', 6);
    step(w, 120);
    expect(recoverable.health.current).toBe(recoverable.health.max);
    expect(nurse.infected!.reviveUsed).toBe(true);
    expect(w.entities.get(blasted.id)!.health.current).toBe(0);
  }
  // Strict admission reserves downed actors' existing slots; no level may
  // silently turn a recoverable body into a permanent corpse to free a slot.
  for (const level of levelIds) {
    const w = await arena(1);
    w.scenario = level;
    w.systems.infected!.population.strict = true;
    w.systems.infected!.population.levelCap = 60;
    const bodies = Array.from({ length: 13 }, (_, i) => spawn(w, 'runner', -12 + i * 2, 8));
    const rocketVictim = spawn(w, 'runner', 15, 8);
    w.systems.combat!.damage.apply({
      attackId: 1000,
      actionId: 'weapon.rocket-launcher',
      sourceId: 1,
      targetId: rocketVictim.id,
      origin: { x: 0, z: 0 },
      direction: { x: 1, z: 0 },
      base: 999,
      multiplier: 1,
      type: 'explosive',
      knockback: 0,
      stagger: 0,
    });
    expect(rocketVictim.infected!.recoverAt, `${level}: rocket kills remain permanent`).toBe(-1);
    const risen = new Set<number>();
    w.events.on('infected.recovered', event => {
      if (event.type === 'infected.recovered') risen.add(event.sourceId);
    });
    for (const [i, body] of bodies.entries()) {
      // A blunt weapon: a killing blade blow may take the head, which is a permanent death (combat-body.test.ts).
      const actionId = ['weapon.crowbar', 'weapon.handgun', 'weapon.shotgun'][i % 3];
      w.systems.combat!.damage.apply({
        attackId: i + 1,
        actionId,
        sourceId: 1,
        targetId: body.id,
        origin: { x: 0, z: 0 },
        direction: { x: 1, z: 0 },
        base: 999,
        multiplier: 1,
        type: i % 3 ? 'bullet' : 'melee',
        knockback: 0,
        stagger: 0,
      });
      expect(body.infected!.recoverAt - w.tick, `${level}/${actionId}`).toBeGreaterThanOrEqual(lowS * 60);
      expect(body.infected!.recoverAt - w.tick, `${level}/${actionId}`).toBeLessThanOrEqual(highS * 60);
    }
    expect(w.systems.infected!.population.living, level).toBe(13);
    step(w, highS * 60 + 2);
    for (const body of bodies) {
      expect(body.health.current, `${level}/${body.id}`).toBe(body.health.max);
      expect(body.corpse, `${level}/${body.id}`).toBeFalsy();
      expect(risen.has(body.id), `${level}: actual recovery event`).toBe(true);
    }
    expect(w.entities.get(rocketVictim.id)?.health.current, `${level}: rocket victim stays down`).toBe(0);
    expect(w.entities.get(rocketVictim.id)?.corpse, `${level}: rocket corpse persists`).toBe(true);
    w.dispose();
    worlds.splice(worlds.indexOf(w), 1);
  }
});

test('bodies: a pile-up holds the melee ring yet keeps landing hits; large roles keep contact clearance; corpses persist past 100 bodies', async () => {
  const w = await arena(1, false),
    player = w.entities.get(1)!,
    start = player.health.current;
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5;
    w.systems.infected!.spawn(
      'infected.runner',
      { x: player.transform.x + Math.cos(a) * 3, z: player.transform.z + Math.sin(a) * 3 },
      { state: 'chase' },
    );
  }
  let closest = Infinity,
    attacking = 0;
  for (let tick = 0; tick < 300; tick++) {
    w.update();
    if (tick < 120) continue;
    for (const e of w.systems.infected!.active) {
      closest = Math.min(closest, Math.hypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z));
      if (e.infected!.state === 'attack') attacking++;
    }
  }
  expect(meleeRing).toBeLessThan(1.1);
  expect(closest).toBeGreaterThan(meleeRing - 0.03);
  expect(attacking).toBeGreaterThan(100);
  expect(player.health.current).toBeLessThan(start);

  for (const role of ['infected.butcher', 'infected.gorilla']) {
    const b = await arena(1, false),
      p = b.entities.get(1)!,
      hp = p.health.current;
    const e = b.entities.get(b.systems.infected!.spawn(role, { x: p.transform.x + 3, z: p.transform.z }, { state: 'chase' }))!;
    for (let tick = 0; tick < 240; tick++) {
      b.update();
      expect(Math.hypot(e.transform.x - p.transform.x, e.transform.z - p.transform.z), role).toBeGreaterThanOrEqual(
        infectedContactDistance(e.combat!.radius) - 0.002,
      );
    }
    expect(p.health.current, role).toBeLessThan(hp);
  }

  const c = await arena(),
    ids: number[] = [];
  for (let i = 0; i < 101; i++) {
    const corpse = spawn(c, 'runner', (i % 20) - 10, 10 + Math.floor(i / 20), 'idle');
    ids.push(corpse.id);
    corpse.health.current = 0;
  }
  step(c, 121);
  expect(c.systems.infected!.active).toHaveLength(0);
  for (const id of ids) expect(c.entities.get(id)?.corpse).toBe(true);
});

test('recovered infected forget the chase: re-acquisition needs sight, not memory', async () => {
  const w = await arena(4);
  w.systems.infected!.configureHumanBrain();
  const player = w.entities.get(1)!;
  const e = w.entities.get(
    w.systems.infected!.spawn(
      'infected.runner',
      { x: player.transform.x + 6, z: player.transform.z },
      { yaw: Math.PI, variant: 'inf.cashier' },
    ),
  )!;
  const alerts: GameEvent[] = [];
  w.events.on('ai.alerted', ev => {
    if (ev.type === 'ai.alerted' && ev.targetId === e.id) alerts.push(ev);
  });
  for (let i = 0; i < 120 && e.infected!.human!.mode !== 'chase'; i++) step(w, 1);
  expect(e.infected!.human!.mode).toBe('chase');
  hit(w, e);
  step(w, e.infected!.recoverAt - w.tick + 2);
  expect(e.health.current).toBe(e.health.max);
  expect(e.infected!.human!.mode).not.toBe('chase');
});

async function checkPipeBombMega(): Promise<void> {
  const w = await arena();
  bindL10LabFixture(w);
  const pursuit = installMegaPursuit(w, { introduceTick: null, resident: () => true });
  const id = pursuit.introduce({ x: 12, z: 0 });
  const mega = w.entities.get(id)!;
  mega.health.current = mega.health.max = 5000;
  const blast = () => {
    const tick = w.tick,
      def = action('weapon.pipe-bomb');
    combatInternals(w.systems.combat!).splash(
      {
        id: tick + 1,
        sourceId: 1,
        side: 'RIGHT',
        def,
        combo: 0,
        inPlace: false,
        aim: { x: 1, z: 0 },
        aimPoint: null,
        started: tick,
        activeAt: tick,
        recoveryAt: tick,
        endsAt: tick,
        resolved: true,
        hit: new Set(),
      },
      { x: mega.transform.x, z: mega.transform.z },
    );
  };
  blast();
  expect(mega.combat!.reaction?.heavy).toBe(true);
  expect(mega.combat!.reaction!.until - w.tick).toBe(150);
  expect(mega.combat!.staggerUntil - w.tick).toBe(150);
  const ready = mega.infected!.pipeBombReady!;
  expect(ready - w.tick).toBe(750);
  // Continuous explosion knockback completes in its short window; the rest of the heavy reaction holds in place.
  step(w, 12);
  const before = { ...mega.transform };
  step(w, 132);
  expect(Math.hypot(mega.transform.x - before.x, mega.transform.z - before.z)).toBeLessThan(0.01);
  expect(mega.combat!.reaction!.until).toBeGreaterThan(w.tick);
  step(w, 7);
  blast();
  expect(mega.combat!.reaction?.heavy).toBe(false);
  expect(mega.infected!.pipeBombReady).toBe(ready);
  step(w, ready - w.tick);
  blast();
  expect(mega.combat!.reaction?.heavy).toBe(true);
  const boss = spawn(w, 'alpha', 5, 5);
  setArenaBoss(boss, { arena: 'elephant', slot: 0, engaged: true, exposedUntil: 0, readyAt: 0 });
  w.level = { ...w.level!, hooks: level8Hooks };
  boss.health.current = boss.health.max = 5000;
  const tick = w.tick,
    def = action('weapon.pipe-bomb');
  combatInternals(w.systems.combat!).splash(
    {
      id: tick + 2,
      sourceId: 1,
      side: 'RIGHT',
      def,
      combo: 0,
      inPlace: false,
      aim: { x: 1, z: 0 },
      aimPoint: null,
      started: tick,
      activeAt: tick,
      recoveryAt: tick,
      endsAt: tick,
      resolved: true,
      hit: new Set(),
    },
    boss.transform,
  );
  expect(boss.combat!.reaction?.heavy).toBe(true);
  expect(boss.combat!.reaction!.until - tick).toBe(150);
  const ordinary = spawn(w, 'runner', -5, 5);
  ordinary.health.current = ordinary.health.max = 1000;
  const molotov = action('weapon.molotov');
  combatInternals(w.systems.combat!).splash(
    {
      id: tick + 3,
      sourceId: 1,
      side: 'RIGHT',
      def: molotov,
      combo: 0,
      inPlace: false,
      aim: { x: 1, z: 0 },
      aimPoint: null,
      started: tick,
      activeAt: tick,
      recoveryAt: tick,
      endsAt: tick,
      resolved: true,
      hit: new Set(),
    },
    ordinary.transform,
  );
  expect(ordinary.health.current).toBeLessThan(1000);
  expect(ordinary.combat!.reaction?.heavy).toBe(false);
}
