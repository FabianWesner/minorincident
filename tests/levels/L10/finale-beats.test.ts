import { expect, test } from 'vitest';
import { emptyInput } from '../../../src/core/InputFrame';
import { l10PursuitOf } from '../../../src/levels/L10/services';
import { cureFinaleText } from '../../../src/levels/L10/LevelTenFinale';
import { finale, tripBreaker } from '../../../src/levels/L10/data/finale';
import { markerAnchor } from '../../../src/presentation/markerAnchor';
import { bodyOf } from '../../../src/sim/body/bodyState';
import { decodeSave } from '../../../src/sim/progression/Save';
import { respawnHold } from '../../../src/sim/missions/Respawn';
import { followFrustum } from '../../../tools/qa/acceptance/frustum';
import { readFixture } from '../../../tools/qa/fixture-io';
import { loadLevel } from '../../../tools/sim-runner/load';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../src/sim/world/types';

type Tick = (n: number, interact?: boolean) => void;

interface Fresh {
  world: SimWorld;
  consoleAt: { x: number; z: number };
  player: EntitySnapshot;
  tick: Tick;
  place: (x: number, z: number) => void;
}

async function freshFinale(): Promise<Fresh> {
  const fixture = readFixture('tests/fixtures/saves/qa/l10-dispersal-console.json.gz');
  const decoded = decodeSave(JSON.stringify(fixture.campaign));
  if (decoded.status !== 'ok') throw new Error('fixture decode');
  const world = await loadLevel('L10', 1, decoded.save);
  const mission = world.systems.missions!;
  mission.loadResume(decoded.save.levelResume!);
  const state = mission.state;
  for (const key of [
    'legacy-finale',
    'finale-beats-ready',
    'mega-arrived',
    'cure-cable-cut',
    'power-lost',
    'breaker-1-tripped',
    'breaker-2-tripped',
    'breaker-1-reset',
    'breaker-2-reset',
    'charge-active',
    'charge-ready',
    'twist-bravo',
    'twist-reaction',
  ])
    state.states[key] = false;
  for (const key of ['active-breaker', 'finale-beat-checkpoint', 'twist-stage']) state.counters[key] = 0;
  state.counters['charge-ticks'] = 0;
  const mega = l10PursuitOf(world)!.entity()!;
  mega.health.max = mega.health.current = 3900;
  const consoleAt = mission.def.anchors['cure-console'];
  const player = world.entities.get(1)!;
  const place = (x: number, z: number) => {
    Object.assign(player.transform, { x, z });
    world.physics.playerBody!.setTranslation({ x, y: player.transform.y, z }, true);
    world.spatial.set(1, x, z);
  };
  const tick: Tick = (n, interact = false) => {
    for (let i = 0; i < n; i++) {
      const frame = emptyInput();
      frame.interact = interact;
      followFrustum(world, 1);
      world.applyInput(frame, 'keyboard');
      world.update();
    }
  };
  place(consoleAt.x + 1.2, consoleAt.z);
  tick(2);
  return { world, consoleAt, player, tick, place };
}

function activate(f: Fresh): void {
  f.tick(4, true);
  expect(f.world.systems.missions!.state.states['charge-active']).toBe(true);
}

function dieAndWait(world: SimWorld, tick: Tick): void {
  world.debug.god = false;
  world.systems.player!.damage(1e6, world.tick, true);
  for (let i = 0; i < 1500 && world.entities.get(1)!.survivor!.diedAt !== null; i++) tick(1);
  expect(world.entities.get(1)!.survivor!.diedAt).toBeNull();
}

function livingSquad(world: SimWorld, trip: number): EntitySnapshot[] {
  const state = world.systems.missions!.state;
  return Array.from({ length: finale.powerTrips[trip].roles.length }, (_, i) => world.entities.get(state.actors[`breaker-squad-${trip}-${i}`]))
    .filter((e): e is EntitySnapshot => !!e && e.health.current > 0 && !e.corpse && !e.infected?.pursuit);
}

function deadBreaker(world: SimWorld): EntitySnapshot {
  const dead = [...world.entities.iterate()].find(e => e.interactable?.kind === 'breaker' && !e.interactable.completed);
  if (!dead) throw new Error('no dead breaker');
  return dead;
}

