import { ReadableLines } from '../../src/ui/readableLines';
import { l10PursuitOf } from '../../src/levels/L10/services';
import { describe, expect, it, vi } from 'vitest';
import { decodeSave } from '../../src/sim/progression/Save';
import { loadLevel } from '../../tools/sim-runner/load';
import { emptyInput } from '../../src/core/InputFrame';
import { readFixture } from '../../tools/qa/fixture-io';
import { l10Closing, l10ClosingPoses } from '../../src/levels/L10/closing';

import { cameraFraming } from '../../src/data/cameraFraming';
import { l10Framing, l10RoadFraming, l10RoadWeight } from '../../src/levels/L10/cameraFraming';
import { cure } from '../../src/levels/L10/district';
import { View } from '../../src/render/View';
import { l2RescueView, l2RescueZoom } from '../../src/levels/L2/data';
import { preset } from '../../src/sim/progression/Campaign';
import { l10Of } from '../../src/levels/L10/access';
import { campaignTuning } from '../../src/data/campaignTuning';

describe('L10 road camera (PO 10-30 "Wider L10 camera")', () => {
  async function megaRevealRestoresOnce(): Promise<void> {
    const world = await loadLevel('L10', 1, preset('L10-default'), 0, { quality: 'high' }),
      mission = world.systems.missions!,
      player = world.entities.get(1)!;
    const id = l10PursuitOf(world)!.introduce({ x: player.transform.x + 8, z: player.transform.z });
    expect(id).toBeGreaterThan(0);
    const mega = world.entities.get(id)!;
    Object.assign(mega.transform, { x: player.transform.x + 8, z: player.transform.z });
    vi.spyOn(world.systems.infected!.director, 'inFrame').mockReturnValue(true);
    let roars = 0;
    world.events.on('mega.cue', event => {
      if (event.type === 'mega.cue' && event.kind === 'roar') roars++;
    });

    l10Of(mission)!.story.update();
    expect(mission.state.states['mega-reveal-seen']).toBe(true);
    expect(mission.state.states['mega-reveal-active']).toBe(true);
    expect(mission.state.counters['mega-reveal-ticks']).toBe(1);
    expect(roars).toBe(1);
    mission.state.counters['mega-reveal-ticks'] = 300;
    l10Of(mission)!.story.update();
    expect(mission.state.states['mega-reveal-active']).toBe(false);
    mission.checkpoint('cure-residential');
    mission.restore('cure-residential');
    l10Of(mission)!.story.update();
    expect(mission.state.states['mega-reveal-seen']).toBe(true);
    expect(mission.state.states['mega-reveal-active']).toBe(false);
    expect(roars).toBe(1);
    world.dispose();
  }

  async function finaleBeatsKeepControl(): Promise<void> {
    const world = await loadLevel('L10', 1, preset('L10-default'), 0, { quality: 'high' });
    const mission = world.systems.missions!,
      story = l10Of(mission)!.story,
      player = world.entities.get(1)!;
    const motorbike = world.systems.vehicles!.bicycle.entity;
    expect(motorbike?.archetype).toBe('veh.courier-motorbike');
    expect(motorbike?.bicycle?.motorbike).toBe(true);
    expect([motorbike?.transform.x, motorbike?.transform.z]).toEqual([1090, 45]);
    mission.state.states['story-initialized'] = true;
    mission.state.states['sam-alive'] = true;
    const lines: string[] = [];
    world.events.on('dialogue.line', event => {
      if (event.type === 'dialogue.line') lines.push(event.id);
    });
    for (const [x, id] of [
      [1080, 'L10.finale-0'],
      [1090, 'L10.finale-1'],
      [1180, 'L10.finale-2'],
      [1200, 'L10.finale-3'],
      [1213, 'L10.finale-4'],
      [1250, 'L10.finale-5'],
      [1284, 'L10.finale-6'],
      [1310, 'L10.finale-7'],
      [1352, 'L10.finale-8'],
      [1368, 'L10.finale-9'],
    ] as const) {
      player.transform.x = x;
      player.transform.z = 95;
      story.update();
      expect(lines.at(-1), `beat at x=${x}`).toBe(id);
      expect(mission.state.phase, `beat at x=${x} never pauses play`).toBe('playing');
      expect(mission.state.subtitle?.text.split('\n').length ?? 0, `beat at x=${x} stays to two lines`).toBeLessThanOrEqual(2);
      if (x === 1180) {
        world.tick += 360;
        player.transform.x = 1188;
        story.update();
        expect(lines.at(-1), 'Reyes handset repeats its recording while nearby').toBe('L10.finale-2');
      }
    }
    expect(new Set(lines.filter(id => id.startsWith('L10.finale-'))).size).toBe(10);
    expect(lines.filter(id => id === 'L10.sinkhole-warning')).toHaveLength(1);
    world.dispose();
  }

  it('hands both road calls to Reyes when Sam did not survive', async () => {
    const world = await loadLevel('L10', 1, preset('L10-default'));
    try {
      const mission = world.systems.missions!;
      mission.state.states['story-initialized'] = true;
      mission.state.states['sam-alive'] = false;
      const lines: string[] = [];
      world.events.on('dialogue.line', event => {
        if (event.type === 'dialogue.line') lines.push(event.id);
      });
      const p = world.entities.get(1)!.transform;
      p.z = 95;
      for (p.x of [1080, 1090, 1180, 1200, 1213]) l10Of(mission)!.story.update();
      expect(lines).toContain('L10.finale-1.reyes');
      expect(lines).toContain('L10.finale-4.reyes');
    } finally {
      world.dispose();
    }
  });

  it.each([true, false])('displays the convoy before the road warning and the warning before the rim (Sam alive %s)', async alive => {
    const world = await loadLevel('L10', 1, preset('L10-default'));
    try {
      const mission = world.systems.missions!;
      mission.state.states['story-initialized'] = true;
      mission.state.states['sam-alive'] = alive;
      const p = world.entities.get(1)!.transform;
      const captions = new ReadableLines<string>();
      const shown = new Map<string, number>();
      const story = l10Of(mission)!.story;
      let previous: string | undefined, at = 0;
      p.z = 95;
      for (p.x = 1080; p.x < 1310; p.x += 9.5 / 60) {
        story.update();
        const line = mission.state.subtitle;
        if (previous !== line?.id) at = world.tick;
        previous = line?.id;
        const visible = captions.update(world.tick, line && line.until > world.tick ? { ...line, at } : undefined);
        if (visible && !shown.has(visible.id)) shown.set(visible.id, p.x);
        world.tick++;
      }
      expect(shown.has(alive ? 'L10.finale-4' : 'L10.finale-4.reyes')).toBe(true);
      expect(shown.get('L10.finale-5')).toBeLessThan(1271);
      expect(shown.get('L10.sinkhole-warning')).toBeLessThan(1295);
    } finally {
      world.dispose();
    }
  });

  it('calls out the convoy at the trucks before the crater warning on the fast ride', async () => {
    const world = await loadLevel('L10', 1, preset('L10-default'));
    try {
      const mission = world.systems.missions!;
      mission.state.states['story-initialized'] = true;
      mission.state.states['sam-alive'] = true;
      const p = world.entities.get(1)!.transform;
      const lines = new Map<string, number>();
      world.events.on('dialogue.line', event => {
        if (event.type === 'dialogue.line') lines.set(event.id, p.x);
      });
      const story = l10Of(mission)!.story;
      p.z = 95;
      // The gate turn can take over six seconds before reaching the handset.
      for (const x of [1080, 1090, 1160]) {
        p.x = x;
        story.update();
        world.tick += 420;
      }
      for (; p.x < 1310; p.x += 9.5 / 60) {
        story.update();
        world.tick++;
      }
      expect(lines.get('L10.finale-5')).toBeGreaterThan(1235);
      expect(lines.get('L10.finale-5')).toBeLessThan(1255);
      expect(lines.get('L10.sinkhole-warning')).toBeCloseTo(1271, 0);
      expect(lines.get('L10.finale-6')).toBeGreaterThan(1271);
    } finally {
      world.dispose();
    }
  });

  it('is wide on the R1–R5 road, normal in the corridor, complex, finale and at close interactions', () => {
    expect(l10RoadWeight(640, 8, false)).toBe(1);
    expect(l10RoadWeight(964, -75, false)).toBe(1);
    expect(l10RoadWeight(1271, 95, false)).toBe(0);
    expect(l10RoadWeight(1502, -27, false)).toBe(0);
    expect(l10RoadWeight(640, 8, true)).toBe(0);
    for (const name of ['cure-residential', 'cure-industrial', 'cure-military', 'cure-terminal', 'cure-canister']) {
      const [x, z] = cure.anchors[name];
      expect(l10RoadWeight(x + 2, z, false)).toBe(0);
    }

    // The authored route remains continuous at every seam.
    const route = cure.regions.flatMap(r => r.route);
    for (let i = 1; i < route.length; i++) {
      const [a, b] = [route[i - 1], route[i]],
        steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.25);
      let last = l10RoadWeight(a[0], a[1], false);
      for (let s = 1; s <= steps; s++) {
        const w = l10RoadWeight(a[0] + ((b[0] - a[0]) * s) / steps, a[1] + ((b[1] - a[1]) * s) / steps, false);
        expect(Math.abs(w - last)).toBeLessThan(0.05);
        last = w;
      }
    }
  });
  it('scales the follow radius, keeps player zoom on top, eases while walking and applies instantly on reset; the L2 rescue view is capped', () => {
    const view = new View();
    view.framing = (x, z) => l10Framing(x, z, false);
    view.reset({ x: 640, z: 8 });
    expect(view.regionScale).toBeCloseTo(l10RoadFraming.scale, 6);
    expect(view.radius).toBeCloseTo(cameraFraming.radiusM * l10RoadFraming.scale, 6);
    view.zoom(Math.log(1.5), true);
    expect(view.radius).toBeCloseTo(cameraFraming.radiusM * l10RoadFraming.scale * 1.5, 4);
    view.zoom(-Math.log(1.5), true);
    // Step onto the residential checkpoint: the framing eases back rather than snapping.
    const [cx, cz] = cure.anchors['cure-residential'];
    view.reset({ x: cx - 18, z: cz }, true);
    for (let i = 0; i < (18 * 60) / 2; i++) {
      const before = view.regionScale;
      view.update({ x: cx - 18 + (i * 2) / 60, z: cz }, 1 / 60);
      expect(Math.abs(view.regionScale - before)).toBeLessThan(0.01);
    }
    for (let i = 0; i < 300; i++) view.update({ x: cx, z: cz }, 1 / 60);
    expect(view.regionScale).toBeCloseTo(1, 3);
    expect(view.camera.fov).toBe(cameraFraming.fovDeg);
    // vqa-1 P2 (L2 rescue doors): the scripted widening never exceeds the widest player view and eases back without a jump.
    for (const zoom of [0.5, 1.5]) {
      let floor = 0,
        previous = zoom,
        maxStep = 0,
        peak = 0;
      for (let tick = 0; tick < 1200; tick++) {
        const phase = tick < 600 ? 'doors' : 'collapse';
        floor = l2RescueView(
          { tick, systems: { missions: { state: { l2: { phase, doorsOpenAt: phase === 'doors' ? 0 : 540 } } } } },
          zoom,
          floor,
          1 / 60,
        );
        const effective = Math.max(zoom, floor);
        maxStep = Math.max(maxStep, Math.abs(Math.log(effective / previous)));
        peak = Math.max(peak, effective);
        previous = effective;
      }
      expect(peak).toBeCloseTo(Math.max(zoom, l2RescueZoom), 3);
      expect(floor).toBe(0);
      expect(maxStep).toBeLessThanOrEqual(0.75 / 60 + 1e-9);
    }
    // L3 yard defense keeps the encounter's 1.5x pullback at each player zoom;
    // ordinary scripted views still lock zoom, including after a reset.
    view.framing = null;
    view.reset({ x: -139, z: -8 });
    view.encounterScale = 1.5;
    view.pull(-130, 0, 0.55);
    view.encounterFreeZoom = true;
    view.update({ x: -139, z: -8 }, 0);
    expect(view.radius).toBeCloseTo(cameraFraming.radiusM * 1.5, 5);
    view.zoom(Math.log(1.5), true);
    expect(view.playerZoom).toBeCloseTo(1.5, 5);
    expect(view.radius).toBeCloseTo(cameraFraming.radiusM * 2.25, 5);
    view.reset({ x: -139, z: -8 });
    view.encounterScale = 1.5;
    view.pull(-130, 0, 0.55);
    view.zoom(Math.log(1.5), true);
    expect(view.playerZoom).toBe(1);
    expect(view.radius).toBeCloseTo(cameraFraming.radiusM * 1.5, 5);
  });
  it('snaps framing on level load, checkpoint/respawn poses and teleports before the first presented frame; the release/closing staging keeps a cured crowd and clears the Mega', async () => {
    const view = new View();
    let finale = false;
    view.framing = (x, z) => l10Framing(x, z, finale);
    const road = { x: 640, z: 8 };
    view.reset(road);
    expect(view.regionScale).toBeCloseTo(1.3, 6);
    // A checkpoint can change framing flags without moving the courier at all.
    finale = true;
    view.snapTo(road);
    expect(view.regionScale).toBe(1);
    expect(view.radius).toBeCloseTo(cameraFraming.radiusM, 6);
    finale = false;
    view.snapTo(road);
    expect(view.regionScale).toBeCloseTo(1.3, 6);
    // A short explicit relocation must snap as well as the automatic >20 m teleport.
    const [cx, cz] = cure.anchors['cure-residential'];
    view.reset({ x: cx - 18, z: cz });
    view.snapTo({ x: cx, z: cz });
    expect(view.regionScale).toBe(1);
    expect(view.focus.x).toBe(cx);
    view.present(0.1);
    expect(view.camera.position.distanceTo(view.simCamera.position)).toBeLessThan(1e-6);
    view.update(road, 1 / 60);
    expect(view.regionScale).toBeCloseTo(1.3, 6);
    view.present(0.1);
    expect(view.camera.position.distanceTo(view.simCamera.position)).toBeLessThan(1e-6);

    // r31-epilogue (r30-finale-qa: "When the fight ended away from the console, she stands alone with the corgi for 8 s.
    // Cured people only appear when infected are nearby."): the release beat always has a cured crowd around her, clear of
    // bodies; Voss's "Release it. Now." ends with the release; the closing group never stands in the Mega's body.
    await megaRevealRestoresOnce();
    await finaleBeatsKeepControl();
    await releaseStaging();
  }, 120_000);
});

