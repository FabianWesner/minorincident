import { afterEach, beforeEach, expect, test } from 'vitest';
import { emptyInput, type InputFrame } from '../../../src/core/InputFrame';
import { concealedAt } from '../../../src/sim/targeting/concealment';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { loadLevel } from '../../../tools/sim-runner/load';

// PO 2026-12-17 (L10 screenshot: the courier deep in the sunlit corn, a red attack arc next to her): "When I'm in the corn,
// this should make me almost invisible, so zombies lose track of me when I'm in the corn. ... They can still hear me when I
// shoot, but they cannot see me anymore. So they only follow me when they are very, very close."
// The farm field at x 770-800, z 86-118 (decor-cure-corn-*): she starts on open ground south of it and runs in.

const outside = { x: 785, z: 62 },
  inside = { x: 785, z: 102 };

let w: SimWorld;
let observed = new Set<number>();
beforeEach(async () => {
  w = await loadLevel('L10', 1);
  observed = new Set<number>();
  // The farmstead retires hunters that fall 18 m behind her out of the camera frame (a headless run has no camera); keep the
  // test's own chaser so its search can be observed.
  const ai = w.systems.infected!,
    release = ai.release.bind(ai);
  ai.release = e => {
    if (!observed.has(e.id)) release(e);
  };
}, 120_000);
afterEach(() => w?.dispose());

function teleport(x: number, z: number): void {
  const p = w.entities.get(1)!;
  Object.assign(p.transform, { x, y: (w.systems.districts?.groundHeight(x, z) ?? 0) + 0.7, z });
  w.physics.playerBody!.setTranslation(p.transform, true);
}
function step(frame: InputFrame = emptyInput()): void {
  const p = w.entities.get(1)!;
  p.health.current = p.health.max;
  w.applyInput(frame, 'keyboard');
  w.update();
}
function toward(to: { x: number; z: number }, walk = false): InputFrame {
  const f = emptyInput(),
    p = w.entities.get(1)!.transform,
    dx = to.x - p.x,
    dz = to.z - p.z,
    d = Math.hypot(dx, dz);
  if (d > 0.4) f.move = { x: dx / d, z: dz / d };
  if (walk) f.walk = true;
  return f;
}
const distance = (id: number) => {
  const e = w.entities.get(id)!.transform,
    p = w.entities.get(1)!.transform;
  return Math.hypot(e.x - p.x, e.z - p.z);
};
/** On her: an archetype chase/attack or a human-brain chase/bite. */
const onHer = (id: number) => {
  const b = w.entities.get(id)!.infected!;
  return b.human
    ? b.human.mode === 'chase' || b.human.mode === 'bite'
    : b.state === 'chase' || b.state === 'attack' || b.state === 'alerted';
};

/** A fresh chaser 9 m behind her on open ground; she runs into the corn and stops. Returns the infected id. */
function chaseIntoCorn(archetype: string, region: string | undefined, holdS: number): { id: number; lostAfterTicks: number } {
  for (const e of [...w.entities.iterate()])
    if (e.infected && e.health.current > 0 && Math.hypot(e.transform.x - 785, e.transform.z - 85) < 80) {
      observed.delete(e.id);
      w.systems.infected!.release(e);
    }
  teleport(outside.x, outside.z);
  const id = w.systems.infected!.spawn(
    archetype,
    { x: outside.x, z: outside.z - 9 },
    { state: 'chase', yaw: -Math.PI / 2, ...(region ? { encounterRegion: region } : {}) },
  );
  observed.add(id);
  for (let i = 0; i < 30; i++) step();
  expect(onHer(id), `${archetype} starts on her`).toBe(true);
  let hiddenAt = -1,
    lostAt = -1;
  for (let i = 0; i < 60 * 25 && lostAt < 0; i++) {
    step(toward(inside));
    const p = w.entities.get(1)!.transform;
    if (hiddenAt < 0 && concealedAt(w, p.x, p.z) && distance(id) >= 3) hiddenAt = w.tick;
    if (hiddenAt >= 0 && !onHer(id)) lostAt = w.tick;
  }
  expect(hiddenAt, `${archetype}: she reached the corn 3+ m ahead`).toBeGreaterThan(0);
  expect(lostAt, `${archetype} lost her`).toBeGreaterThan(0);
  // She settles at the stop point; the chaser searches and never closes in on her.
  for (let i = 0; i < 60 * holdS; i++) {
    step(toward(inside));
    if (distance(id) > 3.2)
      expect(onHer(id), `${archetype} stays off her while she hides (tick ${w.tick}, ${distance(id).toFixed(1)} m)`).toBe(false);
  }
  return { id, lostAfterTicks: lostAt - hiddenAt };
}

