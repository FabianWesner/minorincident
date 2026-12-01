import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { loadLevel, runLevel } from '../sim-runner/levels';
import { followTenFrustum } from '../sim-runner/l10';
import { provenance } from './accept/probe';
import { cureCorgiToy, cureEscapeGaps, cureHangar, cureHangarConversation } from '../../src/levels/L10/data/story';
import { cureHangarWeapons } from '../../src/levels/L10/mission';
import { cureWeaponPickups } from '../../src/levels/L10/encounters';
import { cure } from '../../src/levels/L10/district';
import { emptyInput } from '../../src/input/InputFrame';
import { cureRadius } from '../../src/data/cureDust';
import { catalog } from '../../src/data/actions/catalog';
import { megaAlpha } from '../../src/data/megaAlpha';
import { encodeSave, decodeSave, validateSave } from '../../src/sim/progression/Save';
import type { SimWorld } from '../../src/sim/world/SimWorld';
import { l10EncountersOf } from '../../src/levels/L10/services';
import { l10Of } from '../../src/levels/L10/access';

const outputIndex = process.argv.indexOf('--out');
const out = outputIndex >= 0 ? process.argv[outputIndex + 1] : 'docs/reports/eg-l10-story/evidence/story-probe.json';
const finaleOnly = process.env.L10_STORY_FINAL_ONLY === '1';
const tiers = (process.env.L10_STORY_TIERS ?? 'low,high').split(',') as ('low' | 'high')[];
const seed = Number(process.env.L10_STORY_SEED ?? 0);
const rows: unknown[] = [],
  checks: { tier: string; name: string; pass: boolean; observed?: unknown }[] = [];
