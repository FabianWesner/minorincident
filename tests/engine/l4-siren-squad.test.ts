import { expect, test } from 'vitest';
import { loadMission } from '../../tools/sim-runner/load';
import { l4 } from '../../src/levels/L4/data';
import { l4Of } from '../../src/levels/L4/access';
import { testInternals } from '../../src/levels/L4/LevelFourWar';
import { soundSiren } from '../../src/levels/L4/war/opening';
import { levelFourPresentation } from '../../src/levels/L4/presentation';
import { levelFourDialogue } from '../../src/levels/L4/dialogue';
import type { GameEvent } from '../../src/sim/world/types';

// PO 2026-12-17 (verbatim): "Then I need to ring the sirene, which makes sense, but it must have consequences, like sirene is actually
// ringing (it's not at the moment; the actual sirene rings when I got the MP) and ideally this also calls new soldiers."

test('L4 audio: the MG pickup sounds only the short camp klaxon; the air-raid wail starts on the courier’s siren', () => {
  const audio = levelFourPresentation.config!.audio!;
  expect(audio.baseAlarm!.trigger).toBe('l4.firstTurn');
  expect(audio.baseAlarm, 'the pickup klaxon is not re-sounded by the siren').not.toHaveProperty('retrigger');
  expect(audio.baseAlarm!.periodS, 'camp klaxon: a fast warble, not the slow wail').toBeLessThanOrEqual(1);
  expect(audio.siren!.trigger).toBe('l4.siren');
  expect(audio.siren!.periodS, 'siren: a slow rise and fall').toBeGreaterThanOrEqual(6);
  expect(audio.siren!.holdS + audio.siren!.fadeS, 'the wail lasts the pull').toBeGreaterThanOrEqual(l4.opening.lure.lureS);
  const [hx, hz] = audio.siren!.speakers[0];
  expect(Math.hypot(hx - -21, hz - -18.5), 'from the town-hall horns').toBeLessThan(2);
});

test('L4 story: every run leg says why when it starts', () => {
  // PO 2026-12-17 order: MG, free fight getting worse, siren (calls the reserve, pulls the horde), key (south-east truck), cellar.
  expect(levelFourDialogue['L4.worse']).toMatch(/hold/);
  expect(levelFourDialogue['L4.siren-armed']).toMatch(/reserve/);
  expect(levelFourDialogue['L4.siren-armed']).toMatch(/town hall/);
  expect(levelFourDialogue['L4.break']).toMatch(/locked/);
  expect(levelFourDialogue['L4.break']).toMatch(/key/);
  expect(levelFourDialogue['L4.key']).toMatch(/Harbor Street/);
  for (const id of [
    'L4.alarm',
    'L4.worse',
    'L4.siren-armed',
    'L4.siren',
    'L4.break',
    'L4.squad',
    'L4.squad-in',
    'L4.squad-loss',
    'L4.squad-half',
    'L4.squad-lost',
    'L4.key',
  ])
    expect(levelFourDialogue[id].split(' ').length, `${id} stays short enough to read`).toBeLessThanOrEqual(30);
});

test('L4 siren: calls squad Bravo in two fireteams, which reach their posts and fight', async () => {
  const { world, mission } = await loadMission('L4', 1);
  try {
    mission.loadCheckpoint('turn');
    const s = mission.state.l4!,
      war = l4Of(mission)!;
    const events: GameEvent[] = [];
    world.events.on('l4.siren', e => events.push(e));
    world.events.on('l4.squad', e => events.push(e));
    const radio: string[] = [];
    world.events.on('dialogue.line', e => {
      if (e.type === 'dialogue.line') radio.push(e.id);
    });
    // The free fight is over: the courier stands at the armed siren control (no key needed first).
    mission.setState('siren-armed', true);
    const player = world.entities.get(1)!,
      post = mission.def.anchors['l4-siren'];
    Object.assign(player.transform, { x: post.x, z: post.z });
    world.physics.playerBody!.setTranslation(player.transform, true);
    world.debug.god = true;
    expect(s.sirenAt ?? 0, 'the siren is silent before she sounds it').toBe(0);
    const sirenTick = world.tick;
    soundSiren(war, () => testInternals(war).lineBreak('siren'));
    expect(s.phase, 'the siren calls the fall back').toBe('collapse');
    expect(events[0]?.type).toBe('l4.siren');
    expect(radio).toContain('L4.siren');
    expect(radio, 'the siren line is not overwritten on the same tick').not.toContain('L4.fallback');
    const teams = l4.opening.squad.fireteams,
      expected = teams.reduce((n, team) => n + team.posts.length, 0);
    expect(teams.map(team => team.delayS)).toEqual([5, 15]);
    expect(s.squadAt).toBe(sirenTick + teams[0].delayS * 60);
    let shots = 0;
    world.events.on('combat.hit', e => {
      if (e.type === 'combat.hit' && s.squadIds?.includes(e.sourceId)) shots++;
    });
    for (let t = 0; t < 45 * 60 && !s.squadInAt; t++) world.update();
    const called = events.filter(e => e.type === 'l4.squad' && e.phase === 'called'),
      arrived = events.find(e => e.type === 'l4.squad' && e.phase === 'arrived');
    expect(called, 'both fireteams called').toHaveLength(teams.length);
    for (const [i, call] of called.entries()) {
      expect(call.type === 'l4.squad' && call.ids.length).toBe(4);
      expect(call.tick - sirenTick, `fireteam ${i + 1} called on its delay`).toBe(teams[i].delayS * 60);
    }
    expect(s.squadIds).toHaveLength(expected);
    expect(expected).toBe(8);
    expect(radio).toContain('L4.squad');
    expect(arrived, 'squad reported in').toBeDefined();
    expect((arrived!.tick - sirenTick) / 60, 'in position after the second fireteam arrives').toBeLessThanOrEqual(40);
    expect(radio).toContain('L4.squad-in');
    for (const id of s.squadIds!) {
      const e = world.entities.get(id)!,
        a = e.civilian!.ally!;
      expect(a.radar, 'Bravo shows on the radar').toBe(true);
      if (e.health.current <= 0) continue;
      expect(a.role).toBe('soldier');
      expect(a.engaged).toBe(true);
      expect(a.hold).toBe(true);
      expect(Math.hypot(e.transform.x - a.post!.x, e.transform.z - a.post!.z), `#${id} at its post`).toBeLessThanOrEqual(
        l4.opening.squad.arrivedM,
      );
    }
    // Hold another 20 s: the squad fights beside the siren post.
    for (let t = 0; t < 20 * 60; t++) world.update();
    expect(shots, 'squad Bravo shoots infected').toBeGreaterThan(0);
    // A loss is reported on the radio; the level goes on with the survivors.
    const live = s.squadIds!.map(id => world.entities.get(id)!).filter(e => e.health.current > 0);
    expect(live.length, 'Bravo keeps fighting').toBeGreaterThan(2);
    live[0].health.current = 0;
    world.update();
    expect(radio).toContain('L4.squad-loss');
  } finally {
    world.dispose();
  }
}, 240_000);
