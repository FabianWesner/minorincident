import { expect, test, vi } from 'vitest';
import '../../src/levels/audio';
import { readFileSync } from 'node:fs';
import { AudioGraph, type GraphVoice, type PlayOptions } from '../../src/audio/AudioGraph';
import { levelAudios } from '../../src/audio/levelAudio';
import { StreetLife } from '../../src/audio/StreetLife';
import { Surroundings } from '../../src/audio/Surroundings';
import { audioCues } from '../../src/data/audioCues';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import type { EntitySnapshot, GameEvent } from '../../src/sim/world/types';

interface Said {
  cue: string;
  at: number;
  until: number;
  id?: number;
  rate: number;
  options: PlayOptions;
  voice: GraphVoice;
}
const person = (id: number, x: number, z = 0, extra: object = {}, civilian: object = {}): EntitySnapshot =>
  ({
    id,
    archetype: 'civ.resident',
    transform: { x, y: 0, z },
    health: { current: 40, max: 40 },
    civilian: { adult: true, state: 'calm', pet: null, ...civilian },
    ...extra,
  }) as unknown as EntitySnapshot;
const infected = (id: number, x: number, state = 'idle', extra: object = {}): EntitySnapshot =>
  ({
    id,
    archetype: 'infected.walker',
    transform: { x, y: 0, z: 0 },
    health: { current: 40, max: 40 },
    infected: { state, ...extra },
  }) as unknown as EntitySnapshot;
const deepFreeze = (value: unknown): void => {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return;
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
};

/** A street with the player at the origin; every sound StreetLife plays is recorded with its real length. */
function street(
  entities: EntitySnapshot[],
  {
    level,
    silence = () => false,
    concealed = false,
    groaning = () => false,
  }: { level?: string; silence?: () => boolean; concealed?: boolean; groaning?: (id: number) => boolean } = {},
) {
  const player = person(1, 0, 0, { civilian: undefined, survivor: {} }),
    byId = new Map([player, ...entities].map(e => [e.id, e]));
  const world = {
    tick: 0,
    entities: { get: (id: number) => byId.get(id), iterate: () => byId.values() },
    systems: {} as { vehicles?: { active: number | null } },
    rules: { perception: { concealingAreas: { some: () => concealed } } },
  };
  const said: Said[] = [];
  let t = 0;
  const life = new StreetLife(
    {
      world: world as unknown as SimWorld,
      loaded: () => true,
      silence,
      groaning,
      play: (cue, options, id) => {
        const rate = options.rate ?? 1,
          length = (options.length ?? audioCues[cue].duration - (options.from ?? 0)) / rate;
        const row = { cue, at: t, until: t + length, id, rate, options } as Said;
        row.voice = {
          position: options.position ? { ...options.position } : null,
          get stopped() {
            return t >= row.until;
          },
          stop: () => {
            row.until = Math.min(row.until, t);
          },
        } as unknown as GraphVoice;
        said.push(row);
        return row.voice;
      },
    },
    level,
    7,
    0,
  );
  const run = (seconds: number, each?: (t: number) => void): void => {
    for (const end = t + seconds; t < end; ) {
      world.tick++;
      t = world.tick / 60;
      each?.(t);
      life.update(t, player, 0, false);
    }
  };
  return {
    life,
    said,
    run,
    byId,
    player,
    world,
    talk: () => said.filter(s => s.cue.startsWith('talk.')),
    event: (e: object) => life.event(e as GameEvent, t),
  };
}
const overlap = (rows: Said[]): number => Math.max(0, ...rows.map(a => rows.filter(b => b.at <= a.at && b.until > a.at).length));

test('small talk is rare: at most two talkers, long pauses, no script twice in a row, an own pitch per person', () => {
  const s = street([person(2, 5), person(3, 7), person(4, 5, 5), person(5, 7, 5), person(6, -6), person(7, -8)]);
  s.run(600);
  const talk = s.talk();
  expect(talk.length).toBeGreaterThan(20);
  expect(overlap(talk)).toBeLessThanOrEqual(2);
  // Exchanges: turns less than two seconds apart belong together.
  const exchanges: Said[][] = [];
  for (const row of talk) {
    const last = exchanges.at(-1);
    if (last && row.at - last.at(-1)!.until < 2) last.push(row);
    else exchanges.push([row]);
  }
  for (const [i, exchange] of exchanges.entries()) {
    expect(exchange.length).toBeLessThanOrEqual(2);
    expect(new Set(exchange.map(e => e.id)).size).toBe(exchange.length);
    if (!i) continue;
    expect(exchange[0].at - exchanges[i - 1].at(-1)!.until).toBeGreaterThanOrEqual(14);
    const script = (e: Said[]) => e.map(row => `${row.cue}@${row.options.from ?? 0}+${row.options.length}`).join();
    expect(script(exchange)).not.toBe(script(exchanges[i - 1]));
  }
  const pitch = new Map(talk.map(row => [row.id, row.rate]));
  expect(new Set(pitch.values()).size).toBe(pitch.size);
  expect(talk.reduce((sum, row) => sum + row.until - row.at, 0) / 600).toBeLessThan(0.25);
  for (const row of talk) expect(row.options).toMatchObject({ distanceCutoffM: 22, leaveSlots: 4 });
});

