/**
 * L10 campaign save policy (the L10 package's LevelCampaign): the cure resume codec (`levelResume` validation and
 * migration), the unarmed arsenal at the crash, and the handed-over corgi restored into the world.
 */
import { finale } from './data/finale';
import { cureRadius } from './cureDust';
import { catalog } from '../../data/actions/catalog';
import { cure } from './district';
import { cureFringeCheckpoint, cureRackCapacity } from './data/story';
import { cureCheckpoints, cureStates, cureCounters, levelTenMission } from './mission';
import type { EntitySnapshot } from '../../sim/world/types';
import type { MissionCheckpoint } from '../../sim/missions/types';
import type { CampaignSave } from '../../sim/progression/Campaign';
import type { SimWorld } from '../../sim/root/SimWorld';
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(x => typeof x === 'string') && new Set(v).size === v.length;
const definition = levelTenMission(() => ({ x: 0, z: 0, radius: 2 }));
/** Every entity has a unique positive id, a finite pose and finite health. */
function uniqueValidEntities(entities: unknown[]): boolean {
  const ids = new Set<number>();
  for (const e of entities) {
    if (
      !record(e) ||
      !Number.isSafeInteger(e.id) ||
      Number(e.id) < 1 ||
      ids.has(Number(e.id)) ||
      !record(e.transform) ||
      !['x', 'y', 'z', 'yaw'].every(key => Number.isFinite((e.transform as Record<string, unknown>)[key])) ||
      !record(e.health) ||
      !Number.isFinite(e.health.current) ||
      !Number.isFinite(e.health.max)
    )
      return false;
    ids.add(Number(e.id));
  }
  return true;
}

/** The optional cure-front and epilogue records of a resume state. */
function validCureState(s: Record<string, unknown>): boolean {
  if (s.cureFront !== undefined) {
    const f = s.cureFront;
    if (
      !record(f) ||
      !Number.isSafeInteger(f.releasedAt) ||
      Number(f.releasedAt) < 0 ||
      !Number.isSafeInteger(f.elapsed) ||
      Number(f.elapsed) < 0 ||
      f.radius !== cureRadius(Number(f.elapsed)) ||
      !Array.isArray(f.fronts) ||
      !f.fronts.length ||
      f.fronts.some(x => !record(x) || !['x', 'z', 'distance'].every(k => Number.isFinite(x[k])) || Number(x.distance) < 0) ||
      !Array.isArray(f.affectedIds) ||
      f.affectedIds.some(id => !Number.isSafeInteger(id) || Number(id) < 2) ||
      new Set(f.affectedIds).size !== f.affectedIds.length ||
      !(s.states as Record<string, unknown>)['cure-released']
    )
      return false;
  }
  if (s.epilogue !== undefined) {
    const e = s.epilogue;
    if (
      !record(e) ||
      !['playable', 'title', 'credits', 'thanks', 'done'].includes(String(e.phase)) ||
      !Number.isSafeInteger(e.phaseTicks) ||
      Number(e.phaseTicks) < 0 ||
      typeof e.groupsAuthored !== 'boolean' ||
      !s.cureFront
    )
      return false;
    for (const key of ['survivors', 'approaching'])
      if (
        !Array.isArray(e[key]) ||
        e[key].length > 6 ||
        e[key].some(id => !Number.isSafeInteger(id) || id < 2) ||
        new Set(e[key]).size !== e[key].length
      )
        return false;
  }
  return true;
}

