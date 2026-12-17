import { action } from '../../data/actions/catalog';
import { levelFiveDialogue as dialogue } from './dialogue';
import { l5, l5DroppedWeapons, l5Fires, l5Loadout, l5SearchRunner, l5Survivors, l5Wanderers, l5WeaponPickup } from './data';
import { l5Dressing } from './aftermathLayout';
import { Outbreak } from '../../sim/outbreak/Outbreak';
import type { Mission } from '../../sim/missions/Mission';
import { derivePopulationPolicy, type LevelWorldFlags } from '../../sim/level/worldFlags';
import { emitBlocker } from '../../sim/missions/kit/blockers';
import { blockerIds, gunfireEventBase } from './ids';
import { snapToClear } from '../../core/findClear';
import type { L5State } from './state';
import type { EntitySnapshot } from '../../sim/world/types';
import type { Point } from '../../sim/npc/types';
import { dist, ticks } from '../../core/maths';
import { emitGunfire, spawnCorpse, spawnMedkits } from '../../sim/missions/kit/props';
import { dHypot, dCos, dSin } from '../../core/deterministicMath';
import { installEscortAlarm } from '../../sim/npc/escortAlarm';

const NEVER = Number.MAX_SAFE_INTEGER;
const fresh = (): L5State => ({
  phase: 'cellar',
  startAt: 0,
  emergedAt: 0,
  searchAt: 0,
  accountedAt: 0,
  metroAt: 0,
  shutterAt: 0,
  doneAt: 0,
  survivors: [],
  found: 0,
  lookoutId: 0,
  stationIds: [],
  infectedIds: [],
  medkitIds: [],
  corpseIds: [],
  fireIds: [],
  gloom: 1,
  cue: null,
  lastShot: {},
  waitedAt: 0,
  infectedMax: 0,
  deadAtMetro: 0,
});

/**
 * L5 "Aftermath" controller (specs/epic-23 sections 4 and 5). Nothing is scripted but the beats: the courier unbars the cellar door and
 * steps out into the silent city; ten seconds later the objective appears; each of the five survivors is hidden (inside a building or
 * a wreck: out of sight and out of reach) and gives a sign of life within 25 m; standing next to the spot for 1.0 s brings them out and
 * they follow in single file (unarmed, biteable, no fail state); when all five are found the Metro entrance is the destination, and
 * the shutter rolls shut once the courier and every living follower have crossed the open station ingress. The sunset gloom
 * ramps down with the story. All state lives in `mission.state.l5`, so checkpoints restore it.
 */
export class LevelFiveAftermath {
  /** The lowest gloom reached so far: a checkpoint restore never brightens the sunset again. */
  private lowest = 1;
  private readonly escortAlarm: (entity: EntitySnapshot, kind: 'attack' | 'lost') => void;
  constructor(private readonly mission: Mission) {
    this.escortAlarm = installEscortAlarm(mission.world, () => this.s && ({
      survivors: this.s.survivors.filter(row => row.status === 'following'),
      alarm: this.s.alarm,
      setAlarm: alarm => { this.s.alarm = alarm; },
    }), { wait: 'Wait!', attack: 'Survivor under attack! Turn back!', lost: 'Survivor lost!' });
    // Any courier swing or shot marks her as fighting (l5.idleCall only answers a courier who neither moves nor attacks).
    mission.world.events.on('combat.attack', event => {
      if (event.type === 'combat.attack' && event.sourceId === 1 && this.s) this.s.courierAttackAt = event.tick;
    });
  }
  private alarm(e: EntitySnapshot, kind: 'attack' | 'lost'): void {
    this.escortAlarm(e, kind);
  }

  private get s(): L5State {
    return this.mission.state.l5!;
  }
  /** True while the screen is dark for the cellar exit (UI fade, like TrapRescue.fading). */
  get fading(): boolean {
    const s = this.mission.state.l5;
    return !!s && s.phase === 'cellar' && !!s.emergeFadeAt;
  }
  private get world() {
    return this.mission.world;
  }
  private anchor(name: string) {
    return this.mission.def.anchors[name];
  }
  private outbreak(): Outbreak {
    return this.world.systems.npcs!.civilians.outbreak!;
  }
  private entity(id: number): EntitySnapshot | undefined {
    return this.world.entities.get(id);
  }
  private shutterNavigation(blocked: boolean): void {
    const door = this.anchor('l5-metro-shutter');
    emitBlocker(this.world, blockerIds.exit, blocked, { x: door.x, y: 1.2, z: door.z, halfX: door.radius, halfY: 1.2, halfZ: 0.2 });
  }