function skipBreakers(world: SimWorld): void {
  const states = world.systems.missions!.state.states;
  states['breaker-1-tripped'] = states['breaker-2-tripped'] = true;
  states['breaker-1-reset'] = states['breaker-2-reset'] = true;
}

function walk(world: SimWorld, n = 40): number {
  const { transform } = world.entities.get(1)!,
    from = { ...transform };
  for (let i = 0; i < n; i++) {
    followFrustum(world, 1);
    world.applyInput({ ...emptyInput(), move: { x: 0, z: 1 } }, 'keyboard');
    world.update();
  }
  return Math.hypot(transform.x - from.x, transform.z - from.z);
}

// Review 2027-01-01: the checkpoint of the break-in holds the clock of its picture; the retry locked her input for good.
test('the break-in holds her input only for its picture: a retry and Continue give it back, a press ends it', async () => {
  const f = await freshFinale(),
    mission = f.world.systems.missions!,
    { state } = mission;
  try {
    activate(f);
    skipBreakers(f.world);
    f.world.debug.god = true;
    state.counters['charge-ticks'] = Math.round(3600 * finale.entrance.atFraction) - 1;
    f.tick(3);
    expect(state.states['mega-arrived']).toBe(true);
    expect.soft(f.world.storyLock).not.toBeNull();
    const resume = mission.saveResume();
    expect(resume.checkpoint.state.counters['mega-showing-left']).toBeGreaterThan(0);
    f.tick(30);
    expect.soft(f.world.storyLock).not.toBeNull();
    dieAndWait(f.world, f.tick);
    f.world.debug.god = true;
    f.tick(2);
    expect(f.world.storyLock).toBeNull();
    expect(walk(f.world)).toBeGreaterThan(0.5);

    const fixture = decodeSave(JSON.stringify(readFixture('tests/fixtures/saves/qa/l10-dispersal-console.json.gz').campaign));
    if (fixture.status !== 'ok') throw new Error('fixture decode');
    const cold = await loadLevel('L10', 1, fixture.save);
    try {
      cold.systems.missions!.loadResume(resume);
      cold.debug.god = true;
      expect(cold.storyLock).toBeNull();
      expect(walk(cold)).toBeGreaterThan(0.5);
    } finally {
      cold.dispose();
    }

    // A retry pauses the finale for a moment; then the next picture, which a key ends.
    while (respawnHold(f.world)) f.tick(1);
    f.tick(1);
    state.counters['mega-showing-left'] = 200;
    f.tick(5);
    expect(f.world.storyLock).not.toBeNull();
    f.tick(2, true);
    expect(state.counters['mega-showing-left'], 'a shot in the fight does not turn it into a flash').toBeGreaterThan(0);
    f.tick(60);
    expect(state.counters['mega-showing-left']).toBe(0);
    expect(f.world.storyLock).toBeNull();
  } finally {
    f.world.dispose();
  }
}, 60_000);