/** Validate resume records before rebuilding entities, chunks and combat. Optional seams retain their owners' schemas. */
export function validCureCheckpoint(v: unknown): v is MissionCheckpoint {
  if (
    !record(v) ||
    !Number.isSafeInteger(v.tick) ||
    Number(v.tick) < 0 ||
    !record(v.state) ||
    !record(v.arsenal) ||
    !Array.isArray(v.entities) ||
    !v.entities.length ||
    !record(v.entities[0]) ||
    v.entities[0].id !== 1 ||
    v.entities.length > 2000
  )
    return false;
  if (v.combatSequence !== undefined && (!Number.isSafeInteger(v.combatSequence) || Number(v.combatSequence) < 0)) return false;
  const s = v.state,
    a = v.arsenal;
  if (
    s.id !== 'L10' ||
    !['playing', 'retry', 'result', 'progression'].includes(String(s.phase)) ||
    !cureCheckpoints.includes(s.checkpoint as (typeof cureCheckpoints)[number]) ||
    !record(s.steps) ||
    !record(s.states) ||
    !record(s.stats) ||
    !record(s.actors) ||
    !record(s.counters) ||
    !record(s.gates) ||
    !strings(s.items) ||
    s.items.some(id => !definition.items.includes(id)) ||
    !strings(s.completedObjectives) ||
    s.completedObjectives.some(id => !definition.steps.some(step => step.id === id)) ||
    !Array.isArray(s.volumes) ||
    s.volumes.some(x => typeof x !== 'boolean')
  )
    return false;
  if (!validCureState(s)) return false;
  if (
    !definition.states.every(key => typeof (s.states as Record<string, unknown>)[key] === 'boolean') ||
    !['time', 'kills', 'knockdowns', 'damage', 'deaths', 'rescued'].every(key => Number.isFinite((s.stats as Record<string, unknown>)[key]))
  )
    return false;
  for (const step of definition.steps) {
    const value = s.steps[step.id];
    if (
      !record(value) ||
      !['pending', 'active', 'completed', 'cancelled'].includes(String(value.status)) ||
      !Number.isSafeInteger(value.started) ||
      !Number.isFinite(value.interaction) ||
      !record(value.events)
    )
      return false;
  }
  if (
    !strings(a.ownedActions) ||
    !(a.ownedActions.includes('weapon.fists') || a.ownedActions.includes('weapon.fire-axe')) ||
    a.ownedActions.some(id => !catalog[id]) ||
    !record(a.racks)
  )
    return false;
  if (
    !['LEFT', 'RIGHT'].every(side => {
      const rack = (a.racks as Record<string, unknown>)[side];
      return (
        strings(rack) && rack.length > 0 && rack.length <= cureRackCapacity && rack.every(id => (a.ownedActions as string[]).includes(id))
      );
    })
  )
    return false;
  if (!uniqueValidEntities(v.entities)) return false;
  if (
    !definition.counters.every(
      key =>
        Number.isSafeInteger((s.counters as Record<string, unknown>)[key]) && Number((s.counters as Record<string, unknown>)[key]) >= 0,
    )
  )
    return false;
  const player = v.entities.find(e => e.id === 1);
  if (
    !player ||
    !record(player.survivor) ||
    !record(player.survivor.checkpoint) ||
    !record(player.weapons) ||
    !['LEFT', 'RIGHT'].every(side => {
      const hand = player.weapons[side];
      return (
        record(hand) &&
        Array.isArray(hand.rack) &&
        hand.rack.map(slot => (record(slot) ? slot.id : null)).join() === (a.racks as Record<string, string[]>)[side].join()
      );
    })
  )
    return false;
  return v.seams === undefined || record(v.seams);
}