test('soldiers and unaware infected have their own words; an infected alone still grumbles', () => {
  const soldier = { ally: { role: 'soldier' } };
  const soldiers = street([person(2, 5, 0, {}, soldier), person(3, 7, 0, {}, soldier)]);
  soldiers.run(120);
  expect(soldiers.talk().length).toBeGreaterThan(2);
  // Coming close is greeted by anyone; everything else is the soldiers' own.
  expect(soldiers.talk().every(row => row.cue.startsWith('talk.soldiers-'))).toBe(true);
  const horde = street([infected(2, 8)]);
  horde.run(180);
  expect(horde.talk().length).toBeGreaterThan(1);
  expect(horde.talk().every(row => row.cue.startsWith('talk.infected-'))).toBe(true);
});

test('nobody chats who is hurt, dead, turning, hidden, frightened, a child or an animal', () => {
  const partner = person(3, 6);
  for (const odd of [
    person(2, 5, 0, { health: { current: 20, max: 40 } }),
    person(2, 5, 0, { health: { current: 0, max: 40 } }),
    person(2, 5, 0, { infection: {} }),
    person(2, 5, 0, { hidden: true }),
    person(2, 5, 0, { passengerOf: 9 }),
    person(2, 5, 0, {}, { state: 'hide' }),
    person(2, 5, 0, {}, { state: 'bitten' }),
    person(2, 5, 0, {}, { adult: false }),
    person(2, 5, 0, {}, { enclosureAnimal: 'lion' }),
    person(2, 5, 0, {}, { pet: 'dog' }),
  ]) {
    const s = street([odd, partner]);
    s.run(90);
    expect(s.talk(), JSON.stringify(odd)).toEqual([]);
  }
  for (const state of ['alerted', 'chase', 'attack', 'search', 'bite', 'attracted', 'dead']) {
    const s = street([infected(2, 8, state)]);
    s.run(90);
    expect(s.talk(), state).toEqual([]);
  }
  const alpha = street([infected(2, 8, 'idle', { alphaType: 'thrower' }), infected(3, 9, 'idle', { specialAttack: {} })]);
  alpha.run(90);
  expect(alpha.talk()).toEqual([]);
});

test('fights, stealth, story lines and authored silence keep the street wordless', () => {
  const pair = () => [person(2, 5), person(3, 7)];
  const hunted = street([...pair(), infected(4, 25, 'chase')], { level: 'L1' });
  hunted.run(120);
  expect(hunted.said).toEqual([]);
  const shooting = street(pair(), { level: 'L1' });
  shooting.run(120, () => {
    if (shooting.world.tick % 300 === 1) shooting.event({ type: 'combat.attack', tick: 1, sourceId: 1, actionId: 'weapon.bat' });
  });
  expect(shooting.said).toEqual([]);
  const talking = street(pair(), { level: 'L1' });
  talking.run(120, () => {
    if (talking.world.tick % 180 === 1) talking.event({ type: 'dialogue.line', tick: 1, id: 'x', text: 'x' });
  });
  expect(talking.said).toEqual([]);
  const silent = street(pair(), { level: 'L1', silence: () => true });
  silent.run(120);
  expect(silent.said).toEqual([]);
  const hiding = street(pair(), { level: 'L1', concealed: true });
  hiding.run(120);
  expect(hiding.said).toEqual([]);
});