test('fresh finale: three authored breaker boxes go dark in turn, pause the charge, call the corgi and reset with E', async () => {
  const f = await freshFinale();
  const mission = f.world.systems.missions!;
  const state = mission.state;
  try {
    expect(state.states['finale-beats-ready']).toBe(true);
    const nav = f.world.systems.infected!.nav;
    for (let i = 0; i < finale.breakers.length; i++) {
      const b = finale.breakers[i],
        x = f.consoleAt.x + b.at[0],
        z = f.consoleAt.z + b.at[1],
        entity = f.world.entities.get(state.actors[`arena-breaker-${i}`])!;
      expect(entity.interactable).toMatchObject({ kind: 'breaker', completed: true, powered: true });
      expect(entity.transform.x).toBeCloseTo(x, 5);
      expect(entity.transform.z).toBeCloseTo(z, 5);
      const d = Math.hypot(b.at[0], b.at[1]);
      expect(d).toBeGreaterThan(finale.holdRadius);
      expect(d).toBeLessThan(finale.perimeterHalf);
      expect(nav.clear(x, z, 0.5), `breaker ${i} walkable`).toBe(true);
    }
    const mega = l10PursuitOf(f.world)!.entity()!;
    expect(mega.hidden).toBe(true);
    expect(Math.hypot(mega.transform.x - f.consoleAt.x, mega.transform.z - f.consoleAt.z)).toBeGreaterThan(finale.entrance.wall[0]);
    activate(f);

    const barks: { id: number; threatId: number }[] = [];
    f.world.events.on('corgi.bark', e => {
      if (e.type === 'corgi.bark') barks.push({ id: e.id, threatId: e.threatId });
    });
    state.counters['charge-ticks'] = 1259;
    f.tick(1);
    expect(state.counters['charge-ticks']).toBe(1260);
    expect(state.states['breaker-1-tripped']).toBe(true);
    expect(state.counters['active-breaker']).toBe(1);
    expect(cureFinaleText(mission)).toMatch(/^Power lost · Reset the breaker · 21\/60 s$/);
    const box1 = tripBreaker(f.world.seed, 0);
    const breaker1 = deadBreaker(f.world);
    expect(breaker1.transform.x).toBeCloseTo(f.consoleAt.x + finale.breakers[box1].at[0], 5);
    expect(markerAnchor(mission)).toMatchObject({ x: breaker1.transform.x, z: breaker1.transform.z });
    expect(barks.some(b => b.threatId === breaker1.id)).toBe(true);
    expect(livingSquad(f.world, 0)).toHaveLength(3);
    const corgi = [...f.world.entities.iterate()].find(e => e.companion)!;
    const dist0 = Math.hypot(corgi.transform.x - breaker1.transform.x, corgi.transform.z - breaker1.transform.z);
    f.world.debug.god = true;
    f.tick(300);
    expect(state.counters['charge-ticks']).toBe(1260);
    expect(Math.hypot(corgi.transform.x - breaker1.transform.x, corgi.transform.z - breaker1.transform.z)).toBeLessThan(dist0 - 8);

    // The courier leaves the hold disc, fights the small group and resets the box.
    f.place(breaker1.transform.x + 0.5, breaker1.transform.z);
    f.tick(100, true);
    expect(state.states['breaker-1-reset']).toBe(true);
    expect(state.counters['active-breaker']).toBe(0);
    expect(state.states['power-lost']).toBe(false);
    expect(breaker1.interactable).toMatchObject({ completed: true, powered: true });
    expect(cureFinaleText(mission)).toMatch(/^Back to the dispersal console · Charge paused/);
    f.place(f.consoleAt.x + 1.2, f.consoleAt.z);
    f.tick(5);
    expect(state.counters['charge-ticks']).toBeGreaterThan(1260);

    state.counters['charge-ticks'] = 2519;
    f.tick(1);
    const box2 = tripBreaker(f.world.seed, 1);
    expect(box2).not.toBe(box1);
    expect(state.states['breaker-2-tripped']).toBe(true);
    expect(state.counters['active-breaker']).toBe(2);
    expect(state.counters['charge-ticks']).toBe(2520);
    expect(cureFinaleText(mission)).toMatch(/^Power lost · Reset the breaker · 42\/60 s$/);
    const breaker2 = deadBreaker(f.world);
    expect(breaker2.transform.x).toBeCloseTo(f.consoleAt.x + finale.breakers[box2].at[0], 5);
    expect(barks.some(b => b.threatId === breaker2.id)).toBe(true);
    f.place(breaker2.transform.x + 0.5, breaker2.transform.z);
    f.tick(100, true);
    expect(state.states['breaker-2-reset']).toBe(true);
    expect(state.counters['active-breaker']).toBe(0);
  } finally {
    f.world.dispose();
  }
}, 60_000);

test('fresh finale retry: a death during a power trip restores the dead breaker, paused charge and its authored squad', async () => {
  const f = await freshFinale();
  const mission = f.world.systems.missions!;
  const state = mission.state;
  try {
    activate(f);
    f.world.debug.god = true;
    state.counters['charge-ticks'] = 1259;
    f.tick(1);
    expect(state.counters['active-breaker']).toBe(1);
    const dead = deadBreaker(f.world);
    const squad = livingSquad(f.world, 0);
    expect(squad).toHaveLength(3);
    for (const e of squad) e.health.current = 0;
    dieAndWait(f.world, f.tick);
    expect(state.counters['charge-ticks']).toBe(1260);
    expect(state.counters['finale-beat-checkpoint']).toBe(1);
    expect(state.counters['active-breaker']).toBe(1);
    expect(state.states['breaker-1-tripped']).toBe(true);
    expect(state.states['legacy-finale']).toBe(false);
    expect(state.states['mega-arrived']).toBe(false);
    expect(deadBreaker(f.world).transform.x).toBeCloseTo(dead.transform.x, 5);
    const beforeHold = state.counters['charge-ticks'];
    f.world.debug.god = true;
    f.tick(30);
    expect(state.counters['charge-ticks']).toBe(beforeHold);
    expect(livingSquad(f.world, 0)).toHaveLength(3);
    expect(l10PursuitOf(f.world)!.entity()!.hidden).toBe(true);
    // Reset from the retried beat: the charge can resume after the regroup window.
    const retryDead = deadBreaker(f.world);
    f.place(retryDead.transform.x + 0.5, retryDead.transform.z);
    f.tick(100, true);
    expect(state.states['breaker-1-reset']).toBe(true);
    expect(state.counters['active-breaker']).toBe(0);
  } finally {
    f.world.dispose();
  }
}, 60_000);