/** S1/E2 saves predate explicit console activation; preserve their checkpoint and inventory. */
export function migrateCureResume(raw: unknown): unknown {
  if (!record(raw)) return raw;
  const copy = structuredClone(raw);
  for (const name of ['current', 'checkpoint']) {
    const checkpoint = copy[name];
    if (!record(checkpoint)) continue;
    // Pre-F7 seams carried the encounter's own clock, always the checkpoint tick it is rebound to.
    if (record(checkpoint.seams)) for (const seam of Object.values(checkpoint.seams)) if (record(seam)) delete seam.pressureTick;
    if (!record(checkpoint.state) || !record(checkpoint.state.states)) continue;
    // Mission state fields deleted in F8 (always null / [] / unread).
    delete checkpoint.state.deadlineTicks;
    delete checkpoint.state.killedBosses;
    if (record(checkpoint.state.steps)) for (const step of Object.values(checkpoint.state.steps)) if (record(step)) delete step.kills;
    const states = checkpoint.state.states;
    const oldRoute = states['compact-route'] === undefined;
    const needsMove = states['short-approach'] === undefined;
    const savedCheckpoint = String(checkpoint.state.checkpoint ?? '');
    const player = Array.isArray(checkpoint.entities) ? checkpoint.entities.find(e => record(e) && e.id === 1) : undefined;
    const at = record(player) && record(player.transform) ? player.transform : null;
    const x = at && Number.isFinite(at.x) ? Number(at.x) : 2750;
    if (/^cure-pace-\d+$/.test(savedCheckpoint)) {
      checkpoint.state.checkpoint =
        x < 3010
          ? 'cure-research'
          : x < 3260
            ? 'l10-quarantine-gate'
            : x < 3502
              ? 'l10-convoy-7'
              : x < 3755
                ? 'l10-field-hospital'
                : 'cure-complex';
    }
    // Saves made before this beat existed cannot replay its staging after
    // resuming at or beyond the overpass. Explicit modern flags remain intact.
    if (states['l10-overpass-mega'] === undefined) states['l10-overpass-mega'] = x >= 3320;
    // Old finale saves predate the powered arena beats: keep the Mega where it was (arrived) and don't stage it.
    const oldFinale = states['finale-beats-ready'] === undefined;
    for (const key of cureStates) if (states[key] === undefined) states[key] = false;
    if (record(checkpoint.state.counters))
      for (const key of cureCounters) if (checkpoint.state.counters[key] === undefined) checkpoint.state.counters[key] = 0;
    if (oldFinale && states['cure-installed']) {
      states['finale-beats-ready'] = true;
      states['legacy-finale'] = true;
      states['mega-arrived'] = true;
    }
    if (record(checkpoint.state.cureFront)) checkpoint.state.cureFront.radius = cureRadius(Number(checkpoint.state.cureFront.elapsed));
    if (states['charge-active'] === undefined) states['charge-active'] = false;
    if (states['console-held'] === undefined) states['console-held'] = false;
    const steps = checkpoint.state.steps;
    if (record(steps) && steps.mega === undefined && record(steps.hold)) {
      // The former hold objective also required the boss's death. A completed
      // old hold therefore already completed the new boss step.
      const completed = steps.hold.status === 'completed';
      steps.mega = { status: completed ? 'completed' : 'pending', started: 0, interaction: 0, events: {} };
      const objectives = checkpoint.state.completedObjectives;
      if (completed && Array.isArray(objectives) && !objectives.includes('mega'))
        objectives.splice(objectives.indexOf('hold') + 1, 0, 'mega');
    }
    if (needsMove && validCureCheckpoint(checkpoint)) moveToShortRoute(checkpoint, oldRoute);
  }
  return copy;
}

/** At R1 only abilities and the bare hands are usable — PO 2026-11-19: the crash takes the axe too,
 * the crash-site machete is the first find — including when loading an older save with historical unlocks. */
export function enforceCureArsenal(save: CampaignSave): void {
  if (save.levelResume) return;
  // An older committed handover still owns the axe: move it into the lost-arsenal history
  // so upgrade prerequisites and the outfit tier survive the unarmed normalization.
  if (
    save.crossingHandover &&
    save.ownedActions.includes('weapon.fire-axe') &&
    !save.crossingHandover.lostWeapons.includes('weapon.fire-axe')
  )
    save.crossingHandover.lostWeapons.push('weapon.fire-axe');
  save.ownedActions = ['weapon.fists', ...save.ownedActions.filter(id => catalog[id]?.category === 'ability')];
  save.racks = { LEFT: ['weapon.fists'], RIGHT: ['weapon.fists'] };
}

