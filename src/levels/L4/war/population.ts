import type { Outbreak } from '../../../sim/outbreak/Outbreak';
/**
 * L4 plaza population: queued civilians and their schedules, soldiers and their posts and off-duty spots, the issued
 * guns, armed civilians, the turn of the plaza and the panic. Functions of the LevelFourWar controller.
 */
import { Rng } from '../../../core/Rng';
import { l4, l4Anchors, l4Crowd, l4Posts } from '../data';
import { populateGrove } from '../../../sim/district/GrovePopulation';
import { allyState } from '../../../sim/npc/types';
import { postLine } from '../L4Collapse';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { CivilianActivity, Point } from '../../../sim/npc/types';
import type { WayIn } from '../../../sim/npc/walkOut';
import type { SimWorld } from '../../../sim/root/SimWorld';
import { buildingDoors, doorwayOf } from '../../../data/buildingDoors';
import { dist, ticks } from '../../../core/maths';
import { dAtan2, dHypot } from '../../../core/deterministicMath';
import { type LevelFourWar, WEAPONS } from '../LevelFourWar';
import { spawnAlarmStreet, waves } from './waves';

export function queueSchedule(war: LevelFourWar, slot: readonly number[]): CivilianActivity[] {
  const p = war.snap({ x: slot[0], z: slot[1] }, 0.35),
    table = { x: l4Crowd.queue.table[0], z: l4Crowd.queue.table[1] };
  return [
    { activity: 'walk', anchor: 'l4/queue', target: p, ticks: 1 },
    { activity: 'look', anchor: 'l4/queue', target: p, facing: table, ticks: 60 * 60 * 6 },
  ];
}

export function spawnPeople(war: LevelFourWar): void {
  const o = war.outbreak(),
    s = war.s,
    residents = l4.calm.residents;
  // Strollers, sitters and doorstep groups on every pavement (the Population layer), then the plaza's own chatting pairs.
  const pairs = 6;
  s.residentIds.push(...populateGrove(o, Math.max(0, residents - pairs * 2)));
  for (let i = 0; i < pairs; i++) {
    const c = { x: l4Crowd.chats[i][0], z: l4Crowd.chats[i][1] };
    for (let k = 0; k < 2; k++) {
      const at = war.snap({ x: c.x + (k ? 0.55 : -0.55), z: c.z }, 0.35),
        facing = { x: c.x + (k ? -3 : 3), z: c.z };
      s.residentIds.push(
        o.spawnPedestrian(at, {
          yaw: k ? Math.PI : 0,
          schedule: [{ activity: 'chat', anchor: 'l4/chat', target: at, facing, ticks: 60 * 60 * 6 }],
        }),
      );
    }
  }
  // Armed from the start (weapons stowed until the turn): 40 % of the people, pistols, hunting rifles and improvised melee in turn.
  const ids = [...s.residentIds, ...s.evacueeIds],
    armedN = Math.ceil(ids.length * l4.civilians.armedShare);
  const rng = new Rng(war.world.seed, 'l4-armed'),
    order = ids
      .map((id, i) => ({ id, k: rng.next() + i * 0 }))
      .sort((a, b) => a.k - b.k)
      .slice(0, armedN);
  for (const [i, { id }] of order.entries()) s.armed.push({ id, weapon: WEAPONS[i % WEAPONS.length], armedAt: 0 });
}

export function spawnSoldiers(war: LevelFourWar): void {
  const o = war.outbreak(),
    s = war.s,
    limit = l4.calm.soldiers;
  const posts = l4Posts.slice();
  const names = new Map<string, number>();
  for (const post of posts.slice(0, limit)) {
    const p = war.snap({ x: post.at[0], z: post.at[1] }, 0.35),
      face = { x: post.face[0], z: post.face[1] },
      hmg = post.role === 'hmg';
    const id = armySoldier(war, o, p, p, face, hmg);
    s.soldierIds.push(id);
    if (post.role === 'qm') s.qmId = id;
    if (hmg) s.hmgIds.push(id);
    const line = postLine(post.role);
    if (line >= 0) s.director.lines[line].soldierIds.push(id);
    names.set(post.name, id);
  }
  offDuty(war, names);
}