test('fresh finale Mega bursts through the east wall at 80 %, heads for the console and rips the cable for 15 %', async () => {
  const f = await freshFinale();
  const mission = f.world.systems.missions!;
  const state = mission.state;
  try {
    skipBreakers(f.world);
    activate(f);
    const wallId = `D-CURE/${finale.entrance.wallPlacement}`;
    const wall = f.world.systems.destruction!.objects.find(o => o.id === wallId)!;
    expect(wall.protected).toBe(true);
    expect(wall.state.hp[0]).toBeGreaterThan(0);
    const wx = f.consoleAt.x + finale.entrance.wall[0],
      wz = f.consoleAt.z + finale.entrance.wall[1];
    const nav = f.world.systems.infected!.nav;
    const beforeDebris = f.world.systems.hazards!.debris.snapshot().length;
    const events: string[] = [];
    f.world.events.on('vfx.effect', e => {
      if (e.type === 'vfx.effect') events.push(`vfx:${e.kind}`);
    });
    f.world.events.on('mega.cue', e => {
      if (e.type === 'mega.cue') events.push(`cue:${e.kind}`);
    });
    f.world.events.on('mission.signal', e => {
      if (e.type === 'mission.signal') events.push(`signal:${e.name}`);
    });
    f.world.events.on('dialogue.line', e => {
      if (e.type === 'dialogue.line') events.push(`line:${e.id}`);
    });
    f.world.debug.god = true;
    state.counters['charge-ticks'] = 2879;
    f.tick(1);
    expect(state.states['mega-arrived']).toBe(true);
    expect(state.counters['charge-ticks']).toBe(2880);
    expect(events).toEqual(expect.arrayContaining(['vfx:explosion', 'cue:roar', 'signal:l10-mega-burst', 'line:L10.mega-burst']));
    expect(state.subtitle?.id).toBe('L10.mega-burst');
    expect(wall.protected).toBe(false);
    expect(wall.state.hp[0]).toBe(0);
    expect(f.world.systems.hazards!.debris.snapshot().length).toBeGreaterThan(beforeDebris);
    const mega = l10PursuitOf(f.world)!.entity()!;
    expect(mega.hidden).toBe(false);
    expect(mega.health.current).toBe(3900);
    expect(Math.hypot(mega.transform.x - (f.consoleAt.x + finale.entrance.burst[0]), mega.transform.z - (f.consoleAt.z + finale.entrance.burst[1]))).toBeLessThan(2);
    expect(nav.clear(wx, wz, 0.5)).toBe(false);
    f.tick(2);
    expect(nav.clear(wx, wz, 0.5)).toBe(true);

    let prevCharge = state.counters['charge-ticks'];
    let cutTick = -1;
    for (let i = 0; i < 1500 && !state.states['cure-cable-cut']; i++) {
      prevCharge = state.counters['charge-ticks'];
      f.tick(1);
      if (state.states['cure-cable-cut']) cutTick = f.world.tick;
    }
    expect(state.states['cure-cable-cut']).toBe(true);
    expect(state.counters['charge-ticks']).toBe(prevCharge + 1 - 540);
    expect(cutTick).toBeGreaterThan(0);
    expect(events).toEqual(expect.arrayContaining(['line:L10.cable-cut']));
    const reached = l10PursuitOf(f.world)!.entity()!;
    expect(Math.hypot(reached.transform.x - f.consoleAt.x, reached.transform.z - f.consoleAt.z)).toBeLessThanOrEqual(finale.entrance.reachRadiusM + 0.05);
    // A cable cut after the hold step completed still lets the courier recharge the console.
    state.steps.hold.status = 'completed';
    for (let i = 0; i < 700 && !state.states['charge-ready']; i++) f.tick(1);
    expect(state.counters['charge-ticks']).toBe(3600);
    expect(state.states['charge-ready']).toBe(true);
  } finally {
    f.world.dispose();
  }
}, 60_000);