/** The crossing's corgi replaces any companion the world spawned (L10 starts with the handed-over dog). */
export function restoreHandoverCorgi(world: SimWorld, save: CampaignSave): void {
  if (!save.crossingHandover?.corgi || !world.systems.npcs) return;
  for (const e of [...world.entities.iterate()])
    if (e.companion) {
      world.entities.remove(e.id);
      world.spatial.delete(e.id);
    }
  const corgi = structuredClone(save.crossingHandover.corgi);
  delete corgi.passengerOf;
  corgi.hidden = false;
  corgi.health.current = corgi.health.max;
  Object.assign(corgi.companion!, { state: 'follow', courage: 100, until: 0, barkAt: 0, hurtAt: 0 });
  world.entities.reserveIds([corgi.id]);
  world.entities.replace(corgi);
  world.systems.npcs.companion.setForceSafe(true);
  world.systems.npcs.companion.respawnNear();
}

/** The first map placed the console at 4002, the December 20 map at 1802.
 * Rebase either save directly, including the retry snapshot. The crossing
 * stays fixed. The hangar and the arena each translate as one piece. */
function routeMigration(original: boolean) {
  const plantStart = original ? 3940 : 1390;
  const plantShift = (original ? 4002 : 1802) - cure.anchors['cure-console'][0];
  const lab = original ? 2707 : 1327;
  const labShift = lab - cure.anchors['cure-research-entry'][0];
  const relocate = (p: { x: number; z: number }, consoleRetry = false) => {
    if (consoleRetry) {
      // Older phase snapshots used the exact fighting position, sometimes
      // inside an exploding tank. Move only the retry to the operator side.
      const [x, z] = cure.anchors['cure-console'];
      p.x = x + 1;
      p.z = z;
      return;
    }
    if (p.x < 670) return;
    if (p.x >= plantStart) {
      p.x -= plantShift;
      return;
    }
    if (Math.abs(p.x - lab) <= 19) {
      p.x -= labShift;
      return;
    }
    // A clipped stretch resumes on an open station in the same region.
    const stations: [number, readonly number[]][] = [
      [740, cure.anchors['farmhouse-rifle']],
      [original ? 990 : 822, cure.anchors['cure-residential']],
      [original ? 1237 : 897, [cureFringeCheckpoint.x, cureFringeCheckpoint.at.z]],
      [original ? 1837 : 1057, cure.anchors['cure-industrial']],
      [original ? 2467 : 1237, cure.anchors['cure-military']],
      [lab - 19, cure.anchors['r4-r5-seam']],
      [2917, cure.anchors['cure-research']],
      [3030, cure.anchors['cure-corridor']],
      [3290, [1190, 95]],
      [3530, [1270, 95]],
      [3697, [1360, 95]],
      [3940, cure.anchors['cure-complex']],
    ];
    const station = stations.find(([end]) => p.x < end);
    if (station) [p.x, p.z] = station[1];
  };
  // Keep the relative spacing of bodies on removed sections instead of
  // piling them up at the station where the courier resumes.
  const bodyX = (x: number) => {
    if (x >= plantStart) return x - plantShift;
    if (x >= lab - 19 && x <= lab + 19) return x - labShift;
    if (x <= 670) return x;
    const [from, to, shift] = x < lab ? [670, lab - 19, 0] : [lab + 19, plantStart, labShift];
    const endShift = x < lab ? labShift : plantShift;
    return x - shift - ((x - from) * (endShift - shift)) / (to - from);
  };
  return { relocate, bodyX, plantStart, plantShift };
}