/** r31-epilogue release/closing staging on the real L10 console fixture. */
async function releaseStaging(): Promise<void> {
  const f = readFixture('tests/fixtures/saves/qa/l10-dispersal-console.json.gz');
  const decoded = decodeSave(JSON.stringify(f.campaign));
  if (decoded.status !== 'ok') throw new Error('decode');
  const world = await loadLevel('L10', 1, decoded.save),
    m = world.systems.missions!;
  if (decoded.save.levelResume) m.loadResume(decoded.save.levelResume);
  const c = m.def.anchors['cure-console'],
    player = world.entities.get(1)!;
  // Release-ready at the console with nobody infected near, as when the Mega fell far away.
  m.state.states['charge-active'] = m.state.states['charge-ready'] = m.state.states['mega-dead'] = true;
  m.state.counters['charge-ticks'] = 3600;
  m.state.steps.hold.status = 'completed';
  m.state.steps.release.status = 'active';
  for (const e of [...world.entities.iterate()])
    if (e.faction === 'infected' && e.health.current > 0 && Math.hypot(e.transform.x - c.x, e.transform.z - c.z) < 30) e.health.current = 0;
  Object.assign(player.transform, { x: c.x + 0.5, z: c.z });
  world.physics.playerBody!.setTranslation({ x: c.x + 0.5, y: player.transform.y, z: c.z }, true);
  m.radio('L10.release');
  for (let t = 0; t < 4 && !m.state.states['cure-released']; t++) {
    const fr = emptyInput();
    fr.interact = t % 2 === 0;
    world.applyInput(fr, 'keyboard');
    world.update();
  }
  expect(m.state.states['cure-released']).toBe(true);
  expect(m.state.subtitle?.id).not.toBe('L10.release');
  const p = player.transform,
    cured = m.state
      .cureFront!.affectedIds.map(id => world.entities.get(id)!)
      .filter(e => e?.civilian && e.health.current > 0 && Math.hypot(e.transform.x - p.x, e.transform.z - p.z) < 14);
  expect(cured.length).toBeGreaterThanOrEqual(7);
  const bodies = [...world.entities.iterate()].filter(e => e.corpse || (e.health.current <= 0 && e.id !== 1));
  for (const person of cured)
    for (const body of bodies)
      expect(Math.hypot(person.transform.x - body.transform.x, person.transform.z - body.transform.z)).toBeGreaterThan(1.5);
  // Deterministic: a second release is a no-op (no second crowd).
  const count = m.state.cureFront!.affectedIds.length;
  l10Of(m)!.epilogue.gatherCured();
  expect(m.state.cureFront!.affectedIds.length).toBe(count);

  // Closing shot: everyone in the group stands clear of the Mega's body, facing her seat.
  world.applyInput(emptyInput(), 'keyboard');
  world.update();
  m.state.counters['epilogue-ticks'] = 46 * 60;
  expect(m.state.epilogue?.phase).toBe('playable');
  const staged = l10ClosingPoses(world);
  const seat = l10Closing.seat(world)!,
    mega = l10Closing.megaBody(world);
  for (const person of cured) {
    const pose = staged.get(person.id);
    if (!pose) continue;
    if (mega) expect(Math.hypot(pose.x - mega.x, pose.z - mega.z)).toBeGreaterThanOrEqual(4.49);
    expect(Math.hypot(pose.x - seat.x, pose.z - seat.z)).toBeGreaterThan(3);
  }
  // Nobody stands before the lens: on the way from it to her there is a free lane, and nobody stands in somebody else.
  const { position } = l10Closing.camera(m.def.anchors['cure-console'], 16 / 9, seat),
    dx = position[0] - seat.x,
    dz = position[2] - seat.z,
    far = Math.hypot(dx, dz),
    people = [...world.entities.iterate()].filter(e => e.civilian && !e.companion && e.health.current > 0);
  for (const person of people) {
    const { x, z } = staged.get(person.id) ?? person.transform,
      along = ((x - seat.x) * dx + (z - seat.z) * dz) / far,
      aside = Math.abs((x - seat.x) * dz - (z - seat.z) * dx) / far;
    if (along > 0 && along < far) expect(aside).toBeGreaterThan(1.7);
  }
  const placed = [...staged.values()];
  for (const [i, a] of placed.entries()) for (const b of placed.slice(0, i)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.75);
  world.dispose();
}

it('routes the credits skip signal to the active finale', async () => {
  const world = await loadLevel('L10', 1, preset('L10-default'), 0, { quality: 'high' });
  const { installCreditsSkip } = await import('../../src/levels/L10/views/bossWidget');
  const stopCredits = installCreditsSkip(world);
  const mission = world.systems.missions!;
  mission.state.epilogue = { phase: 'credits', phaseTicks: 10, survivors: [], approaching: [], groupsAuthored: false };
  world.events.emit({ type: 'mission.signal', tick: world.tick, name: 'credits.skip' });
  expect(mission.state.epilogue.phaseTicks).toBe(campaignTuning.endingCredits.rollS * 60);
  stopCredits();
  world.dispose();
});