test('fresh finale retry: a death during the Mega entrance restores its beat start (present Mega, 80 % charge, broken wall)', async () => {
  const f = await freshFinale();
  const mission = f.world.systems.missions!;
  const state = mission.state;
  try {
    skipBreakers(f.world);
    activate(f);
    f.world.debug.god = true;
    state.counters['charge-ticks'] = 2879;
    f.tick(1);
    expect(state.states['mega-arrived']).toBe(true);
    expect(state.counters['finale-beat-checkpoint']).toBe(3);
    for (let i = 0; i < 1500 && !state.states['cure-cable-cut']; i++) f.tick(1);
    expect(state.states['cure-cable-cut']).toBe(true);
    expect(state.counters['charge-ticks']).not.toBe(2880);
    dieAndWait(f.world, f.tick);
    expect(state.states['mega-arrived']).toBe(true);
    expect(state.states['cure-cable-cut']).toBe(false);
    expect(state.counters['charge-ticks']).toBe(2880);
    expect(state.counters['finale-beat-checkpoint']).toBe(3);
    const wall = f.world.systems.destruction!.objects.find(o => o.id === `D-CURE/${finale.entrance.wallPlacement}`)!;
    expect(wall.state.hp[0]).toBe(0);
    const mega = l10PursuitOf(f.world)!.entity()!;
    expect(mega.hidden).toBe(false);
    expect(mega.health.current).toBe(3900);
    const dist0 = Math.hypot(mega.transform.x - f.consoleAt.x, mega.transform.z - f.consoleAt.z);
    expect(dist0).toBeGreaterThan(40);
    expect(livingSquad(f.world, 0)).toHaveLength(0);
    const hold = respawnHold(f.world)!;
    expect(hold).not.toBeNull();
    f.world.debug.god = true;
    while (f.world.tick < hold.until + 1) f.tick(1);
    f.tick(240);
    const now = l10PursuitOf(f.world)!.entity()!;
    expect(Math.hypot(now.transform.x - f.consoleAt.x, now.transform.z - f.consoleAt.z)).toBeLessThan(dist0 - 5);
    expect(state.counters['charge-ticks']).toBeGreaterThan(2880);
  } finally {
    f.world.dispose();
  }
}, 60_000);

test('cure discharge pulses stagger and burn the Mega inside the 7 m apron without cutting the cable from 6 m', async () => {
  const f = await freshFinale();
  const mission = f.world.systems.missions!;
  const state = mission.state;
  try {
    activate(f);
    skipBreakers(f.world);
    f.world.debug.god = true;
    state.states['mega-arrived'] = true;
    state.states['cure-cable-cut'] = true;
    state.counters['console-shock-phase'] = 9;
    state.counters['charge-ticks'] = 2999;
    const mega = l10PursuitOf(f.world)!.entity()!;
    mega.hidden = false;
    mega.infected!.hidden = false;
    mega.infected!.state = 'chase';
    mega.infected!.megaPhase = 1;
    Object.assign(mega.transform, { x: f.consoleAt.x + 5.5, z: f.consoleAt.z });
    f.world.spatial.set(mega.id, mega.transform.x, mega.transform.z);
    const hits: { targetId: number; amount: number }[] = [];
    f.world.events.on('combat.hit', e => {
      if (e.type === 'combat.hit' && e.actionId === 'environment.console-discharge')
        hits.push({ targetId: e.targetId, amount: e.amount });
    });
    const hp0 = mega.health.current;
    f.tick(1);
    expect(state.counters['charge-ticks']).toBe(3000);
    expect(state.states['cure-cable-cut']).toBe(true);
    const pulses = () => hits.filter(h => h.amount === 150);
    expect(pulses()).toHaveLength(1);
    expect(pulses()[0].targetId).toBe(mega.id);
    expect(mega.health.current).toBeLessThan(hp0);
    expect(mega.combat!.staggerUntil - f.world.tick).toBeGreaterThan(120);
    expect(mega.combat!.statuses.some(s => s.kind === 'burning' && s.def.dps > 0 && s.expires > f.world.tick)).toBe(true);
    const afterPulse = mega.health.current;
    f.tick(60);
    expect(state.counters['charge-ticks']).toBe(3060);
    expect(pulses()).toHaveLength(1);
    expect(mega.health.current).toBeLessThan(afterPulse);
    // The console keeps pulsing while it is charged and the courier holds the 7 m apron.
    state.counters['charge-ticks'] = 3600;
    state.states['charge-ready'] = true;
    for (let i = 0; i < 300 && pulses().length === 1; i++) {
      Object.assign(mega.transform, { x: f.consoleAt.x + 5.5, z: f.consoleAt.z });
      f.world.spatial.set(mega.id, mega.transform.x, mega.transform.z);
      f.tick(1);
    }
    expect(pulses()).toHaveLength(2);
  } finally {
    f.world.dispose();
  }
}, 60_000);