test('an attack warning silences the grumbling at once, and a warned street stays quiet', () => {
  const s = street([infected(2, 8), infected(3, 10)]);
  let cut = 0;
  s.run(120, t => {
    const speaking = s.talk().find(row => row.until > t + 0.5);
    if (cut || !speaking) return;
    cut = t;
    s.event({ type: 'telegraph', tick: 1, sourceId: 2, attackId: 1, special: 'x', duration: 1 });
    expect(s.talk().every(row => row.until <= t)).toBe(true);
  });
  expect(cut).toBeGreaterThan(0);
  expect(s.talk().filter(row => row.at > cut && row.at < cut + 8)).toEqual([]);
});

test('reactions: a greeting up close, fright only in the first moments of an outbreak, thanks after a rescue', () => {
  const met = street([person(2, 2)]);
  met.run(60);
  expect(met.talk().map(row => row.cue)).toEqual(['talk.greeting']);
  const crowd = Array.from({ length: 12 }, (_, i) => person(i + 2, 4 + i * 0.5, 6));
  const fright = street(crowd);
  fright.run(2);
  for (const [i, e] of crowd.entries()) {
    e.civilian!.state = i % 2 ? 'flee' : 'alarmed';
    fright.event({ type: 'civilian.state', tick: 1, id: e.id, state: e.civilian!.state, until: 0 });
    fright.run(2);
  }
  const cries = fright.talk().map(row => row.cue);
  expect(cries.length).toBeGreaterThanOrEqual(2);
  expect(cries.length).toBeLessThanOrEqual(4);
  expect(new Set(cries)).toEqual(new Set(['talk.surprise', 'talk.fear']));
  expect(overlap(fright.talk())).toBeLessThanOrEqual(2);
  const saved = person(2, 4, 0, {}, { state: 'flee' }),
    attacker = infected(3, 5, 'attack');
  const rescue = street([saved, attacker]);
  rescue.run(1);
  rescue.event({ type: 'civilian.saved', tick: 1, id: 2 });
  rescue.run(2);
  expect(rescue.talk()).toEqual([]);
  attacker.infected!.state = 'dead';
  rescue.run(2);
  expect(rescue.talk().map(row => row.cue)).toEqual(['talk.thanks']);
});

test('a thank-you is spoken to its end in cover, and not at all where the street is silent', () => {
  const rescue = (concealed: boolean, prepare: (s: ReturnType<typeof street>) => void = () => {}): Said[] => {
    const s = street([person(2, 4, 0, {}, { state: 'flee' })], { concealed });
    prepare(s);
    s.run(1);
    s.event({ type: 'civilian.saved', tick: 1, id: 2 });
    s.run(6);
    return s.talk();
  };
  const [thanks, ...rest] = rescue(true);
  expect(thanks.cue).toBe('talk.thanks');
  expect(rest).toEqual([]);
  expect(thanks.until - thanks.at).toBeCloseTo((thanks.options.length ?? audioCues['talk.thanks'].duration) / thanks.rate, 1);
  expect(rescue(false, s => void (s.player.health.current = 8))).toEqual([]);
  expect(rescue(false, s => void (s.world.systems.vehicles = { active: 9 }))).toEqual([]);
});

test('low health and driving keep the street wordless and the distance silent', () => {
  const quiet: ((s: ReturnType<typeof street>) => void)[] = [
    s => void (s.player.health.current = s.player.health.max * 0.24),
    s => void (s.world.systems.vehicles = { active: 9 }),
  ];
  for (const [i, prepare] of quiet.entries()) {
    const pair = [person(2, 5), person(3, 7)],
      s = street(pair, { level: 'L1' });
    prepare(s);
    s.run(120);
    pair[0].civilian!.state = 'alarmed';
    s.event({ type: 'civilian.state', tick: 1, id: 2, state: 'alarmed', until: 0 });
    s.run(3);
    expect(s.said, `case ${i}`).toEqual([]);
  }
});

test('an infected that groans does not grumble on top of it', () => {
  const groans = street([infected(2, 8)], { groaning: id => id === 2 });
  groans.run(180);
  expect(groans.talk()).toEqual([]);
  const other = street([infected(2, 8), infected(3, 10)], { groaning: id => id === 2 });
  other.run(180);
  expect(other.talk().length).toBeGreaterThan(0);
  expect(other.talk().every(row => row.id === 3)).toBe(true);
});

test('the simulation is only read, and its random stream is never touched', () => {
  const s = street([person(2, 5), person(3, 7), infected(4, 12)], { level: 'L1' });
  for (const e of s.byId.values()) deepFreeze(e);
  const random = vi.spyOn(Math, 'random');
  s.run(120);
  expect(s.said.length).toBeGreaterThan(5);
  expect(random).not.toHaveBeenCalled();
  random.mockRestore();
  for (const file of ['StreetLife', 'SmallTalk', 'Surroundings', 'QuietMoments', 'StoryVoices'])
    expect(readFileSync(`src/audio/${file}.ts`, 'utf8')).not.toMatch(/events\.emit|\.systems\.\w+\.\w+ =[^=]/);
});