for (const [archetype, region] of [
  ['infected.runner', undefined],
  ['infected.brute', undefined],
  ['infected.alpha', 'industrial-area'],
] as const)
  test(`L10 corn: a chasing ${archetype} loses her within 2 s, and finds her again only when she shoots or comes within 3 m`, () => {
    w.systems.combat!.setLoadout(['weapon.pistol'], ['weapon.fists']);
    // Control: on open ground the same face-to-face watcher at 7 m notices her (evening light: about 8.4-9.6 m sight).
    teleport(outside.x, outside.z);
    const control = w.systems.infected!.spawn(
      archetype,
      { x: outside.x, z: outside.z + 7 },
      { state: 'idle', yaw: Math.PI / 2, ...(region ? { encounterRegion: region } : {}) },
    );
    let seen = false;
    for (let i = 0; i < 120 && !seen; i++) {
      step();
      seen = onHer(control);
    }
    expect(seen, `${archetype} sees her at 7 m outside the corn`).toBe(true);
    w.systems.infected!.release(w.entities.get(control)!);
    const { id, lostAfterTicks } = chaseIntoCorn(archetype, region, 0);
    expect(lostAfterTicks, 'lost within ~2 s of her hiding 3+ m away').toBeLessThanOrEqual(120);
    expect(distance(id)).toBeGreaterThan(3);
    // A shot gives her away to bodies in hearing range (aimed away from it: heard, not hit).
    expect(distance(id), "within the pistol's 25 m hearing range").toBeLessThan(25);
    const p = w.entities.get(1)!.transform,
      e = w.entities.get(id)!.transform;
    const away = { x: p.x - e.x, z: p.z - e.z },
      length = Math.hypot(away.x, away.z);
    let shots = 0,
      reacquired = false;
    const off = w.events.on('combat.attack', ev => {
      if (ev.type === 'combat.attack' && ev.sourceId === 1 && ev.actionId === 'weapon.pistol') shots++;
    });
    for (let i = 0; i < 90 && !reacquired; i++) {
      step({
        ...emptyInput(),
        mouseAttack: i < 6,
        aimSource: 'pointer',
        aim: { x: away.x / length, z: away.z / length },
        aimPoint: { x: p.x + (away.x / length) * 10, z: p.z + (away.z / length) * 10 },
        left: { down: i === 0, held: i > 0 && i < 6, up: i === 6 },
      });
      // A human brain runs to the heard shot (search origin = her spot); an archetype goes straight back to the chase.
      const brain = w.entities.get(id)!.infected!.human;
      reacquired = onHer(id) || (brain?.mode === 'attracted' && Math.hypot(brain.search.originX - p.x, brain.search.originZ - p.z) < 1.5);
    }
    off();
    expect(shots, 'she fired').toBeGreaterThan(0);
    expect(reacquired, `${archetype} answers her shot`).toBe(true);

    // Lose it again and stay hidden for six seconds.
    const again = chaseIntoCorn(archetype, region, 6);
    expect(again.lostAfterTicks).toBeLessThanOrEqual(120);
    // Face to face inside the field: a watcher standing 7 m ahead of her and looking straight at her does not see her;
    // walking up to it quietly, she is noticed only within 3 m. (The harness holds the watcher in place, facing her.)
    observed.delete(again.id);
    w.systems.infected!.release(w.entities.get(again.id)!);
    const me = w.entities.get(1)!.transform,
      post = { x: me.x, z: me.z + 7 },
      watcher = w.systems.infected!.spawn(archetype, post, {
        state: 'idle',
        yaw: Math.PI / 2,
        ...(region ? { encounterRegion: region } : {}),
      });
    observed.add(watcher);
    expect(concealedAt(w, post.x, post.z), 'the watcher stands in the corn too').toBe(true);
    const hold = () => {
      const x = w.entities.get(watcher)!,
        her = w.entities.get(1)!.transform;
      if (onHer(watcher)) return;
      Object.assign(x.transform, { x: post.x, z: post.z, yaw: -Math.atan2(her.z - post.z, her.x - post.x) });
      if (x.locomotion) x.locomotion.vx = x.locomotion.vz = 0;
      if (x.infected!.human) x.infected!.human.pauseUntil = w.tick + 2;
      else if (x.infected!.state === 'wander') x.infected!.state = 'idle';
    };
    for (let i = 0; i < 120; i++) {
      hold();
      step();
      expect(onHer(watcher), `${archetype} 7 m away in the corn does not see her`).toBe(false);
    }
    let foundAt = -1;
    for (let i = 0; i < 60 * 10 && foundAt < 0; i++) {
      const before = distance(watcher);
      hold();
      step(toward(post, true));
      if (onHer(watcher)) foundAt = before;
    }
    expect(foundAt, `${archetype} notices her when she walks up to it`).toBeGreaterThan(0);
    expect(foundAt, `${archetype} notices her only very close`).toBeLessThanOrEqual(3.2);
    if (process.env.CORN_REPORT)
      console.log(`${archetype}: lost after ${lostAfterTicks} / ${again.lostAfterTicks} ticks, noticed at ${foundAt.toFixed(2)} m`);
  }, 120_000);