  // ---------------------------------------------------------------------------------------------------------- setup
  prepare(): void {
    const { world, state } = this.mission;
    state.l5 = fresh();
    this.s.startAt = world.tick;
    if (!world.systems.infected || !world.systems.npcs) return;
    this.shutterNavigation(false);
    const edges = Object.keys(this.mission.def.anchors)
      .filter(n => n.startsWith('edge-in-'))
      .map(id => ({ id, exit: true as const, ...this.anchor(id) }));
    const outbreak = world.systems.npcs.civilians.outbreak ?? new Outbreak(world, { refuges: edges });
    world.systems.npcs.civilians.outbreak = outbreak;
    // Scattered fixed starts, no waves or emergence; compensate for SpawnDirector's low-tier half-cap so both tiers cap at 150.
    derivePopulationPolicy(world);
    world.systems.npcs.setAmbient(0);
    // Retain the L4 arsenal; the optional basement shotgun adds a slot.
    const combat = world.systems.combat;
    if (combat) {
      combat.rackCapacity = Math.max(combat.rackCapacity, 4);
      combat.actionDefinitions = {
        ...combat.actionDefinitions,
        'weapon.shotgun': { ...(combat.actionDefinitions?.['weapon.shotgun'] ?? action('weapon.shotgun')), magazine: 0, reloadTime: 0 },
      };
      if (!world.systems.progression || !world.entities.get(1)!.weapons) combat.setLoadout([...l5Loadout.left], [...l5Loadout.right]);
      // Keep a recorded campaign selection; legacy/default entries retain the authored machine-gun opening.
      if (!world.systems.progression?.campaign?.selectedAction) combat.runner.loadout.state.selectedSide = 'RIGHT';
    }
    combat?.withholdPickups(l5WeaponPickup);
    this.placeInCellar();
    const shelf = this.anchor('l5-shotgun');
    const pickup = world.systems.combat?.pickups.spawn(l5WeaponPickup, shelf, false, { retain: true, interactTicks: 36, surfaceY: 0.385 });
    if (pickup !== undefined) world.entities.get(pickup)!.transform.yaw = Math.PI / 2;
    // Materialize the eight existing dropped street weapons once; their scenery meshes are omitted by the layout.
    for (const e of l5DroppedWeapons) {
      const id = combat?.pickups.spawn(e.actionId, { x: e.x, z: e.z }, false, { survivorOnly: true });
      if (id !== undefined) world.entities.get(id)!.transform.yaw = e.yaw ?? 0;
    }
    this.spawnSurvivors();
    this.spawnLookout();
    this.spawnCorpses();
    this.spawnFires();
    this.spawnWanderers();
    spawnMedkits(this.world, l5.medkits, (p, r) => snapToClear(this.world.systems.infected!.nav, p, r), this.s.medkitIds);
    this.spawnStation();
    // Every machine-gun burst is a loud event (30 m, E21 section 5.3): non-chasing infected come to the shot.
    world.events.on('combat.attack', e => {
      if (e.type === 'combat.attack' && e.sourceId === 1 && e.actionId === 'weapon.army-mg') this.gunshot(e.position, 30);
    });
    // A follower more than 10 m behind calls "Wait!" (subtitle; the voice comes from the survivor's position, see AudioService).
    world.events.on('survivor.wait', () => this.mission.radio('L5.wait'));
  }
  /** The courier starts at the stair foot of Kessler's cellar (a walled-off yard), as L4 ended. */
  private placeInCellar(): void {
    const { world } = this.mission,
      player = world.entities.get(1)!,
      inn = this.anchor('l5-cellar-in');
    this.teleport(player, inn);
    for (const e of world.entities.iterate())
      if (e.companion) {
        const p = snapToClear(this.world.systems.infected!.nav, { x: inn.x + 1.2, z: inn.z - 0.6 }, e.combat?.radius ?? 0.4);
        Object.assign(e.transform, p);
        e.hidden = false;
        world.solids.admit(e, 'l5.cellar.companion');
      }
  }
  private teleport(player: EntitySnapshot, to: Point): void {
    const { world } = this.mission;
    Object.assign(player.transform, { x: to.x, z: to.z });
    world.solids.admit(player, 'l5.teleport', 4, false);
    world.physics.playerBody!.setTranslation(player.transform, true);
    world.physics.playerBody!.setNextKinematicTranslation(player.transform);
    Object.assign(world.previousPlayer!, player.transform);
    world.spatial.set(1, player.transform.x, player.transform.z);
    world.systems.player!.locomotion.reset();
    world.systems.player!.setCheckpoint(player.transform);
    world.clearInput();
  }
  private hiddenSchedule(p: Point) {
    return [{ activity: 'look' as const, anchor: 'l5/hidden', target: p, facing: { x: p.x, z: p.z + 5 }, ticks: 60 * 60 * 6 }];
  }
  private spawnSurvivors(): void {
    const o = this.outbreak(),
      s = this.s;
    for (const def of l5Survivors) {
      const out = snapToClear(this.world.systems.infected!.nav, { x: def.outAt[0], z: def.outAt[1] }, 0.4),
        hide = this.anchor(`l5-hide-${def.key}`);
      const id = o.spawnPedestrian(out, {
        role: 'cashier',
        model: def.model,
        tier: def.key === 'okafor' ? 'frail' : 'average',
        schedule: this.hiddenSchedule(out),
        walkSpeed: 1.3,
      });
      const e = this.entity(id)!,
        c = e.civilian!;
      // Hidden in the building or wreck: out of sight and out of reach (not a human target) until the courier finds them.
      Object.assign(e.transform, { x: hide.x, z: hide.z });
      e.hidden = true;
      c.pauseUntil = NEVER;
      this.world.spatial.delete(id);
      e.health = { current: l5.follow.hp, max: l5.follow.hp };
      c.survivor = { key: def.key, mode: 'hidden', slot: -1, leader: 0, cover: false, waitAt: 0, foundAt: 0 };
      s.survivors.push({ key: def.key, id, status: 'hidden', foundAt: 0, cueAt: 0, lostAt: 0, hold: 0 });
    }
  }
  /** The lookout stands beyond the arrival queue, leaving the right lane for the companion and courier. */
  private spawnLookout(): void {
    const o = this.outbreak(),
      door = this.anchor('l5-metro-shutter'),
      at = snapToClear(this.world.systems.infected!.nav, { x: door.x + 0.4, z: door.z - 4.8 }, 0.4);
    const id = o.spawnPedestrian(at, { role: 'cashier', model: 'npc.marcus.aftermath', schedule: this.hiddenSchedule(at) });
    const e = this.entity(id)!;
    e.hidden = true;
    e.civilian!.pauseUntil = NEVER;
    this.world.spatial.delete(id);
    this.s.lookoutId = id;
  }
  /** The same residents are checkpointed here and carried into L6, on both tiers. */
  private spawnStation(): void {
    for (let i = 0; i < l5.metro.occupants; i++) {
      const at = snapToClear(this.world.systems.infected!.nav, { x: l5.metro.stationX + [-10, -7, -3, 3, 7, 10][i % 6], z: -63.4 + Math.floor(i / 6) });
      const id = this.outbreak().spawnPedestrian(at, {
        model: i % 2 ? 'npc.civilian-man-b.aftermath' : 'npc.civilian-woman-b.aftermath',
        schedule: this.hiddenSchedule(at),
      });
      const e = this.entity(id)!;
      e.civilian!.pauseUntil = NEVER;
      e.civilian!.story = { clip: i % 3 ? 'npc-gesture' : 'idle', start: this.world.tick - i * 13 };
      e.civilian!.floorY = 0.15;
      this.s.stationIds.push(id);
    }
  }
  private spawnCorpses(): void {
    const o = this.outbreak();
    for (const d of l5Dressing)
      if (d.entity && d.kind === 'corpse') {
        const p = snapToClear(this.world.systems.infected!.nav, { x: d.x, z: d.z }, 0.35);
        this.s.corpseIds.push(
          spawnCorpse(this.world, o, p, {
            model: d.assetId,
            yaw: d.yaw,
            ...(d.uniform ? { role: 'soldier', tint: '#4b5a3a' } : {}),
            schedule: [{ activity: 'look', anchor: 'l5/corpse', target: p, facing: p, ticks: 60 * 60 * 6 }],
          }),
        );
      }
  }
  private spawnFires(): void {
    for (const f of l5Fires)
      this.s.fireIds.push(this.world.systems.hazards?.spawn('fire', { x: f.at[0], z: f.at[1] }, { radius: f.r, duration: 7200 }) ?? 0);
  }
  /** Fixed street residents, preloaded before emergence: singles, occasional pairs, and the two authored Alphas. */
  private spawnWanderers(): void {
    const { world } = this.mission,
      o = this.outbreak(),
      s = this.s,
      ai = world.systems.infected!;
    const occupied: Point[] = [];
    const reachable = ai.nav.reachableFrom(ai.nav.startCell(this.anchor('l5-out'), 0.45));
    // Reserve one cap slot for the delayed search arrival below so the authored cohort remains at its tier cap after 38 s.
    let left = l5.infected.start - 1;
    for (const g of l5Wanderers)
      for (let k = 0; k < g.n && left > 0; k++) {
        if (!ai.population.admits(1, 'reserved')) return;
        const alpha = !!g.alpha;
        const point = g.at;
        const source = { x: point[0] + k * 2.5, z: point[1] + k * 1.5 };
        // A point inside a shell can snap onto its inaccessible rear frontage.
        // Keep its slot for another authored street point instead.
        if (!alpha && !ai.nav.clear(source.x, source.z, 0.45)) continue;
        const at = snapToClear(this.world.systems.infected!.nav, source, alpha ? 0.8 : 0.45);
        // First rescue (PO 11-10): a quiet pocket round the first survivor and the way to it. The quota fills further out.
        if (this.inFirstRescueQuiet(at)) continue;
        // Public roads on either side remain populated; the back-of-block strip
        // between them requires a long detour around the intact frontage.
        if (!alpha && at.x > -66 && at.x < -40 && at.z > -34 && at.z < 40) continue;
        // The authored pairs are intentional; added singles must remain separated after road snapping too.
        if (
          g.spread &&
          (!reachable[ai.nav.startCell(at, 0.45)] ||
            occupied.some(p => dist(p, at) < 4) ||
            l5Survivors.some(survivor => dist(this.anchor(`l5-ring-${survivor.key}`), at) < 4) ||
            dist(this.anchor('l5-out'), at) < 15)
        )
          continue;
        const role = alpha ? 'infected.alpha' : g.archetype;
        const id = role ? ai.spawn(role, at) : o.spawnPedestrian(at),
          e = this.entity(id)!;
        if (!role) o.turnNow(e);
        if (!e.infected) continue;
        // Keep the town encounter bounded without cancelling targets inside normal sight.
        if (alpha) e.infected.territory = { x: at.x, z: at.z, radius: Math.max(l5.infected.leashM, ai.hearing.rangeM) };
        // Admission may shift around a body; retain that clear street pose as
        // the wander home rather than the rejected raw point inside a shell.
        const brain = e.infected.human;
        if (brain) {
          brain.homeX = e.transform.x;
          brain.homeZ = e.transform.z;
          brain.leashM = l5.infected.leashM;
        }
        s.infectedIds.push(id);
        occupied.push(at);
        left--;
      }
  }
  /** True inside the first survivor's pocket or the corridor from the cellar to its ring (street infected start elsewhere). */
  private inFirstRescueQuiet(at: Point): boolean {
    const { route, pocketM, secondPocketM, corridorM } = l5.firstRescue;
    const stops: Point[] = [this.anchor('l5-out'), ...route.map(key => this.anchor(`l5-ring-${key}`))];
    if (dist(stops[1], at) < pocketM || (stops[2] && dist(stops[2], at) < secondPocketM)) return true;
    for (let i = 0; i + 1 < stops.length; i++) {
      const a = stops[i],
        b = stops[i + 1],
        dx = b.x - a.x,
        dz = b.z - a.z,
        t = Math.max(0, Math.min(1, ((at.x - a.x) * dx + (at.z - a.z) * dz) / (dx * dx + dz * dz)));
      if (dHypot(at.x - (a.x + t * dx), at.z - (a.z + t * dz)) < corridorM) return true;
    }
    return false;
  }