function moveToShortRoute(snapshot: MissionCheckpoint, original: boolean): void {
  const { state, entities, seams } = snapshot;
  state.states['compact-route'] = true;
  state.states['short-approach'] = true;
  const player = entities[0];
  const { relocate, bodyX, plantStart, plantShift } = routeMigration(original);
  relocate(player.transform);
  relocate(player.survivor!.checkpoint, state.checkpoint === 'cure-disperse-ready');
  // A new bake changes the placement and sleeping-cell IDs. Rebuild local scenery and
  // pickups from the new layout, keeping the encounter ledger and the same boss.
  delete snapshot.fieldFire;
  delete snapshot.vegetationFire;
  const boss = seams?.megaPursuit;
  snapshot.entities = entities.filter(e => {
    if (e === player) return true;
    if (e.bicycle) {
      Object.assign(e.transform, player.riding === e.id ? player.transform : { x: 1090, z: 45 });
      return true;
    }
    if (e.companion) {
      Object.assign(e.transform, player.transform);
      return true;
    }
    if (record(boss) && e.id === boss.id) {
      if (e.transform.x >= plantStart) e.transform.x -= plantShift;
      else Object.assign(e.transform, { x: Math.max(547, player.transform.x - 75), z: player.transform.z });
      Object.assign(boss, {
        x: e.transform.x,
        z: e.transform.z,
        target: { x: player.transform.x, z: player.transform.z },
        route: [],
        passed: null,
        blocked: {},
        breach: null,
        stuck: { level: 0, since: -1, noPath: 0, goal: null },
      });
      return true;
    }
    if (e.corpse) {
      e.transform.x = bodyX(e.transform.x);
      return true;
    }
    if (e.transform.x >= plantStart && state.states['cure-installed']) {
      e.transform.x -= plantShift;
      if (e.id === state.actors['arena-gate-switch']) e.transform.z = cure.anchors['cure-console'][1] + finale.gateOffsetZ;
      return true;
    }
    return false;
  });
  for (const key of Object.keys(state.actors)) if (key.startsWith('hangar-')) delete state.actors[key];
  state.states['hangar-cast'] = false;
  // A pre-install save can already have streamed the yard. Recreate its
  // devices on approach when the old actors were discarded with the road.
  if (!state.states['cure-installed']) {
    state.states['arena-equipped'] = false;
    for (const id of ['arena-gate-switch', 'arena-fuel-0', 'arena-fuel-1']) delete state.actors[id];
  }
  if (state.cureFront) state.cureFront.fronts = [{ x: cure.anchors['cure-console'][0], z: cure.anchors['cure-console'][1], distance: 0 }];
  if (!seams) return;
  for (const key of ['destruction', 'props']) delete seams[key];
  // Drop the former bake's sleeping props and start streaming from the translated cell.
  seams.chunks = {
    tick: snapshot.tick,
    resident: [chunkAt(player.transform)],
    inactive: sleepingBodies(seams.chunks, bodyX),
  };
  const encounters = seams.l10Encounters;
  if (record(encounters)) {
    for (const key of ['roadblockGates', 'convoyBarrels', 'convoyCrates', 'finaleEntry', 'toy', 'farmScares']) delete encounters[key];
    encounters.weapons = {};
    // A collected kit remains spent. Uncollected ones are placed at the new stations.
    const kits = encounters.medkits;
    if (record(kits)) {
      const uncollected = new Set(entities.filter(e => e.pickup && 'collected' in e.pickup && !e.pickup.collected).map(e => e.id));
      for (const [station, id] of Object.entries(kits)) if (uncollected.has(Number(id))) delete kits[station];
    }
    if (record(encounters.spawned)) {
      const retained = new Set(snapshot.entities.map(e => e.id));
      for (const [slot, id] of Object.entries(encounters.spawned)) if (!retained.has(Number(id))) encounters.spawned[slot] = -1;
    }
  }
}

function chunkAt({ x, z }: { x: number; z: number }): string {
  return `cure-${Math.floor((x - 500) / cure.chunkSize)}-${Math.floor((z + 200) / cure.chunkSize)}`;
}

/** Sleeping records keep their capture ticks. Rebucket bodies by their
 * translated positions, independently of old cell and decoration IDs. */
function sleepingBodies(chunks: unknown, bodyX: (x: number) => number): [string, string][] {
  const cells = new Map<string, unknown[]>();
  if (!record(chunks) || !Array.isArray(chunks.inactive)) return [];
  for (const [, json] of chunks.inactive) {
    const rows = JSON.parse(json) as { entity: EntitySnapshot }[];
    for (const row of rows) {
      if (!row.entity.corpse) continue;
      const p = row.entity.transform;
      p.x = bodyX(p.x);
      const key = chunkAt(p);
      const bodies = cells.get(key) ?? [];
      bodies.push(row);
      cells.set(key, bodies);
    }
  }
  return [...cells].map(([key, bodies]) => [key, JSON.stringify(bodies)]);
}