/** One army soldier (national guard, rifle or HMG) standing at `at`, holding `post` and facing `face`. Returns the entity id. */
export function armySoldier(war: LevelFourWar, o: Outbreak, at: Point, post: Point, face: Point, hmg = false): number {
  const yaw = -dAtan2(face.z - at.z, face.x - at.x);
  const id = o.spawnPedestrian(at, {
    role: 'soldier',
    model: 'npc.national-guard',
    tint: '#4b5a3a',
    tier: 'average',
    yaw,
    schedule: [{ activity: 'look', anchor: 'l4/post', target: { ...post }, facing: face, ticks: 60 * 60 * 6 }],
  });
  const e = war.world.entities.get(id)!;
  e.civilian!.ally = {
    ...allyState('soldier', post, true),
    gun: { ...(hmg ? l4.soldiers.hmg : l4.soldiers.rifle) },
    weapon: hmg ? 'hmg' : 'rifle',
    range: hmg ? l4.soldiers.hmgRangeM : l4.soldiers.postRangeM,
    runSpeed: l4.soldiers.moveMs,
  };
  e.health = { current: l4.soldiers.hp, max: l4.soldiers.hp };
  e.appearance!.handProp = 'rifle';
  e.transform.yaw = yaw;
  return id;
}

/**
 * PO 10-13: "before the alarm let solidiers be relaxed": until the turn the soldiers are off duty (no held post, so their routine runs):
 * chatting pairs, coffee, short patrols; everybody else (quartermaster, HMG crews, gate guards) stands at the post. Rifles are lowered
 * while not engaged (CivilianCrowd). At the turn `toPosts` sends everyone to the post.
 */
export function offDuty(war: LevelFourWar, names: Map<string, number>): void {
  const { world } = war,
    o = l4.calm.offDuty,
    look = 60 * 60 * 6;
  const soldier = (name: string) => {
    const id = names.get(name);
    return id === undefined ? undefined : world.entities.get(id);
  };
  const relax = (e: EntitySnapshot, schedule: CivilianActivity[]) => {
    const c = e.civilian!;
    c.ally!.hold = false;
    c.schedule = schedule;
    c.scheduleStep = 0;
    c.activityUntil = 0;
  };
  for (const [a, b, at] of o.chat) {
    const ea = soldier(a),
      eb = soldier(b);
    if (!ea || !eb) continue;
    for (const [k, e] of [ea, eb].entries()) {
      const p = war.snap({ x: at[0] + (k ? 0.6 : -0.6), z: at[1] }, 0.35),
        facing = { x: at[0] + (k ? -3 : 3), z: at[1] };
      relax(e, [{ activity: 'chat', anchor: 'l4/off-duty', target: p, facing, ticks: look }]);
    }
  }
  for (const [name, at, face] of o.coffee) {
    const e = soldier(name);
    if (!e) continue;
    relax(e, [
      {
        activity: 'look',
        anchor: 'l4/off-duty',
        target: war.snap({ x: at[0], z: at[1] }, 0.35),
        facing: { x: face[0], z: face[1] },
        prop: 'coffee',
        ticks: look,
      },
    ]);
  }
  for (const [name, a, b] of o.patrol) {
    const e = soldier(name);
    if (!e) continue;
    const pa = war.snap({ x: a[0], z: a[1] }, 0.35),
      pb = war.snap({ x: b[0], z: b[1] }, 0.35),
      out = (p: Point) => ({ x: p.x + (p.x - l4.map.centre.x) * 0.5, z: p.z + (p.z - l4.map.centre.z) * 0.5 });
    relax(e, [
      { activity: 'walk', anchor: 'l4/patrol', target: pa, ticks: 1 },
      { activity: 'look', anchor: 'l4/patrol', target: pa, facing: out(pa), ticks: ticks(o.patrolLookS) },
      { activity: 'walk', anchor: 'l4/patrol', target: pb, ticks: 1 },
      { activity: 'look', anchor: 'l4/patrol', target: pb, facing: out(pb), ticks: ticks(o.patrolLookS) },
    ]);
  }
}

/**
 * The alarm (the turn): every soldier runs to the post (at the soldiers' run speed) and takes the war footing; a soldier with a coffee
 * drops the cup. Holding the post again, so the routine no longer runs.
 */