  /** Join the opening search encounter without drawing the rescue group off its first route. */
  private spawnSearchRunner(): void {
    const { world } = this.mission,
      s = this.s,
      ai = world.systems.infected;
    if (!ai || s.searchRunnerId) return;
    const at = snapToClear(this.world.systems.infected!.nav, { x: l5SearchRunner.at[0], z: l5SearchRunner.at[1] }, 0.45);
    if (this.inFirstRescueQuiet(at)) return;
    const id = ai.spawn('infected.runner', at),
      e = this.entity(id);
    if (!e?.infected) return;
    const brain = e.infected.human;
    if (brain) {
      brain.homeX = e.transform.x;
      brain.homeZ = e.transform.z;
      brain.leashM = l5.infected.leashM;
    }
    s.searchRunnerId = id;
    s.infectedIds.push(id);
  }

  // ---------------------------------------------------------------------------------------------------------- beats
  completed(id: string, cheat = false): void {
    if (!this.mission.state.l5) return;
    if (id === 'emerge') this.emerge(cheat);
    if (id === 'look') this.findAll();
    if (id === 'metro') this.forceShelter();
  }
  /** The courier unbars the door and steps out at the foot of Kessler Lane: the first look at the devastated city. */
  /** `instant` (the completeObjective cheat and test path) skips the dip to black. */
  private emerge(instant = false): void {
    const { world } = this.mission,
      s = this.s,
      tick = world.tick;
    if (s.phase !== 'cellar') return;
    const door = world.systems.progression?.campaign?.shelterEntry ?? this.anchor('l5-cellar-door');
    const yaw = door.yaw ?? -Math.PI / 2,
      player = world.entities.get(1)!,
      radius = player.combat?.radius ?? 0.35;
    let exit: Point | undefined;
    // Admission uses the current navigation collision map and live infected bodies.
    // Keep all candidates just outside the remembered doorway, within the PO's 1.5 m.
    for (const offset of [0, -0.35, 0.35, -0.7, 0.7, -1.05, 1.05]) {
      for (const step of [1, 1.25, 1.45]) {
        const p = { x: door.x + dCos(yaw + offset) * step, z: door.z - dSin(yaw + offset) * step };
        if (!world.systems.infected!.nav.clear(p.x, p.z, radius) || !world.trapRescue!.reachable(p.x, p.z)) continue;
        if (
          world.physics.world!.intersectionWithShape(
            { ...p, y: (world.systems.districts?.groundHeight(p.x, p.z) ?? 0) + 0.725 },
            { x: 0, y: 0, z: 0, w: 1 },
            world.physics.playerCollider!.shape,
            undefined,
            undefined,
            world.physics.playerCollider!,
          )
        )
          continue;
        if (
          world.systems.infected!.active.some(
            e => e.health.current > 0 && !e.hidden && dist(e.transform, p) < radius + (e.combat?.radius ?? 0.4) + 0.05,
          )
        )
          continue;
        exit = p;
        break;
      }
      if (exit) break;
    }
    if (!exit) return; // Retry admission on the next tick if the doorway is temporarily occupied.
    // PO #33: the street is 150 m from the cellar yard. Dip to black first (the UI reads `fading`), move while dark, fade in on the street.
    if (!instant) {
      if (!s.emergeFadeAt) s.emergeFadeAt = tick;
      if (tick < s.emergeFadeAt + ticks(l5.emerge.fadeOutS + l5.emerge.fadeHoldS)) return;
    }
    s.emergeFadeAt = 0;
    player.transform.yaw = yaw;
    this.teleport(player, exit);
    for (const e of world.entities.iterate())
      if (e.companion) {
        const p = snapToClear(this.world.systems.infected!.nav, { x: exit.x - 1.2, z: exit.z + 0.8 }, 0.4);
        Object.assign(e.transform, p);
        world.solids.admit(e, 'l5.emerge.companion');
      }
    s.phase = 'emerged';
    s.emergedAt = tick;
    if (!this.mission.state.states.emerged) this.mission.setState('emerged', true);
    world.events.emit({ type: 'l5.emerged', tick });
    this.mission.requestCheckpoint('outside');
  }
  /** About ten seconds of silence, then the objective. */
  private startSearch(): void {
    const { world } = this.mission,
      s = this.s;
    if (s.phase !== 'emerged') return;
    s.phase = 'search';
    s.searchAt = world.tick;
    if (!this.mission.state.states.searching) this.mission.setState('searching', true);
    world.events.emit({ type: 'l5.searching', tick: world.tick });
  }
  /** A courier standing still in the search is heard: the nearest reachable street infected come for her (l5.idleCall). */
  private idleCall(): void {
    const { world } = this.mission,
      s = this.s,
      ai = world.systems.infected!,
      courier = this.entity(1),
      cfg = l5.idleCall,
      tick = world.tick;
    if (!courier || courier.health.current <= 0) return;
    const at = courier.transform,
      anchor = s.idleAnchor;
    // Freeing a survivor is standing still on purpose (first rescue stays quiet, PO 11-10): it never counts as idling.
    // PO 2026-11-28 ("Keep quiet zone"): the quiet first-rescue pocket stays; the call only starts once Mia (firstRescue.route[0]) is found.
    if (!s.survivors.some(r => r.key === l5.firstRescue.route[0] && r.status !== 'hidden')) {
      delete s.idleAnchor;
      return;
    }
    if (s.survivors.some(r => r.status === 'hidden' && dist(this.anchor(`l5-ring-${r.key}`), at) < cfg.rescueM)) {
      delete s.idleAnchor;
      return;
    }
    // Shooting from a spot is fighting, not idling: only a courier who neither moves nor fires is called on.
    if (tick - Math.max(s.lastShot[1] ?? -Infinity, s.courierAttackAt ?? -Infinity) < ticks(cfg.afterS)) {
      delete s.idleAnchor;
      return;
    }
    if (!anchor || dHypot(at.x - anchor.x, at.z - anchor.z) > cfg.moveM) {
      s.idleAnchor = { x: at.x, z: at.z, tick };
      return;
    }
    if (tick - anchor.tick < ticks(cfg.afterS) || (s.idleCallAt !== undefined && tick - s.idleCallAt < ticks(cfg.everyS))) return;
    // Already found: no more callers while infected are on her (a growing pile behind them could not reach her anyway).
    if (this.infectedNear(at, cfg.busyM) >= cfg.count) return;
    if ((s.idleCalled ?? 0) >= cfg.maxSpawned) return;
    s.idleCallAt = tick;
    s.idleCalled = (s.idleCalled ?? 0) + this.callSearchers(at, cfg.count);
  }
  /** Living infected within `m` metres of the courier. */
  private infectedNear(at: Point, m: number): number {
    return this.s.infectedIds.filter(id => {
      const e = this.entity(id);
      return !!e?.infected && e.health.current > 0 && dHypot(e.transform.x - at.x, e.transform.z - at.z) <= m;
    }).length;
  }
  /**
   * L5-05 (PO: "I can just walk, pick up the survivors and walk away"): once Mia is found, the streets keep finding a courier
   * who keeps moving too. Every `everyS` a small pack of searchers comes for her from off screen, unless a pack is already on her.
   */
  private searchCall(): void {
    const s = this.s,
      courier = this.entity(1),
      cfg = l5.searchCall,
      tick = this.world.tick;
    if (!courier || courier.health.current <= 0 || s.phase !== 'search') return;
    const mia = s.survivors.find(r => r.key === l5.firstRescue.route[0]);
    if (!mia || mia.status === 'hidden' || mia.foundAt === undefined) return;
    if (tick - Math.max(mia.foundAt, s.searchCallAt ?? -Infinity) < ticks(cfg.everyS)) return;
    if ((s.searchCalled ?? 0) >= cfg.maxSpawned) return;
    s.searchCallAt = tick;
    if (this.infectedNear(courier.transform, cfg.busyM) >= cfg.count) return;
    s.searchCalled = (s.searchCalled ?? 0) + this.callSearchers(courier.transform, Math.min(cfg.count, cfg.maxSpawned - (s.searchCalled ?? 0)));
  }
  /** Fresh searchers emerge off screen 18–26 m away on her reachable streets and pursue the courier; returns how many came. */
  private callSearchers(at: { x: number; y: number; z: number }, count: number): number {
    const ai = this.world.systems.infected!,
      cfg = l5.idleCall,
      s = this.s;
    let called = 0;
    // Fresh searchers emerge off screen nearby; the street population on the route stays where it is.
    const reachable = ai.nav.reachableFrom(ai.nav.startCell(at, 0.45)),
      points: Point[] = [];
    for (let k = 0; k < 24; k++)
      for (const r of [cfg.spawnM[0], (cfg.spawnM[0] + cfg.spawnM[1]) / 2, cfg.spawnM[1]]) {
        const a = (k / 24) * Math.PI * 2,
          p = { x: at.x + dCos(a) * r, z: at.z + dSin(a) * r };
        if (!ai.nav.clear(p.x, p.z, 0.45) || !reachable[ai.nav.startCell(p, 0.45)] || ai.director.inFrame({ ...p, y: at.y }, 1, true))
          continue;
        if (points.some(q => dist(q, p) < 3)) continue;
        points.push(p);
      }
    for (const p of points.sort((a, b) => dist(a, at) - dist(b, at)).slice(0, count)) {
      if (!ai.population.admits(1, 'reserved')) break;
      const id = ai.spawn('infected.runner', snapToClear(this.world.systems.infected!.nav, p, 0.45)),
        e = this.entity(id);
      if (!e?.infected) continue;
      s.infectedIds.push(id);
      called++;
      ai.pursueTarget(id, 1);
    }
    return called;
  }
  /** Cheat/test completion of the search: everyone steps out at once. */
  private findAll(): void {
    for (const r of this.s.survivors) if (r.status === 'hidden') this.find(r);
    this.checkAccounted();
  }
  private find(r: L5State['survivors'][number]): void {
    const { world } = this.mission,
      s = this.s,
      tick = world.tick,
      e = this.entity(r.id);
    if (!e?.civilian?.survivor || r.status !== 'hidden') return;
    const out = snapToClear(this.world.systems.infected!.nav, this.anchor(`l5-ring-${r.key}`), 0.4),
      c = e.civilian,
      sv = c.survivor!;
    Object.assign(e.transform, out);
    e.hidden = false;
    world.solids.admit(e, 'l5.survivor.reveal');
    c.pauseUntil = 0;
    c.path.length = 0;
    c.goal = -1;
    c.schedule = this.hiddenSchedule(out);
    c.scheduleStep = 0;
    c.activityUntil = 0;
    sv.mode = 'follow';
    sv.slot = s.found;
    sv.foundAt = tick;
    sv.waitAt = tick + ticks(l5.follow.waitEveryS);
    r.status = 'following';
    r.foundAt = tick;
    r.hold = 0;
    s.found++;
    world.events.emit({ type: 'l5.found', tick, key: r.key, id: r.id, count: s.found });
    this.mission.radio(`L5.found.${r.key}`);
    this.mission.requestCheckpoint(`survivor-${s.found}`);
    this.checkAccounted();
  }
  /** Found, dead or turned: all five accounted for, the Metro station is the destination. */
  private checkAccounted(): void {
    const { world } = this.mission,
      s = this.s;
    if (s.accountedAt || s.survivors.some(r => r.status === 'hidden')) return;
    s.accountedAt = world.tick;
    s.phase = 'metro';
    if (!this.mission.state.states.searching) this.mission.setState('searching', true);
    if (!this.mission.state.states.accounted) this.mission.setState('accounted', true);
    // The lookout behind the half-open shutter waves a flashlight.
    const look = this.entity(s.lookoutId);
    if (look) {
      look.hidden = false;
      this.world.spatial.set(look.id, look.transform.x, look.transform.z);
      if (look.civilian) look.civilian.story = { clip: 'npc-wave-in', start: world.tick };
    }
    world.events.emit({ type: 'l5.accounted', tick: world.tick });
  }
  private following(sheltered = false): { r: L5State['survivors'][number]; e: EntitySnapshot }[] {
    const out: { r: L5State['survivors'][number]; e: EntitySnapshot }[] = [];
    for (const r of this.s.survivors)
      if (r.status === 'following' || (sheltered && r.status === 'sheltered')) {
        const e = this.entity(r.id);
        if (e) out.push({ r, e });
      }
    return out;
  }
  /** A found survivor is lost when bitten (turns in about 3 s: same entity, same look) or killed. */
  private losses(): void {
    const { world } = this.mission,
      s = this.s,
      tick = world.tick;
    for (const r of s.survivors) {
      if (r.status !== 'following' && r.status !== 'hidden' && r.status !== 'sheltered') continue;
      const e = this.entity(r.id),
        c = e?.civilian;
      const turned =
        !!e &&
        (!!e.infection || !!e.infected || c?.state === 'bitten' || c?.state === 'down' || c?.state === 'rising' || c?.state === 'infected');
      const dead = !e || e.health.current <= 0 || c?.state === 'finished';
      if (!turned && !dead) continue;
      r.status = turned && !dead ? 'turned' : 'dead';
      r.lostAt = tick;
      if (e) this.alarm(e, 'lost');
      if (c?.survivor) c.survivor.mode = 'hidden';
      world.events.emit({ type: 'l5.lost', tick, key: r.key, id: r.id, cause: r.status });
    }
  }
  /** Slots: the live followers renumber 0..n-1 in the order they were found, so the group closes up when one is lost. */
  private chain(): void {
    let slot = 0;
    for (const { e } of this.following().sort((a, b) => a.r.foundAt - b.r.foundAt)) e.civilian!.survivor!.slot = slot++;
  }
  private cues(): void {
    const { world } = this.mission,
      s = this.s,
      tick = world.tick,
      player = world.entities.get(1)!;
    if (player.health.current <= 0 || (s.phase !== 'search' && s.phase !== 'metro')) return;
    for (const r of s.survivors) {
      if (r.status !== 'hidden') continue;
      const def = l5Survivors.find(d => d.key === r.key)!,
        ring = this.anchor(`l5-ring-${r.key}`);
      const d = dist(player.transform, ring);
      // Sign of life: audible (position + subtitle) within 25 m, never beyond.
      if (d <= l5.survivors.cueRangeM && tick >= r.cueAt) {
        r.cueAt = tick + ticks(l5.survivors.cueEveryS);
        s.cue = { key: r.key, x: ring.x, z: ring.z, until: tick + ticks(l5.survivors.pingS), text: dialogue[def.cue.id] };
        world.events.emit({
          type: 'l5.cue',
          tick,
          key: r.key,
          position: { x: ring.x, z: ring.z },
          text: dialogue[def.cue.id],
          distance: d,
        });
      }
      // Standing next to the spot for 1.0 s (or pressing E there) brings them out.
      if (dist(player.transform, ring) <= l5.survivors.reachM) {
        r.hold++;
        if (r.hold >= ticks(l5.survivors.interactS) || (world.inputFrame.interact && r.hold >= 6)) this.find(r);
      } else r.hold = 0;
    }
    if (s.cue && tick >= s.cue.until) s.cue = null;
  }
  /** Entry is across the shutter plane, never merely proximity to the street marker. */
  insideStation(p: Point, margin = 0): boolean {
    const door = this.anchor('l5-metro-shutter');
    return Math.abs(p.x - door.x) <= 1.0 + margin && p.z < door.z - 0.65 + margin && p.z > door.z - 5 - margin;
  }
  /** Followers that count as in for the shutter (the same test `metro()` closes on). */
  private sheltering(e: EntitySnapshot): boolean {
    return this.insideStation(e.transform) && e.transform.z < this.anchor('l5-metro-shutter').z - 1;
  }
  /** HUD suffix for the Metro leg: what the shutter is still waiting for (P0 10-20: the PO could not tell what ends the level). */
  metroStatus(): string | null {
    const s = this.s;
    if (s.shutterAt) return s.doneAt ? null : 'Everyone is in · shutter closing';
    if (s.phase !== 'metro') return null;
    const group = this.following(),
      inside = group.filter(({ e }) => this.sheltering(e)).length;
    if (!s.metroAt) return group.length ? `Survivors in ${inside}/${group.length}` : 'Go down the stairs';
    // l5-finale: no countdown ("Stay on the stairs · 3 s" read as an order to wait for nothing); the group is the wait.
    if (inside < group.length) return `Wait for the survivors · ${inside}/${group.length} in`;
    for (const e of this.world.entities.iterate())
      if (e.companion && !e.hidden && e.health.current > 0 && !this.insideStation(e.transform)) return 'Waiting for the corgi';
    return `Survivors in ${inside}/${group.length}`;
  }
  /** Once the player enters, guide every living follower through the narrow opening. */
  ingress(e: EntitySnapshot): Point | null {
    if (!this.s.metroAt || (this.s.phase !== 'metro' && this.s.phase !== 'shelter')) return null;
    const door = this.anchor('l5-metro-shutter');
    // Queue opposite the courier, including when they stand on the visible left-hand ring.
    // Fill from the back in arrival order: a late straggler must not pass through
    // followers already standing inside the narrow ingress.
    const ordered = this.following(true).sort((a, b) => a.e.transform.z - b.e.transform.z || a.e.id - b.e.id);
    const slot = Math.max(
      0,
      ordered.findIndex(f => f.e.id === e.id),
    );
    // Leave the other lane wide enough for the corgi's 0.88 m footprint,
    // including the follower's 0.15 m arrival tolerance.
    const side = this.world.entities.get(1)!.transform.x < door.x - 0.1 ? 0.45 : -0.45;
    // Route to the actual queue position. The grid already rounds the entrance
    // corner; a second X-dependent side-step goal fought that route and could
    // repeatedly send a straggler back across the same threshold.
    // Spread the five silhouettes along the existing clearance and stagger
    // shoulders within this lane; the opposite lane stays open for the corgi.
    // Rearmost centre remains 0.73 m from the wall, frontmost 1.1 m past the leaf.
    const stagger = (slot % 2 ? -0.15 : 0.15) * Math.sign(side);
    return { x: door.x + side + stagger, z: door.z - 3.9 + slot * 0.7 };
  }
  private metro(): void {
    const { world } = this.mission,
      s = this.s,
      tick = world.tick,
      player = world.entities.get(1)!;
    if (s.phase !== 'metro' || s.shutterAt) return;
    // A small exit margin: a follower's nudge at the line must not restart the arrival (and its camera) every few ticks.
    if (player.health.current <= 0 || !this.insideStation(player.transform, s.metroAt ? 0.45 : 0)) {
      s.metroAt = 0;
      return;
    }
    if (!s.metroAt) {
      s.metroAt = tick;
      this.mission.setState('at-metro', true);
    }
    // Keep the long body along the shaft; the final contact transaction validates this turn.
    for (const e of world.entities.iterate()) if (e.companion && !e.companion.following) e.transform.yaw = Math.PI / 2;
    // Ten seconds is a regroup grace, never permission to abandon living people outside.
    if (tick >= s.metroAt + ticks(l5.metro.waitS)) {
      for (const { e } of this.following()) if (!this.insideStation(e.transform)) e.civilian!.survivor!.mode = 'follow';
    }
    // Leave room for the final contact pass to settle the crowd behind the closed leaf (followers 1 m past the leaf).
    if (
      tick >= s.metroAt + ticks(l5.metro.occupantViewS) &&
      this.insideStation(player.transform) &&
      this.following().every(({ e }) => this.sheltering(e))
    )
      this.shutter();
  }
  private shutter(): void {
    const { world } = this.mission,
      s = this.s,
      tick = world.tick;
    const door = this.anchor('l5-metro-shutter');
    if (s.shutterAt) return;
    this.sweepIntruders();
    if (!world.systems.npcs!.companion.insideBeforeClosing(door, { x: door.x, z: door.z - 2 })) return;
    s.shutterAt = tick;
    s.phase = 'shelter';
    this.sealEntrance();
    for (const { r } of this.following()) r.status = 'sheltered';
    s.deadAtMetro = s.survivors.filter(r => r.status === 'dead' || r.status === 'turned').length;
    this.mission.radio('L5.shutter');
    world.events.emit({ type: 'l5.shutter', tick });
  }
  /** The descending shutter already blocks infected; sweep any intruder back onto the street. */
  private sweepIntruders(): void {
    const door = this.anchor('l5-metro-shutter');
    for (const e of this.world.systems.infected!.active) {
      const radius = e.combat?.radius ?? 0.4;
      if (Math.abs(e.transform.x - door.x) > door.radius + radius || e.transform.z < door.z - 5 || e.transform.z > door.z + 0.2 + radius)
        continue;
      this.world.systems.infected!.cancelSpecial(e.id);
      e.transform.z = door.z + 0.2 + radius + 0.05;
      e.infected!.path.length = 0;
      e.infected!.goal = -1;
      e.combat!.attacking = false;
      if (e.locomotion) {
        e.locomotion.vx = e.locomotion.vz = e.locomotion.ax = e.locomotion.az = 0;
      }
      this.world.spatial.set(e.id, e.transform.x, e.transform.z);
    }
  }
  private sealEntrance(): void {
    this.sweepIntruders();
    this.shutterNavigation(true);
  }
  /** Cheat/test completion of the last step: everybody who still follows is carried in, the shutter closes now. */
  private forceShelter(): void {
    const s = this.s;
    if (s.doneAt) return;
    if (!s.shutterAt) {
      this.sealEntrance();
      s.shutterAt = this.world.tick;
      s.phase = 'shelter';
      for (const { r } of this.following()) r.status = 'sheltered';
      s.deadAtMetro = s.survivors.filter(r => r.status === 'dead' || r.status === 'turned').length;
      this.mission.radio('L5.shutter');
      this.world.events.emit({ type: 'l5.shutter', tick: this.world.tick });
    }
    this.done();
  }
  private done(): void {
    const s = this.s;
    if (s.doneAt) return;
    s.doneAt = this.world.tick;
    s.phase = 'done';
    if (!this.mission.state.states.sheltered) this.mission.setState('sheltered', true);
    this.world.events.emit({ type: 'l5.sheltered', tick: this.world.tick });
  }
  /** Sunset gloom: falls monotonically with the time since the exit and with the share of the story told, to half the sun at the station. */
  private gloom(): void {
    const s = this.s,
      tick = this.world.tick;
    if (!s.emergedAt) return;
    const accounted = s.survivors.filter(r => r.status !== 'hidden').length;
    const share = (accounted + (s.accountedAt ? 1 : 0) + (s.shutterAt ? 1 : 0)) / (l5.survivors.count + 2);
    const p = Math.min(1, Math.max((tick - s.emergedAt) / ticks(l5.gloom.rampS), share));
    this.lowest = Math.min(this.lowest, 1 - (1 - l5.gloom.endFactor) * p);
    s.gloom = Math.min(s.gloom, this.lowest);
  }
  private gunshot(at: Point, radius: number): void {
    const s = this.mission.state.l5,
      world = this.world;
    if (!s || !world.systems.infected) return;
    emitGunfire(world, s.lastShot, 1, at, { idBase: gunfireEventBase, radius, minGapS: 0.5, holdS: 6, slot: 0 });
  }