test('twist ending: the cure wave turns a headed Mega death into Bravo Two with the hangar reaction; a beheaded kill leaves the ending unchanged', async () => {
  for (const beheaded of [false, true]) {
    const f = await freshFinale();
    const mission = f.world.systems.missions!;
    const state = mission.state;
    try {
      const mega = l10PursuitOf(f.world)!.entity()!;
      const megaId = mega.id;
      Object.assign(mega.transform, { x: f.consoleAt.x + 4, z: f.consoleAt.z });
      f.world.spatial.set(megaId, mega.transform.x, mega.transform.z);
      if (beheaded) bodyOf(mega).missing.push('head');
      mega.health.current = 0;
      l10PursuitOf(f.world)!.state.mode = 'dead';
      f.world.debug.god = true;
      f.tick(1);
      expect(state.states['mega-dead']).toBe(true);
      state.states['charge-active'] = true;
      state.states['charge-ready'] = true;
      state.counters['charge-ticks'] = 3600;
      state.steps.hold.status = 'completed';
      state.steps.release.status = 'active';
      const lines: string[] = [];
      const signals: string[] = [];
      f.world.events.on('dialogue.line', e => {
        if (e.type === 'dialogue.line' && e.id.startsWith('L10.twist')) lines.push(e.id);
      });
      f.world.events.on('mission.signal', e => {
        if (e.type === 'mission.signal' && e.name.startsWith('l10-twist')) signals.push(e.name);
      });
      f.place(f.consoleAt.x + 0.5, f.consoleAt.z);
      f.tick(4, true);
      expect(state.states['cure-released']).toBe(true);
      f.tick(40);
      expect(state.states['twist-bravo']).toBe(beheaded ? false : true);
      if (beheaded) {
        f.tick(500);
        expect(state.states['twist-bravo']).toBe(false);
        expect(state.states['twist-reaction']).toBe(false);
        expect(lines).toEqual([]);
        expect(state.cureFront!.affectedIds).not.toContain(megaId);
        const body = f.world.entities.get(megaId);
        expect(body?.infected).toBeDefined();
        expect(body?.health.current).toBe(0);
        expect(body?.civilian).toBeUndefined();
      } else {
        expect(lines).toEqual(['L10.twist-bravo']);
        expect(signals).toEqual(['l10-twist-bravo']);
        expect(state.cureFront!.affectedIds).toContain(megaId);
        const person = f.world.entities.get(megaId)!;
        expect(person.infected).toBeUndefined();
        expect(person.civilian).toMatchObject({ model: 'npc.national-guard', variant: 'npc.national-guard' });
        expect(person.health.current).toBe(100);
        expect(state.subtitle?.id).toBe('L10.twist-bravo');
        f.tick(360);
        expect(state.states['twist-reaction']).toBe(true);
        expect(lines).toEqual(
          expect.arrayContaining(['L10.twist-bravo', 'L10.twist-ruiz', 'L10.twist-voss']),
        );
        expect(lines.some(id => id === 'L10.twist-sam' || id === 'L10.twist-sam.reyes')).toBe(true);
        expect(signals).toContain('l10-twist-reaction');
        expect(state.subtitle?.id).toBe('L10.twist-voss');
      }
    } finally {
      f.world.dispose();
    }
  }
}, 60_000);