export function toPosts(war: LevelFourWar): void {
  const { world } = war;
  for (const id of war.s.soldierIds) {
    const e = world.entities.get(id),
      c = e?.civilian,
      a = c?.ally;
    if (!e || !war.human(e) || !a || !a.post) continue;
    if (c!.schedule?.[c!.scheduleStep ?? 0]?.prop === 'coffee')
      world.entities.create({
        kind: 'dropped-prop',
        archetype: 'prop.coffee',
        faction: 'environment',
        health: { current: 1, max: 1 },
        transform: { ...e.transform, y: e.transform.y - 0.7 },
        droppedProp: 'coffee',
      });
    const post = l4Posts.find(p => dHypot(p.at[0] - a.post!.x, p.at[1] - a.post!.z) < 1.5),
      face = post ? { x: post.face[0], z: post.face[1] } : l4.map.centre;
    c!.schedule = [{ activity: 'look', anchor: 'l4/post', target: { ...a.post }, facing: face, ticks: 60 * 60 * 6 }];
    c!.scheduleStep = 0;
    c!.activityUntil = 0;
    a.hold = true;
    if (dHypot(a.post.x - e.transform.x, a.post.z - e.transform.z) > 0.4) {
      a.run = { ...a.post };
      a.runSpeed = l4.soldiers.moveMs;
    }
  }
}

/** The machine gun joins the carried weapons (RIGHT rack, selected): no magazine, no reload, no overheat. */
export function issueGun(war: LevelFourWar): void {
  const combat = war.world.systems.combat,
    s = war.s;
  if (!combat || s.gunAt) return;
  s.gunAt = Math.max(1, war.world.tick);
  const left = combat.runner.loadout.state.LEFT.rack.map(r => r.id),
    right = combat.runner.loadout.state.RIGHT.rack.map(r => r.id).filter(id => id !== l4.machineGun.id);
  combat.setLoadout(left, [l4.machineGun.id, ...right].slice(0, Math.max(2, combat.rackCapacity)));
  combat.runner.loadout.state.selectedSide = 'RIGHT';
  war.world.events.emit({
    type: 'pickup.collected',
    tick: war.world.tick,
    sourceId: 1,
    pickupId: 0,
    side: 'RIGHT',
    actionId: l4.machineGun.id,
    replaced: null,
  });
  war.mission.setState('gun', true);
  war.world.events.emit({ type: 'l4.gun', tick: war.world.tick });
  armCivilians(war);
  // PO 10-19: alarm and attack start on the pickup's simulation tick.
  s.turnDueAt = war.world.tick;
  turn(war);
  waves(war); // Objective completion follows this tick's controller update: dispatch the attack now.
}

/**
 * PO 2026-10-12 ("the army arms the peds"): when the quartermaster issues the courier's gun, the civilians at the table are armed in view:
 * the four nearest get a handgun if they carry nothing, and every civilian holding a firearm shows it in hand (before, all weapons stayed stowed until the turn).
 */
export function armCivilians(war: LevelFourWar): void {
  const { world } = war.mission,
    s = war.s,
    qm = { x: l4Anchors['l4-quartermaster'][0], z: l4Anchors['l4-quartermaster'][1] };
  const near = [...s.residentIds, ...s.evacueeIds]
    .map(id => world.entities.get(id))
    .filter(e => war.human(e) && !e!.civilian!.ally)
    .sort((a, b) => dist(a!.transform, qm) - dist(b!.transform, qm))
    .slice(0, 4);
  for (const e of near) {
    const entry = s.armed.find(a => a.id === e!.id);
    if (!entry) s.armed.push({ id: e!.id, weapon: 'pistol', armedAt: 0 });
    else if (entry.weapon !== 'pistol' && entry.weapon !== 'hunting-rifle') entry.weapon = 'pistol';
  }
  for (const entry of s.armed) {
    const e = world.entities.get(entry.id);
    if (war.human(e) && !e!.civilian!.ally && (entry.weapon === 'pistol' || entry.weapon === 'hunting-rifle'))
      e!.appearance!.handProp = entry.weapon;
  }
}

export function turn(war: LevelFourWar): void {
  const { world } = war.mission,
    s = war.s,
    tick = world.tick;
  // The alarm announces the exterior horde; the evacuees remain human and panic.
  const first = { x: -25, z: -9 };
  const near = [...world.entities.iterate()].filter(e => war.human(e) && dist(e.transform, first) <= 10).length;
  s.turnAt = s.warAt = Math.max(1, tick);
  s.phase = 'war';
  s.waveAt = tick + ticks(l4.war.fromS);
  s.soldiersAtTurn = war.liveSoldiers().length;
  s.civiliansAtTurn = [...world.entities.iterate()].filter(e => war.human(e)).length;
  const ids: number[] = [];
  // The alarm is supplied by infected already outside the perimeter. Never
  // stage bodies in reception tents or animate them through the flaps.
  s.alarmPending = war.alarmInfected();
  s.alarmCursor = 0;
  ids.push(...spawnAlarmStreet(war));
  world.events.emit({ type: 'l4.firstTurn', tick, ids, humansNear: near });
  war.mission.radio('L4.alarm');
  if (!war.mission.state.states.turned) war.mission.setState('turned', true);
  engageAll(war);
  toPosts(war);
  panic(war, first);
  war.director.start();
  war.campCheckpoint('turn', 0);
}