test('distant sounds are single, sparse and never a loop, and the silent city has none of its own', () => {
  const s = street([], { level: 'L1' });
  s.run(600);
  expect(s.said.length).toBeGreaterThan(20);
  for (const [i, row] of s.said.entries()) if (i) expect(row.at - s.said[i - 1].until).toBeGreaterThanOrEqual(8.9);
  expect(new Set(s.said.map(row => row.cue)).size).toBeGreaterThan(2);
  const lists = levelAudios().flatMap(audio => audio.surroundings ?? []);
  for (const sound of lists)
    for (const cue of sound.cues) {
      expect(audioCues[cue], cue).toBeDefined();
      expect(audioCues[cue].loop, cue).toBe(false);
      expect(sound.distanceM[0]).toBeGreaterThanOrEqual(5);
    }
  const quiet = street([], { level: 'L5' });
  quiet.run(120);
  expect(quiet.said).toEqual([]);
  // The graph still refuses a continuous background even if a list asked for one.
  const refused = AudioGraph.prototype.play.call({} as AudioGraph, { ...audioCues['far.siren'], loop: true }, {} as AudioBuffer);
  expect(refused).toBeNull();
});

test('a level without street sounds of its own is never empty: many sounds, several kinds, near and far, with silence between', () => {
  for (const level of ['L2', 'L3', 'L4', 'L6', 'L7', 'L8', 'L9', 'L10']) {
    const s = street([], { level });
    s.run(400);
    for (let from = 0; from < 400; from += 40) {
      const part = s.said.filter(row => row.at >= from && row.at < from + 40);
      // Two sounds in 40 s were inaudible to the PO; L1, which he liked, has about 14.
      expect(part.length, `${level} at ${from}`).toBeGreaterThanOrEqual(6);
      expect(part.length, `${level} at ${from}`).toBeLessThanOrEqual(24);
      expect(new Set(part.map(row => row.cue)).size, `${level} at ${from}`).toBeGreaterThanOrEqual(3);
    }
    const far = s.said.map(row => Math.hypot(row.options.position!.x, row.options.position!.z));
    expect(Math.max(...far) - Math.min(...far), level).toBeGreaterThan(15);
    // Most of the time nothing sounds: no bed.
    expect(s.said.reduce((sum, row) => sum + row.until - row.at, 0) / 400, level).toBeLessThan(0.5);
  }
});

test('a cluster comes from one place, an answered one from two, and a fight cuts it off', () => {
  const world = {} as SimWorld,
    run = (answered: boolean, quiet: (t: number) => boolean) => {
      const sounds = new Surroundings(
          [{ cues: ['far.dog.0', 'far.dog.1'], distanceM: [10, 40], burst: { count: [3, 3], everyS: [1, 1], answered } }],
          3,
          0,
          [30, 30],
        ),
        out: { t: number; cue: string; x: number }[] = [];
      for (let t = 0; t < 30; t += 0.2) {
        const far = sounds.update(t, quiet(t), world, 0);
        if (far) out.push({ t, cue: far.cue, x: far.x });
      }
      return out;
    };
  const same = run(false, () => true);
  expect(same).toHaveLength(3);
  expect(new Set(same.map(s => s.x)).size).toBe(1);
  expect(same[1].cue).not.toBe(same[0].cue);
  const pair = run(true, () => true);
  expect(pair[0].x).toBe(pair[2].x);
  expect(pair[1].x).not.toBe(pair[0].x);
  expect(run(false, t => t < same[0].t + 0.5)).toHaveLength(1);
});

test('the first birds of the farms belong to the cure', () => {
  const farms = (elapsed: number): Set<string> => {
    const s = street([], { level: 'L10' });
    Object.assign(s.world.systems, { missions: { state: { phase: 'playing', cureFront: { elapsed } } } });
    s.run(300);
    return new Set(s.said.map(row => row.cue.split('.')[1]));
  };
  const before = farms(0),
    after = farms(1);
  expect(before).toContain('dog');
  expect(before).not.toContain('birds');
  expect(after).toContain('birds');
  expect(after).not.toContain('night-bird');
});