  // ---------------------------------------------------------------------------------------------------------- tick
  update(): void {
    const { world, state } = this.mission,
      s = state.l5;
    if (!s || !world.systems.infected) return;
    const tick = world.tick;
    if (s.phase === 'search' && !s.searchRunnerId && tick >= s.startAt + ticks(l5SearchRunner.delayS)) this.spawnSearchRunner();
    if (s.phase === 'search' || s.phase === 'emerged') this.idleCall();
    this.searchCall();
    if (s.phase === 'cellar' && state.steps.emerge.status === 'completed') this.emerge();
    if (s.phase === 'emerged' && tick >= s.emergedAt + ticks(l5.emerge.objectiveAfterS)) this.startSearch();
    // No marker ever points at a survivor (or at the search area): only the cellar brace and the Metro entrance are marked.
    if (state.marker === 'l5-plaza') this.mission.setMarker(null);
    if (s.phase !== 'cellar') {
      this.losses();
      this.chain();
      this.cues();
      this.checkAccounted();
      this.metro();
      s.infectedMax = Math.max(s.infectedMax, world.systems.infected.population.living);
      if (s.shutterAt && tick >= s.shutterAt + 120 && this.mission.state.gates['l5-metro-shutter']) {
        this.mission.setGate('l5-metro-shutter', false);
        this.shutterNavigation(true);
      }
      if (s.shutterAt && !s.doneAt && !this.mission.state.gates['l5-metro-shutter'] && tick >= s.shutterAt + ticks(3)) this.done();
    }
    this.gloom();
  }
  /** Cheat/test path (`completeObjective` in a gap without an active objective): the objective appears now. */
  advance(): boolean {
    const s = this.mission.state.l5;
    if (!s) return false;
    if (s.phase === 'emerged') {
      this.startSearch();
      return true;
    }
    return false;
  }
  /** The result: survivors that reached the station alive (keys, carried into L6) and their count as `rescued`. */
  result(): { survivors: string[]; stationOccupants: EntitySnapshot[]; rescuedSurvivors: EntitySnapshot[] } {
    // A bite/turn can land during the closing animation, after the entry roster was
    // marked sheltered. Reconcile the real people before committing the L6 save.
    this.losses();
    const s = this.mission.state.l5,
      keys = s ? s.survivors.filter(r => r.status === 'sheltered').map(r => r.key) : [];
    this.mission.state.stats.rescued = keys.length;
    return {
      survivors: keys,
      rescuedSurvivors: s ? s.survivors.filter(r => r.status === 'sheltered').map(r => structuredClone(this.entity(r.id)!)) : [],
      stationOccupants: s ? s.stationIds.map(id => structuredClone(this.entity(id)!)) : [],
    };
  }
  /** Checkpoint restore: shift the timeline. Entities (survivors, infected, corpses, pickups) come back from the snapshot. */
  /** Scattered fixed starts capped at the authored number. */
  worldFlags(): LevelWorldFlags {
    return { population: { levelCap: l5.infected.cap, strict: true } };
  }
  restore(): void {
    const s = this.mission.state.l5;
    if (!s) return;
    this.shutterNavigation(!!s.shutterAt || !this.mission.state.gates['l5-metro-shutter']);
    delete s.idleAnchor;
    s.gloom = Math.min(s.gloom, this.lowest);
    this.outbreak()?.humans.invalidate();
  }
}

/** Test-only seam: the same LevelFiveAftermath typed with its private members exposed, so tests can drive them directly.
 * Production code must not import it (eslint: `testInternals` imports are allowed in tests/ only). */
export const testInternals = (target: LevelFiveAftermath) => target as unknown as { findAll: LevelFiveAftermath['findAll'] };