/** Soldiers take their posts' war footing; armed civilians draw their weapons and fight where they stand. */
export function engageAll(war: LevelFourWar): void {
  const { world } = war.mission,
    tick = world.tick;
  for (const id of war.s.soldierIds) {
    const a = world.entities.get(id)?.civilian?.ally;
    if (a) a.engaged = true;
  }
  // Register issued weapons before the same-tick alarm panics the crowd.
  // Otherwise these armed civilians are still ordinary pedestrians and drop
  // their new guns before the delayed rally can turn them into fighters.
  const c = l4.civilians;
  for (const entry of war.s.armed) {
    const e = world.entities.get(entry.id);
    if (!war.human(e) || e!.civilian!.ally || e!.civilian!.state === 'grabbed') continue;
    const gun = entry.weapon === 'pistol' ? c.pistol : entry.weapon === 'hunting-rifle' ? c.rifle : null,
      p = { x: e!.transform.x, z: e!.transform.z };
    e!.civilian!.state = 'calm';
    // PO #115 ("What are they doing?"): a sheltered civilian still carried the cower story, so the armed survivor crouched with the gun in hand. Stand and aim.
    e!.civilian!.story = null;
    e!.civilian!.schedule = [{ activity: 'look', anchor: 'l4/armed', target: p, ticks: 60 * 60 * 6 }];
    e!.civilian!.scheduleStep = 0;
    e!.civilian!.activityUntil = 0;
    e!.civilian!.ally = {
      ...allyState('civilian', gun ? p : null, !!gun),
      engaged: true,
      runSpeed: 3.4,
      ...(gun
        ? { gun: { ...gun }, weapon: entry.weapon as 'pistol' | 'hunting-rifle', range: gun.rangeM }
        : { melee: { ...c.melee }, range: 8 }),
    };
    e!.health = { current: Math.max(e!.health.current, c.hp), max: c.hp };
    e!.appearance!.handProp = entry.weapon;
    entry.armedAt = tick;
  }
}

/**
 * PO 10-13: "when the alarm is on, they panik and try to hide": every person who is not a soldier flees at the alarm, to the
 * nearest refuge away from the turn (a shop or house door, or out of the city along a street edge).
 */
export function panic(war: LevelFourWar, at: Point): void {
  const { world } = war,
    o = war.outbreak(),
    soldiers = new Set(war.s.soldierIds);
  for (const e of world.entities.iterate()) {
    const c = e.civilian;
    if (!war.human(e) || !c || c.ally || c.pet || soldiers.has(e.id) || c.state !== 'calm') continue;
    o.panic(e, { x: at.x, z: at.z });
  }
}

/** Door approach geometry and entry cadence; camp shelters remain outdoors and map edges are shelters here. */
export function configureRefuges(outbreak: Outbreak, world: SimWorld): void {
  outbreak.exitRefuges.clear();
  outbreak.refugeApproaches.clear();
  outbreak.shelterWaitTicks = 120;
  for (const refuge of outbreak.refuges)
    if (refuge.id.startsWith('refuge-door-'))
      outbreak.refugeApproaches.set(refuge.id, {
        stopM: 0.02,
        reachM: 0.06,
        ...(refuge.id.startsWith('refuge-door-camp-') ? {} : { entryWaitTicks: 120, doorway: wayIn(world, refuge) }),
      });
}
/** Through the door of the building a refuge lies before, if that is one that opens. */
function wayIn(world: SimWorld, refuge: Point): WayIn | undefined {
  for (const { decay, origin } of world.systems.districts?.districts ?? [])
    for (const placement of decay.placements) {
      const way = doorwayOf(placement, origin);
      if (!way || dist(way.door, refuge) > 2.5) continue;
      const { out, door, inside, apron, width } = way;
      return {
        door: { ...door, nx: out.x, nz: out.z, half: width / 2, depth: apron, inside: dist(door, inside) + 0.5 },
        to: inside,
        floor: buildingDoors[placement.assetId].sill ?? 0,
        speed: 1.6,
      };
    }
}