const check = (tier: string, name: string, pass: boolean, observed?: unknown) => {
  checks.push({ tier, name, pass, observed: observed === undefined ? undefined : structuredClone(observed) });
};
function isHangarIssue(ids: string[]): boolean {
  const weapons = [...new Set(ids.filter(id => id.startsWith('weapon.') && id !== 'weapon.kick' && id !== 'weapon.fists'))];
  return weapons.length === cureHangarWeapons.length && cureHangarWeapons.every(id => weapons.includes(id));
}
function place(w: SimWorld, x: number, z: number): void {
  const at = { x, y: 0.705 + (w.districts?.groundHeight(x, z) ?? 0), z };
  Object.assign(w.entities.get(1)!.transform, at);
  w.physics.playerBody!.setTranslation(at, true);
  w.player!.locomotion.reset();
  Object.assign(w.previousPlayer!, w.entities.get(1)!.transform);
  w.spatial.set(1, x, z);
  w.chunks!.update();
}
function advance(w: SimWorld, ticks: number): void {
  for (let n = 0; n < ticks; n++) {
    followTenFrustum(w);
    w.update();
  }
}
for (const tier of tiers) {
  const fixture: Record<string, unknown> = {
    tier,
    method:
      'Controlled production-world fixtures; placements/objective advances are explicitly injected. Native route below uses inputs only.',
  };
  let w: SimWorld | undefined;
  try {
    w = await loadLevel('L10', seed, undefined, 0, { quality: tier });
    w.combat!.damage.god = true;
    place(w, cureCorgiToy.x - 4, cureCorgiToy.z);
    advance(w, 10);
    const toy = w.entities.get(l10EncountersOf(w)!.state.toy ?? 0);
    if (toy) {
      place(w, toy.transform.x, toy.transform.z);
      advance(w, 1);
    }
    check(
      tier,
      'optional house toy is collected once without a weapon slot',
      !!toy?.pickup && 'collected' in toy.pickup && toy.pickup.collected && w.missions!.state.items.includes('corgi-toy'),
    );
    const found = [];
    for (const pickup of cureWeaponPickups) {
      const [x, z] = cure.anchors[pickup.anchor];
      // Stay outside the visible route-find ring until its retained entity is inspected.
      place(w, x - 8, z);
      advance(w, 10);
      const entity = w.entities.get(l10EncountersOf(w)!.state.weapons![pickup.id]);
      if (!entity) {
        check(tier, `placed ${pickup.id} exists`, false);
        continue;
      }
      const at = { ...entity.transform },
        nav = w.infected!.nav.forPlayer(0.35),
        path: number[] = [];
      const reachable = nav.path(nav.cell(x - 8, z), nav.cell(at.x, at.z), path, Infinity);
      place(w, at.x, at.z);
      advance(w, 1);
      const retained = w.entities.get(1)!.weapons!.RIGHT.rack.some(slot => slot.id === pickup.action);
      advance(w, 20);
      const gone = !w.entities.get(entity.id);
      check(tier, `${pickup.id} is reachable and collected on approach once`, reachable && retained && gone, {
        at,
        reachable,
        retained,
        gone,
      });
      found.push({ id: pickup.id, action: pickup.action, at });
    }
    fixture.pickups = found;
    const gaps = [];
    for (const gap of cureEscapeGaps) {
      place(w, gap.x - 3, gap.z);
      advance(w, 1);
      const grid = w.infected!.nav,
        centre = { x: gap.x, z: gap.z };
      const route = (nav: typeof grid) => {
        const cells: number[] = [],
          connected = nav.path(nav.cell(gap.x - 3, gap.z), nav.cell(gap.x + 3, gap.z), cells, Infinity);
        let metres = 0;
        for (let i = 1; i < cells.length; i++)
          metres += Math.hypot(nav.x(cells[i]) - nav.x(cells[i - 1]), nav.z(cells[i]) - nav.z(cells[i - 1]));
        return { connected, metres };
      };
      const result = {
        at: centre,
        courierClear: grid.clear(centre.x, centre.z, 0.35),
        megaClear: w.megaPursuit!.grid.clear(centre.x, centre.z, megaAlpha.radius),
        courierRoute: route(grid.forPlayer(0.35)),
        megaRoute: route(w.megaPursuit!.grid),
      };
      gaps.push(result);
      check(
        tier,
        `gap ${gap.x} fits courier and excludes Mega`,
        result.courierClear &&
          !result.megaClear &&
          result.courierRoute.connected &&
          result.megaRoute.connected &&
          result.courierRoute.metres < 16 &&
          result.megaRoute.metres > result.courierRoute.metres + 50,
        result,
      );
    }
    place(w, cureHangar.centre.x, 59);
    advance(w, 1);
    const m = w.missions!;
    while (m.state.steps.research.status !== 'active') m.completeObjective();
    place(w, cureHangar.terminal.x + 2, cureHangar.terminal.z);
    const lines: string[] = [];
    // The Mega reveal (L10.mega-*) is keyed to its first sighting and checked on the route; this fixture teleports into the hangar.
    const stop = w.events.on('dialogue.line', e => {
      if (e.type === 'dialogue.line' && !e.id.startsWith('L10.mega-')) lines.push(e.id);
    });
    advance(w, cureHangarConversation.reduce((n, line) => n + line[1], 0) + 5);
    stop();
    check(
      tier,
      'hangar conversation completes in order with Reyes fallback',
      cureHangarConversation.every(([id], i) => lines[i] === (id.startsWith('L10.sam-') ? `${id}.reyes` : id)),
      lines,
    );
    const cast = Object.entries(m.state.actors)
      .filter(([key]) => key.startsWith('hangar-'))
      .map(([key, id]) => ({ key, id, model: w!.entities.get(id)?.civilian?.model, hp: w!.entities.get(id)?.health.current }));
    check(
      tier,
      'six living researchers, guards and continuity speaker are present',
      cast.length === 6 && cast.every(e => (e.hp ?? 0) > 0),
      cast,
    );
    const path: number[] = [],
      nav = w.infected!.nav;
    check(
      tier,
      'hangar entrance connects to indoor handoff',
      nav.path(
        nav.cell(cureHangar.outside.x, cureHangar.outside.z),
        nav.cell(cureHangar.canister.x, cureHangar.canister.z),
        path,
        Infinity,
      ),
      { cells: path.length },
    );
    place(w, cureHangar.canister.x + 1, cureHangar.canister.z);
    advance(w, 5);
    const player = w.entities.get(1)!,
      racks = () => [...player.weapons!.LEFT.rack, ...player.weapons!.RIGHT.rack].map(slot => slot.id);
    check(tier, 'cure handoff issues exactly ten selectable weapons', m.state.states['cure-carried'] && isHangarIssue(racks()), racks());
    const resume = m.saveResume(),
      save = structuredClone(w.progression!.campaign!);
    save.cureResume = resume;
    const decoded = decodeSave(encodeSave(save));
    check(
      tier,
      'full hangar inventory and conversation survive save validation and codec',
      validateSave(save) &&
        decoded.status === 'ok' &&
        JSON.stringify(decoded.save.racks) === JSON.stringify(save.racks) &&
        decoded.save.ownedActions.includes('weapon.hunting-rifle'),
    );
    const bossId = w.megaPursuit!.introduce(cureHangar.outside),
      boss = w.entities.get(bossId)!;
    let hitSequence = 0;
    const hit = (id: string, base: number, type: 'bullet' | 'explosive' | 'status' = 'bullet') =>
      w!.combat!.damage.apply({
        attackId: ++hitSequence,
        actionId: id,
        sourceId: 1,
        targetId: bossId,
        origin: player.transform,
        direction: { x: 1, z: 0 },
        base,
        multiplier: 1,
        type,
        direct: true,
        knockback: 0,
        stagger: 0.5,
      });
    const initialHp = boss.health.current;
    for (let n = 0; n < 12; n++) hit('weapon.rocket-launcher', 180, 'explosive');
    const conventionalFloor = boss.health.max * megaAlpha.conventionalFloor;
    check(
      tier,
      'walk Mega cannot be killed even by repeated direct rockets',
      boss.health.current >= conventionalFloor && boss.health.current > 0,
      { initialHp, hp: boss.health.current, conventionalFloor },
    );
    const safeHp = player.health.current;
    w.combat!.damage.god = false;
    w.combat!.damage.apply({
      attackId: 0,
      actionId: 'infected.claw',
      sourceId: bossId,
      targetId: 1,
      origin: boss.transform,
      direction: { x: 1, z: 0 },
      base: 35,
      multiplier: 1,
      type: 'melee',
      direct: true,
      knockback: 0,
      stagger: 0,
    });
    check(tier, 'hangar boundary protects courier from outside attacks', player.health.current === safeHp);
    w.combat!.damage.god = true;
    m.state.states['cure-installed'] = true;
    const damage: Record<string, number> = {};
    for (const id of cureHangarWeapons.filter(id => catalog[id].damage > 0)) {
      boss.health.current = boss.health.max;
      damage[id] = hit(id, catalog[id].damage, id === 'weapon.rocket-launcher' ? 'explosive' : 'bullet');
    }
    check(
      tier,
      'every damaging carried weapon can hurt the finale Mega',
      Object.values(damage).every(n => n > 0),
      damage,
    );
    place(w, 4002, -27);
    advance(w, 1);
    const device = w.entities.get(m.state.actors['arena-gate-switch']);
    check(
      tier,
      'arena has both fuel hazards and an accessible gate switch',
      !!device?.interactable &&
        [0, 1].every(i => !!w!.entities.get(m.state.actors[`arena-fuel-${i}`])) &&
        w.infected!.nav.clear(device!.transform.x, device!.transform.z, 0.35),
    );
    if (device?.interactable) {
      device.interactable.completed = true;
      Object.assign(boss.transform, { x: 4002, z: 1 });
      w.spatial.set(boss.id, 4002, 1);
      const beforeGate = boss.health.current;
      l10Of(m)!.update();
      check(
        tier,
        'powered gate damages and interrupts the finale Mega once',
        m.state.states['gate-spent'] && boss.health.current === beforeGate - 900 && boss.combat!.staggerUntil >= w.tick + 180,
        { beforeGate, after: boss.health.current, staggerUntil: boss.combat!.staggerUntil },
      );
    }
    m.state.states['charge-active'] = true;
    m.state.states['charge-ready'] = true;
    m.state.counters['charge-ticks'] = 3600;
    const before = Object.keys(l10EncountersOf(w)!.state.spawned).length;
    advance(w, 1200);
    const after = Object.keys(l10EncountersOf(w)!.state.spawned).length;
    check(tier, 'reinforcements continue after charge-ready', after > before, {
      before,
      after,
      assaultTicks: l10EncountersOf(w)!.state.assaultTicks,
    });
    const gun = w.mountedGun!;
    const bossPose = { ...boss.transform };
    place(w, gun.placement.x, gun.placement.z);
    player.transform.y = gun.placement.y + 0.78;
    gun.mounted = true;
    gun.aim.x = 1;
    gun.aim.z = 0;
    w.combat!.damage.god = false;
    Object.assign(boss.transform, { x: player.transform.x + 2, y: 0.7, z: player.transform.z });
    const shieldHit = () =>
      w!.combat!.damage.apply({
        attackId: ++hitSequence,
        actionId: 'infected.claw',
        sourceId: bossId,
        targetId: 1,
        origin: boss.transform,
        direction: { x: -1, z: 0 },
        base: 35,
        multiplier: 1,
        type: 'melee',
        knockback: 2,
        stagger: 1,
      });
    const shieldHp = player.health.current;
    shieldHit();
    check(
      tier,
      'mounted platform rejects ground melee without stunlock',
      player.health.current === shieldHp && player.combat!.staggerUntil <= w.tick,
    );
    Object.assign(boss.transform, { x: player.transform.x - 2, y: player.transform.y });
    const rear = shieldHit();
    check(
      tier,
      'stair climber can contest the gun from behind with reduced damage',
      rear > 0 && rear <= 35 * 0.25 && player.combat!.staggerUntil <= w.tick,
      rear,
    );
    gun.mounted = false;
    Object.assign(boss.transform, bossPose);
    w.combat!.damage.god = true;
    // A labelled stationary capability fixture: production AI must climb the real stair, never acquire deck support below it.
    const foot = { x: 4002.2, z: -33 },
      climber = w.infected!.spawn('infected.runner', foot, { state: 'chase' });
    for (const other of [...w.infected!.active])
      if (other.id !== climber) {
        other.health.current = 0;
        w.infected!.down(other, true);
      }
    const mountedAt = { x: gun.placement.x - 0.78, y: gun.placement.y + 0.78, z: gun.placement.z };
    Object.assign(player.transform, mountedAt);
    w.physics.playerBody!.setTranslation(mountedAt, true);
    w.spatial.set(1, mountedAt.x, mountedAt.z);
    gun.mounted = true;
    w.infected!.pursueTarget(climber, 1);
    const climb: { x: number; y: number; z: number }[] = [];
    for (let tick = 0; tick < 600; tick++) {
      advance(w, 1);
      if (tick % 10 === 0) climb.push({ ...w.entities.get(climber)!.transform });
    }
    const entered = climb.find(at => at.y > 1.5),
      reachedDeck = climb.some(at => at.y >= 3.6);
    check(
      tier,
      'infected reaches the manned raised platform by its stair',
      reachedDeck && !!entered && Math.abs(entered.z + 33) < 2.5 && entered.x >= 3995 && entered.x <= 4004,
      { entered, reachedDeck, climb },
    );
    gun.mounted = false;

    m.loadResume(resume);
    const restored = w.entities.get(1)!;
    check(
      tier,
      'production resume restores indoor cast, completed dialogue, cure and every selectable weapon',
      m.state.states['cure-carried'] &&
        m.state.states['hangar-dialogue-done'] &&
        isHangarIssue([...restored.weapons!.LEFT.rack, ...restored.weapons!.RIGHT.rack].map(slot => slot.id)) &&
        Object.entries(m.state.actors).filter(([key, id]) => key.startsWith('hangar-') && w!.entities.get(id)?.health.current).length === 6,
    );
    const sam = structuredClone(w.entities.get(m.state.actors['hangar-sam'])!);
    sam.civilian!.model = 'npc.civilian-man-a';
    sam.civilian!.survivor = { key: 'sam', mode: 'hidden', slot: 0, leader: 0, cover: false, waitAt: 0, foundAt: 0 };
    w.progression!.campaign!.crossingHandover!.shelteredPassengers = [sam];
    w.entities.remove(m.state.actors['hangar-sam']);
    delete m.state.actors['hangar-sam'];
    m.state.states['story-initialized'] = false;
    m.state.states['hangar-cast'] = false;
    const continuity: string[] = [],
      stopContinuity = w.events.on('dialogue.line', e => {
        if (e.type === 'dialogue.line') continuity.push(e.id);
      });
    l10Of(m)!.story.update();
    stopContinuity();
    check(
      tier,
      'living post-crash Sam keeps his radio lines and identity model',
      m.state.states['sam-alive'] &&
        continuity.includes('L10.farmstead') &&
        w.entities.get(m.state.actors['hangar-sam'])?.civilian?.model === sam.civilian!.model,
      continuity,
    );
    // Explicit release fixture; only the setup injects a position/state. Movement uses ordinary inputs.
    place(w, 4006, -24);
    for (const step of Object.values(m.state.steps)) step.status = 'completed';
    m.state.steps.epilogue.status = 'active';
    m.state.steps.credits.status = 'pending';
    const cell = w.infected!.nav.nearestCell(4008, -22, 0.4);
    const humanId = w.infected!.spawn('infected.runner', { x: w.infected!.nav.x(cell), z: w.infected!.nav.z(cell) });
    m.state.states['cure-released'] = true;
    l10Of(m)!.cure.release();
    const start = { ...w.entities.get(1)!.transform };
    w.setInput({ ...emptyInput(), move: { x: 1, z: 0 } });
    advance(w, 180);
    w.setInput(emptyInput());
    const recovered = w.entities.get(humanId);
    check(
      tier,
      'green tide restores living infected as healthy same-ID people',
      !!recovered?.civilian && !recovered.infected && recovered.health.current > 0,
      { humanId, archetype: recovered?.archetype, hp: recovered?.health.current },
    );
    check(
      tier,
      'courier can walk among recovering people during release',
      Math.hypot(w.entities.get(1)!.transform.x - start.x, w.entities.get(1)!.transform.z - start.z) > 1 && !w.storyLock,
    );
    advance(w, 65 * 60 - 180);
    check(
      tier,
      'title starts within 65 seconds after delivery and compressed panorama',
      m.state.epilogue?.phase === 'title' &&
        m.state.states['delivery-notified'] &&
        m.state.cureFront!.radius === cureRadius(m.state.cureFront!.elapsed),
      { phase: m.state.epilogue?.phase, elapsed: m.state.cureFront!.elapsed },
    );
    advance(w, 5 * 60 + 89 * 60);
    check(tier, 'readable credits remain for at least 89 seconds', m.state.epilogue?.phase === 'credits', m.state.epilogue);
    advance(w, 8 * 60);
    check(
      tier,
      'credits finish through thanks and record a skippable repeat view',
      m.state.states['credits-finished'] && l10Of(m)!.epilogue.canSkip,
    );
    fixture.gaps = gaps;
    fixture.lines = lines;
    fixture.cast = cast;
    fixture.damage = damage;
  } catch (error) {
    fixture.error = String(error);
    check(tier, 'controlled fixtures execute', false, String(error));
  } finally {
    w?.dispose();
  }
  rows.push(fixture);
  if (process.env.L10_STORY_SKIP_ROUTE === '1') continue;
  try {
    const sightings: { tick: number; region: string; distance: number }[] = [],
      moved = new Set<number>(),
      firstSeen = new Set<number>(),
      idleEntries: number[] = [],
      idleDetail: Record<string, unknown>[] = [],
      bornAt = new Map<number, { tick: number; d: number; inFrame: boolean }>();
    const finaleMoments: { tick: number; kind: 'story' | 'fight'; id: string }[] = [];
    const bikeTransitions: { tick: number; riding: boolean; x: number; z: number; nearby: number; recentHits: unknown[] }[] = [];
    const roadblockRide = [3010, 3260, 3390, 3502].map(x => ({
      x,
      arrived: 0,
      dismounted: 0,
      fight: 0,
      opened: 0,
      remounted: 0,
      crossed: 0,
      passedOpen: 0,
    }));
    const underpassRecovery: unknown[] = [],
      clearanceTiming: unknown[] = [];
    const cohortByActor = new Map<number, string>(),
      lastCohortKill = new Map<string, number>();
    const previousGateOpen = new Map<number, boolean>();
    const roadblockEvents: unknown[] = [],
      lastRoadblockState = new Map<number, string>();
    const overpassThrows: { tick: number; move: string; stage: string; sourceId: number; playerX: number; propId?: number }[] = [];
    const authoredThrowCrateIds = new Set<number>();
    const overpassState: unknown[] = [];
    const bikeRecovery: unknown[] = [];
    const hospitalFigures = new Map<number, { held: boolean; visibleAtBeat: boolean; released: boolean }>();
    let billboardFallTick: number | undefined, hospitalOpenTick: number | undefined;
    let finaleStartTick: number | null = null,
      finaleGateTick: number | null = null;
    let mounts = 0,
      bikeTicks = 0,
      minigunKills = 0,
      shortestRocket = Infinity,
      closeRocketBlasts = 0,
      mannedDamage = 0;
    const gateCrossings: unknown[] = [],
      gateMembers = new Map<string, { id: number; x: number; z: number }>();
    const trace: unknown[] = [],
      deaths: unknown[] = [],
      recentHits: unknown[] = [],
      overpassProbeState: unknown[] = [];
    const safeCheckpointSnapshots: Record<string, { livingOrdinaryWithin30m: number; savedAt: number }> = {};
    let finalState: unknown;
    let lastRegion = '',
      firstMegaSeen: number | null = null,
      fullArsenal = false;
    const routeBudget = Number(process.env.L10_STORY_TICKS ?? 2400);
    const run = await runLevel('L10', 'complete', seed, finaleOnly ? 360 : routeBudget, 'auto', undefined, undefined, 0, {
      quality: tier,
      beforeBegin: world => {
        const inFinale = () => world.entities.get(1)!.transform.x >= 2750 && world.entities.get(1)!.transform.x <= 4005;
        world.events.on('dialogue.line', e => {
          if (e.type === 'dialogue.line' && (/^L10\.finale-\d$/.test(e.id) || e.id === 'L10.sinkhole-warning') && inFinale())
            finaleMoments.push({ tick: e.tick, kind: 'story', id: e.id });
        });
        world.events.on('combat.attack', e => {
          if (e.type === 'combat.attack' && e.sourceId === 1 && inFinale())
            finaleMoments.push({ tick: e.tick, kind: 'fight', id: e.actionId });
        });
        world.events.on('combat.hit', e => {
          if (e.type !== 'combat.hit' || e.sourceId !== 1 || !world.entities.get(e.targetId)?.infected || world.vehicles?.bicycle.riding)
            return;
          const p = world.entities.get(1)!.transform;
          for (const b of roadblockRide)
            if (b.dismounted && !b.fight && Math.abs(p.x - b.x) <= 25 && Math.abs(p.z - 95) <= 45) b.fight = e.tick;
        });
        world.events.on('infected.attack', e => {
          if (e.type === 'infected.attack' && e.targetId === 1 && inFinale())
            finaleMoments.push({ tick: e.tick, kind: 'fight', id: e.special || 'infected.attack' });
        });
        world.events.on('infected.special', e => {
          if (
            e.type === 'infected.special' &&
            world.entities.get(e.sourceId)?.infected?.pursuit &&
            ['alpha.grab-throw', 'alpha.living-missile'].includes(e.move)
          )
            overpassThrows.push({
              tick: e.tick,
              move: e.move,
              stage: e.stage,
              sourceId: e.sourceId,
              playerX: world.entities.get(1)!.transform.x,
            });
        });
        world.events.on('infected.prop-thrown', e => {
          if (e.type !== 'infected.prop-thrown' || !world.entities.get(e.sourceId)?.infected?.pursuit) return;
          const alpha = world.entities.get(e.sourceId);
          overpassThrows.push({
            tick: e.tick,
            move: alpha?.infected?.specialAttack?.move ?? 'none',
            stage: 'prop-thrown',
            sourceId: e.sourceId,
            playerX: world.entities.get(1)!.transform.x,
            propId: e.propId,
          });
        });
        world.events.on('mounted-gun.mounted', () => mounts++);
        world.events.on('combat.kill', e => {
          if (e.type !== 'combat.kill') return;
          if (e.actionId === 'weapon.rotary-minigun') minigunKills++;
          const group = cohortByActor.get(e.targetId);
          if (group && !e.downed) lastCohortKill.set(group, e.tick);
        });
        world.events.on('combat.attack', e => {
          if (e.type !== 'combat.attack' || e.actionId !== 'weapon.rocket-launcher') return;
          const boss = world.megaPursuit?.entity();
          if (boss) shortestRocket = Math.min(shortestRocket, Math.hypot(boss.transform.x - e.position.x, boss.transform.z - e.position.z));
        });
        world.events.on('explosion', e => {
          if (
            e.type === 'explosion' &&
            e.sourceId === 1 &&
            /rocket/.test(e.defId) &&
            Math.hypot(e.position.x - world.entities.get(1)!.transform.x, e.position.z - world.entities.get(1)!.transform.z) < 6
          )
            closeRocketBlasts++;
        });
        world.events.on('combat.hit', e => {
          if (e.type !== 'combat.hit' || e.targetId !== 1) return;
          if (world.mountedGun?.mounted) mannedDamage += e.amount;
          const source = world.entities.get(e.sourceId);
          recentHits.push({
            tick: e.tick,
            action: e.actionId,
            amount: e.amount,
            sourceId: e.sourceId,
            sourceArchetype: source?.archetype,
            sourceAt: source && { x: source.transform.x, z: source.transform.z },
          });
          if (recentHits.length > 8) recentHits.shift();
        });
        world.events.on('player.died', () => {
          deaths.push({
            tick: world.tick,
            checkpoint: world.missions!.state.checkpoint,
            hits: [...recentHits],
            slots: Object.entries(l10EncountersOf(world)?.state.spawned ?? {})
              .filter(([key]) => key.startsWith('setpiece-quarantine-gate:'))
              .map(([key, id]) => ({
                key,
                id,
                hp: world.entities.get(id)?.health.current,
                corpse: world.entities.get(id)?.corpse,
                recoverAt: world.entities.get(id)?.infected?.recoverAt,
              })),
          });
          // Gate state persists after a retry, but a failed attempt must not be
          // joined to a later crossing to manufacture a continuous ride loop.
          for (const b of roadblockRide)
            if (!b.crossed) {
              roadblockEvents.push({ tick: world.tick, event: 'death-reset', ...b });
              Object.assign(b, { arrived: 0, dismounted: 0, fight: 0, opened: 0, remounted: 0 });
            }
        });
        world.events.on('checkpoint.set', e => {
          if (e.type !== 'checkpoint.set' || !['cure-complex', 'cure-disperse-ready'].includes(e.id)) return;
          const checkpoint = world.missions!.saveResume().checkpoint,
            player = checkpoint.entities.find(entity => entity.id === 1)!;
          safeCheckpointSnapshots[e.id] = {
            savedAt: world.tick,
            livingOrdinaryWithin30m: checkpoint.entities.filter(
              entity =>
                entity.infected &&
                !entity.infected.pursuit &&
                entity.health.current > 0 &&
                Math.hypot(entity.transform.x - player.transform.x, entity.transform.z - player.transform.z) <= 30,
            ).length,
          };
        });
        const update = world.update.bind(world);
        let finalePrepared = false,
          lastBike = false;
        world.update = () => {
          if (finaleOnly && !finalePrepared && world.missions!.state.phase === 'playing') {
            finalePrepared = true;
            place(world, 4002, -20);
            while (world.missions!.state.steps.install.status !== 'active') world.missions!.completeObjective();
            world.player!.restoreVitals(world.tick);
            world.megaPursuit!.introduce({ x: 3945, z: -25 });
          }
          cohortByActor.clear();
          for (const [group] of Object.entries(l10EncountersOf(world)?.state.roadblockGates ?? {})) {
            for (const [key, id] of Object.entries(l10EncountersOf(world)?.state.spawned ?? {}))
              if (key.startsWith(`${group}:`) && !key.includes(':stage:') && id > 0) cohortByActor.set(id, group);
          }
          update();
          const p = world.entities.get(1)!;
          for (const [group, gateId] of Object.entries(l10EncountersOf(world)?.state.roadblockGates ?? {})) {
            const gate = world.entities.get(gateId);
            if (!gate?.interactable || gate.interactable.open) continue;
            for (const [key, id] of Object.entries(l10EncountersOf(world)?.state.spawned ?? {})) {
              if (!key.startsWith(`${group}:`) || id < 0) continue;
              const actor = world.entities.get(id);
              if (!actor?.infected || actor.health.current <= 0) continue;
              const previous = gateMembers.get(key);
              if (
                (!previous || previous.id !== id || previous.x < gate.transform.x) &&
                actor.transform.x >= gate.transform.x &&
                gateCrossings.length < 40
              )
                gateCrossings.push({
                  tick: world.tick,
                  key,
                  id,
                  previous,
                  current: { x: actor.transform.x, z: actor.transform.z },
                  gate: { x: gate.transform.x, z: gate.transform.z },
                  player: { x: p.transform.x, z: p.transform.z },
                  gateCenterResident: world.chunks!.resident(gate.transform.x, gate.transform.z),
                  wallPresent: world.infected!.nav.clear(gate.transform.x, actor.transform.z, 0.35) === false,
                });
              gateMembers.set(key, { id, x: actor.transform.x, z: actor.transform.z });
            }
          }
          billboardFallTick ??= l10EncountersOf(world)?.state.billboardFallAt;
          hospitalOpenTick ??= l10EncountersOf(world)?.state.hospitalOpenAt;
          for (const [key, id] of Object.entries(l10EncountersOf(world)?.state.spawned ?? {}))
            if (key.startsWith('setpiece-field-hospital:stage:') && id > 0) {
              const actor = world.entities.get(id),
                observed = hospitalFigures.get(id) ?? { held: false, visibleAtBeat: false, released: false };
              if (actor?.emerging && actor.health.current > 0) observed.held = true;
              if (
                actor?.emerging &&
                actor.health.current > 0 &&
                world.missions!.state.states['l10-finale-beat-8'] &&
                world.infected!.director.inFrame(actor.transform, 1, true)
              )
                observed.visibleAtBeat = true;
              if (observed.held && actor?.infected && !actor.emerging && actor.health.current > 0) observed.released = true;
              hospitalFigures.set(id, observed);
            }
          const riding = !!world.vehicles?.bicycle.riding;
          if (p.transform.x >= 2970 && p.transform.x <= 3070 && world.tick % 60 === 0 && bikeRecovery.length < 240) {
            const bike = world.vehicles?.bicycle,
              frame = bike?.entity;
            const threats = world.infected!.active.filter(
              e =>
                e.health.current > 0 &&
                !e.infected?.pursuit &&
                Math.hypot(e.transform.x - p.transform.x, e.transform.z - p.transform.z) < 15 &&
                world.infected!.director.inPlayerView(e.transform, 30, 1, 5),
            );
            bikeRecovery.push({
              tick: world.tick,
              x: p.transform.x,
              z: p.transform.z,
              bikeX: frame?.transform.x,
              bikeZ: frame?.transform.z,
              riding,
              canInteract: bike?.canInteract(),
              armed: frame?.bicycle?.armed,
              lockUntil: frame?.bicycle?.lockUntil,
              threats: threats.length,
              input: world.inputFrame.move,
              interact: world.inputFrame.interact,
            });
          }
          const underpassGate = world.entities.get(l10EncountersOf(world)?.state.roadblockGates?.['setpiece-dark-underpass'] ?? -1);
          const underpassBike = world.vehicles?.bicycle;
          const underpassFrame = underpassBike?.entity;
          if (
            underpassGate?.interactable?.open &&
            !underpassBike?.riding &&
            underpassFrame &&
            p.transform.x > 3350 &&
            p.transform.x < 3400 &&
            world.tick % 15 === 0 &&
            underpassRecovery.length < 160
          ) {
            underpassRecovery.push({
              tick: world.tick,
              player: { ...p.transform, hp: p.health.current },
              bike: { ...underpassFrame.transform },
              bicycle: { ...underpassFrame.bicycle },
              canInteract: underpassBike?.canInteract(),
              missionInteraction: world.missions?.interactionAvailable(),
              input: { move: world.inputFrame.move, interact: world.inputFrame.interact },
            });
          }
          for (const b of roadblockRide) {
            // The gate detects a mounted approach at 36 m so the rider has room
            // to brake/turn before its wall; record that same approach radius.
            const near = Math.abs(p.transform.x - b.x) <= 36 && Math.abs(p.transform.z - 95) <= 45;
            if (near && riding && !b.arrived) b.arrived = world.tick;
            if (near && !riding && lastBike && b.arrived && !b.dismounted) b.dismounted = world.tick;
            const gateId = Object.values(l10EncountersOf(world)?.state.roadblockGates ?? {}).find(
              id => Math.abs((world.entities.get(id)?.transform.x ?? -10000) - b.x) < 1,
            );
            const gateOpen = gateId === undefined ? undefined : world.entities.get(gateId)?.interactable?.open;
            if (gateOpen && previousGateOpen.get(b.x) === false) {
              const group = Object.entries(l10EncountersOf(world)?.state.roadblockGates ?? {}).find(([, id]) => id === gateId)?.[0];
              const lastKill = group === undefined ? undefined : lastCohortKill.get(group);
              clearanceTiming.push({
                group,
                opened: world.tick,
                lastKill,
                delayTicks: lastKill === undefined ? null : world.tick - lastKill,
              });
            }
            // The gate opens when its cohort is cleared, whoever lands the last hit (fire, a prop, the Mega): count it once she has dismounted.
            if (b.dismounted && gateOpen && previousGateOpen.get(b.x) === false && !b.opened) b.opened = world.tick;
            // A retry can restore her behind a gate the respawn clearance already opened: riding through it open is a valid crossing.
            if (
              riding &&
              gateOpen &&
              !b.dismounted &&
              !b.crossed &&
              !b.passedOpen &&
              p.transform.x > b.x + 3 &&
              Math.abs(p.transform.z - 95) <= 45
            )
              b.passedOpen = world.tick;
            if (gateOpen !== undefined) previousGateOpen.set(b.x, gateOpen);
            else previousGateOpen.delete(b.x);
            // A checkpoint can restore the mounted bike beyond this gate. That
            // is not a remount-and-ride-across event: require E to mount near the
            // barrier on its approach side, then observe an eastbound crossing.
            if (near && p.transform.x <= b.x + 3 && riding && !lastBike && b.opened && !b.remounted) b.remounted = world.tick;
            if (riding && b.remounted && p.transform.x > b.x + 3 && !b.crossed) b.crossed = world.tick;
            const state = JSON.stringify({ ...b, gateOpen });
            if (lastRoadblockState.get(b.x) !== state) {
              lastRoadblockState.set(b.x, state);
              roadblockEvents.push({
                tick: world.tick,
                event: 'state',
                ...b,
                gateOpen,
                player: { x: p.transform.x, z: p.transform.z, hp: p.health.current },
                riding,
              });
            }
          }
          if (riding !== lastBike) {
            bikeTransitions.push({
              tick: world.tick,
              riding,
              x: p.transform.x,
              z: p.transform.z,
              nearby: world.infected!.active.filter(
                e =>
                  e.health.current > 0 &&
                  !e.infected?.pursuit &&
                  Math.hypot(e.transform.x - p.transform.x, e.transform.z - p.transform.z) < 15,
              ).length,
              recentHits: recentHits.slice(-4),
            });
            lastBike = riding;
          }
          if (world.vehicles?.bicycle.riding && world.vehicles.bicycle.entity?.bicycle?.motorbike) bikeTicks++;
          if (p.transform.x >= 3320 && p.transform.x < 3380 && world.tick % 60 === 0 && overpassProbeState.length < 24) {
            const alpha = world.megaPursuit!.entity();
            overpassProbeState.push({
              tick: world.tick,
              player: { x: p.transform.x, z: p.transform.z },
              alpha: alpha && {
                x: alpha.transform.x,
                z: alpha.transform.z,
                y: alpha.transform.y,
                state: alpha.infected?.state,
                hidden: alpha.infected?.hidden,
                special: alpha.infected?.specialAttack?.move,
                cooldown: alpha.infected?.cooldown,
                throwCooldown: alpha.infected?.specialCooldowns?.['alpha.grab-throw'],
                alphaSpecialStarted: alpha.infected?.alphaSpecialStarted,
                recovery: alpha.infected?.specialRecoveryUntil,
                stunnedUntil: alpha.combat?.staggerUntil,
              },
              visible: alpha && world.infected!.director.inPlayerView(alpha.transform, 32),
              navClear: alpha && world.infected!.nav.clear(alpha.transform.x, alpha.transform.z, alpha.combat!.radius),
              los: alpha && world.infected!.hearing.lineOfSight(alpha.transform, p.transform),
              flagged: !!world.missions!.state.states['l10-overpass-mega'],
            });
          }
          if (world.missions!.state.states['l10-overpass-mega'] && !overpassState.length) {
            const alpha = world.megaPursuit!.entity();
            const object = alpha && world.infected!.props.nearestObject(alpha, 6);
            const crate = world.props?.items.find(item => item.id.includes('overpass-throwable'));
            for (const item of world.props?.items ?? [])
              if (item.id.startsWith('D-CURE/l10-setpiece-overpass-throwable')) authoredThrowCrateIds.add(item.entityId);
            const nearbyProps =
              alpha &&
              world.props?.items
                .filter(
                  item => Math.hypot(item.body.translation().x - alpha.transform.x, item.body.translation().z - alpha.transform.z) <= 8,
                )
                .map(item => ({
                  id: item.id,
                  entityId: item.entityId,
                  mass: item.mass,
                  fixed: item.fixed,
                  position: item.body.translation(),
                  los: world.infected!.hearing.lineOfSight(alpha.transform, item.body.translation()),
                }));
            overpassState.push({
              tick: world.tick,
              player: { x: p.transform.x, z: p.transform.z },
              playerLos: alpha && world.infected!.hearing.lineOfSight(alpha.transform, p.transform),
              alpha: alpha && {
                x: alpha.transform.x,
                z: alpha.transform.z,
                state: alpha.infected?.state,
                cooldown: alpha.infected?.cooldown,
                specialCooldowns: alpha.infected?.specialCooldowns,
                recovery: alpha.infected?.specialRecoveryUntil,
                move: alpha.infected?.specialAttack?.move,
                attacking: alpha.combat?.attacking,
              },
              object: object && { ...object },
              objectAt: object && world.entities.get(object.id)?.transform,
              crate: crate && {
                entityId: crate.entityId,
                mass: crate.mass,
                fixed: crate.fixed,
                braced: crate.braced,
                enabled: crate.body.isEnabled(),
                position: crate.body.translation(),
              },
              nearbyProps,
            });
          }
          if (finaleStartTick === null && p.transform.x >= 2750) finaleStartTick = world.tick;
          if (finaleGateTick === null && p.transform.x >= 3755) finaleGateTick = world.tick;
          for (const e of world.infected!.active) {
            if (!bornAt.has(e.id)) {
              const pl = world.entities.get(1)!.transform;
              bornAt.set(e.id, {
                tick: world.tick,
                d: Math.round(Math.hypot(e.transform.x - pl.x, e.transform.z - pl.z)),
                inFrame: world.infected!.director.inFrame(e.transform, 1, true) && !world.infected!.director.occluded(e.transform),
              });
            }
            if ((e.motion?.speed ?? 0) > 0.1) moved.add(e.id);
            if (
              e.health.current <= 0 ||
              e.hidden ||
              e.infected?.hidden ||
              !world.infected!.director.inFrame(e.transform, 1, true) ||
              world.infected!.director.occluded(e.transform)
            )
              continue;
            if (e.infected?.pursuit) {
              firstMegaSeen ??= world.tick / 60;
              const d = Math.hypot(e.transform.x - p.transform.x, e.transform.z - p.transform.z),
                region = String(Math.floor(p.transform.x / 500));
              if (d < 30 && region !== lastRegion) {
                sightings.push({ tick: world.tick, region, distance: d });
                lastRegion = region;
              }
            } else if (!firstSeen.has(e.id)) {
              firstSeen.add(e.id);
              if (!moved.has(e.id)) {
                idleEntries.push(e.id);
                const pl = world.entities.get(1)!.transform;
                idleDetail.push({
                  id: e.id,
                  tick: world.tick,
                  archetype: e.archetype,
                  state: e.infected?.state,
                  at: { x: Math.round(e.transform.x), z: Math.round(e.transform.z) },
                  d: Math.round(Math.hypot(e.transform.x - pl.x, e.transform.z - pl.z)),
                  checkpoint: world.missions?.state.checkpoint,
                  born: bornAt.get(e.id),
                  path: (() => {
                    const nav = world.infected!.infectedNav,
                      cells: number[] = [];
                    return nav.path(nav.cell(e.transform.x, e.transform.z), nav.cell(pl.x, pl.z), cells, Infinity);
                  })(),
                  until: (e.infected?.until ?? 0) - world.tick,
                  heard: e.infected?.heardTargetId,
                  offNav: world.infected!.infectedNav.cell(e.transform.x, e.transform.z) < 0,
                  motion: e.motion?.speed,
                  stagger: e.combat?.staggerUntil,
                  l1: e.infected?.human?.mode,
                });
              }
            }
          }
          if (world.missions!.state.states['cure-carried']) {
            const ids = [...p.weapons!.LEFT.rack, ...p.weapons!.RIGHT.rack].map(s => s.id);
            fullArsenal ||= isHangarIssue(ids);
          }
          if (world.tick % 1800 === 0)
            trace.push({
              director: {
                downedExcluded: world.infected!.population.downedExcluded,
                count: world.infected!.population.living,
                cap: world.infected!.population.cap,
                pending: world.infected!.population.pendingTurns,
              },
              seconds: world.tick / 60,
              step: world.missions!.def.steps.find(step => world.missions!.state.steps[step.id].status === 'active')?.id,
              checkpoint: world.missions!.state.checkpoint,
              roadblocks: Object.entries(l10EncountersOf(world)?.state.roadblockGates ?? {}).map(([group, id]) => ({
                group,
                id,
                open: world.entities.get(id)?.interactable?.open,
                position: world.entities.get(id)?.transform && { ...world.entities.get(id)!.transform },
                dismounted: l10EncountersOf(world)?.state.roadblockDismounted?.[group],
                footFight: l10EncountersOf(world)?.state.roadblockFootFight?.[group],
                slots: Object.entries(l10EncountersOf(world)?.state.spawned ?? {})
                  .filter(([key]) => key.startsWith(`${group}:`))
                  .map(([key, id]) => ({
                    key,
                    id,
                    hp: world.entities.get(id)?.health.current,
                    position: world.entities.get(id)?.transform && { ...world.entities.get(id)!.transform },
                    state: world.entities.get(id)?.infected?.state,
                    recoverAt: world.entities.get(id)?.infected?.recoverAt,
                    active: world.infected?.active.some(actor => actor.id === id),
                    held: world.npcs?.civilians.holds(id),
                  })),
              })),
              hospital: Object.entries(l10EncountersOf(world)?.state.spawned ?? {})
                .filter(([key]) => key.startsWith('setpiece-field-hospital:'))
                .map(([key, id]) => {
                  const e = world.entities.get(id);
                  return { key, id, hp: e?.health.current, recoverAt: e?.infected?.recoverAt };
                }),
              player: { ...p.transform, hp: p.health.current },
              bike: world.vehicles?.bicycle.entity && {
                ...world.vehicles.bicycle.entity.transform,
                mounted: world.vehicles.bicycle.riding,
              },
              charge: world.missions!.state.counters['charge-ticks'],
              gun: world.mountedGun?.snapshot(),
              mega: world.megaPursuit?.snapshot(),
            });
        };
      },
      beforeDispose: world => {
        finalState = {
          mission: world.missions!.state,
          gun: world.mountedGun?.snapshot(),
          mega: world.megaPursuit?.snapshot(),
          player: world.entities.get(1)!.transform,
        };
      },
    });
    check(tier, 'native ordinary-input route reaches credits', run.completed, {
      outcome: run.outcome,
      blocker: run.blocker,
      time: run.time,
      deaths: run.deaths,
    });
    check(
      tier,
      'cure-complex retry snapshot excludes living ordinary infected within 30 m',
      safeCheckpointSnapshots['cure-complex']?.livingOrdinaryWithin30m === 0,
      safeCheckpointSnapshots['cure-complex'] ?? null,
    );
    check(
      tier,
      'dispersal-ready retry snapshot excludes living ordinary infected within 30 m',
      safeCheckpointSnapshots['cure-disperse-ready']?.livingOrdinaryWithin30m === 0,
      safeCheckpointSnapshots['cure-disperse-ready'] ?? null,
    );
    const deathTriples = deaths.slice(2).filter((death, index) => {
      const a = deaths[index] as { tick: number; checkpoint?: string },
        b = deaths[index + 1] as { tick: number; checkpoint?: string },
        c = death as { tick: number; checkpoint?: string };
      return (
        !!a.checkpoint &&
        a.checkpoint === b.checkpoint &&
        b.checkpoint === c.checkpoint &&
        b.tick - a.tick <= 3600 &&
        c.tick - b.tick <= 3600
      );
    });
    check(tier, 'no three consecutive deaths repeat at one checkpoint within 60 seconds', deathTriples.length === 0, deathTriples);
    const beat6 = finaleMoments.find(e => e.kind === 'story' && e.id === 'L10.finale-6')?.tick;
    const beat7 = finaleMoments.find(e => e.kind === 'story' && e.id === 'L10.finale-7')?.tick;
    if (!finaleOnly) {
      check(tier, 'billboard collapse triggers on the route', billboardFallTick !== undefined, billboardFallTick ?? null);
      check(tier, 'hospital tents open on the route', hospitalOpenTick !== undefined, hospitalOpenTick ?? null);
      check(
        tier,
        'hospital figures stage in frame and return to infected AI',
        [...hospitalFigures.values()].some(v => v.held && v.visibleAtBeat && v.released),
        [...hospitalFigures],
      );
      for (const b of roadblockRide) check(tier, `ride, fight, remount and cross roadblock ${b.x}`, !!b.crossed || !!b.passedOpen, b);
    }
    if (!finaleOnly)
      check(
        tier,
        'overpass Mega throws the authored crate during beat 6',
        overpassThrows.some(
          e =>
            e.move === 'alpha.grab-throw' &&
            e.stage === 'prop-thrown' &&
            e.propId !== undefined &&
            authoredThrowCrateIds.has(e.propId) &&
            e.playerX >= 3320 &&
            e.playerX <= 3390 &&
            beat6 !== undefined &&
            beat7 !== undefined &&
            e.tick >= beat6 &&
            e.tick < beat7,
        ),
        { beat6, beat7, crates: [...authoredThrowCrateIds], throws: overpassThrows },
      );
    if (!finaleOnly)
      check(tier, 'Mega visibly enters widest frame within three minutes', firstMegaSeen !== null && firstMegaSeen <= 180, firstMegaSeen);
    if (!finaleOnly)
      check(tier, 'persistent Mega produces recurring close encounters in distinct route sections', sightings.length >= 3, sightings);
    if (!finaleOnly)
      check(tier, 'no ordinary infected first enters the widest frame standing idle', idleEntries.length === 0 && firstSeen.size > 0, {
        idleEntries,
        seen: firstSeen.size,
      });
    if (!finaleOnly) check(tier, 'natural handoff gives the whole selectable arsenal', fullArsenal);
    check(tier, 'competent finale uses mounted gun to shred crowds', mounts > 0 && minigunKills > 0, { mounts, minigunKills });
    check(tier, 'no close-range ground rocket exploit', shortestRocket >= 10 && closeRocketBlasts === 0, {
      shortestTarget: Number.isFinite(shortestRocket) ? shortestRocket : 'no rockets',
      closeRocketBlasts,
    });
    if (finaleOnly)
      check(tier, 'competent final fight wins without deaths', run.completed && run.deaths === 0, {
        deaths: run.deaths,
        outcome: run.outcome,
      });
    const finaleStartS = finaleStartTick === null ? null : finaleStartTick / 60,
      finaleGateS = finaleGateTick === null ? null : finaleGateTick / 60;
    const routeMoments = finaleMoments
      .filter(e => finaleStartTick !== null && e.tick >= finaleStartTick && (finaleGateTick === null || e.tick <= finaleGateTick))
      .sort((a, b) => a.tick - b.tick);
    const finaleLines = Array.from(
      { length: 10 },
      (_, i) => routeMoments.find(e => e.kind === 'story' && e.id === `L10.finale-${i}`)?.tick ?? null,
    );
    const gaps = [finaleStartTick, ...routeMoments.map(e => e.tick), ...(finaleGateTick === null ? [] : [finaleGateTick])]
      .filter((tick): tick is number => tick !== null)
      .sort((a, b) => a - b);
    const longestGapS = gaps.length < 2 ? null : Math.max(...gaps.slice(1).map((tick, i) => (tick - gaps[i]) / 60));
    const finalePacing = {
      hangarToGateSeconds: finaleStartS === null || finaleGateS === null ? null : finaleGateS - finaleStartS,
      beatSeconds: finaleLines.map(tick => (tick === null || finaleStartTick === null ? null : (tick - finaleStartTick) / 60)),
      longestGapSeconds: longestGapS,
      storyMoments: routeMoments.filter(e => e.kind === 'story').length,
      fightMoments: routeMoments.filter(e => e.kind === 'fight').length,
    };
    const beatIntervals = finalePacing.beatSeconds
      .slice(1)
      .map((seconds, i) => (seconds === null || finalePacing.beatSeconds[i] === null ? null : seconds - finalePacing.beatSeconds[i]));
    check(
      tier,
      'finale story beats arrive in authored order',
      finaleLines.every((tick, i) => tick !== null && (i === 0 || (finaleLines[i - 1] !== null && tick > finaleLines[i - 1]!))),
      beatIntervals,
    );
    rows.push({
      tier,
      method: finaleOnly
        ? 'Explicit healthy full-arsenal arena setup; all subsequent fighting/movement/interaction uses ordinary inputs, no god mode or teleport.'
        : 'Unprotected production LevelTenBot; ordinary keyboard movement, aim, selection and interaction only.',
      run,
      mounts,
      bikeTicks,
      bikeTransitions,
      bikeRecovery,
      minigunKills,
      shortestRocket,
      closeRocketBlasts,
      mannedDamage,
      sightings,
      firstMegaSeen,
      idleEntries,
      idleDetail,
      finalePacing,
      finaleMoments: routeMoments,
      overpassState,
      overpassProbeState,
      overpassThrows,
      gateCrossings,
      roadblockEvents,
      underpassRecovery,
      clearanceTiming,
      trace,
      deaths,
      finalState,
    });
    console.log(`[l10-story] ${tier}: ${run.outcome}, ${Math.round(run.time)}s, ${run.deaths} deaths; close sightings=${sightings.length}`);
  } catch (error) {
    const detail = error instanceof Error ? (error.stack ?? String(error)) : String(error);
    check(tier, 'native route executes', false, detail);
    rows.push({ tier, routeError: detail });
  }
}
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ ...provenance(), checks, rows }, null, 2) + '\n');
console.log(`[l10-story] ${checks.filter(c => c.pass).length}/${checks.length} checks pass; ${out}`);
if (checks.some(c => !c.pass)) process.exitCode = 1;
