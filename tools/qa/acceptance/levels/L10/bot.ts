import { l10PursuitOf } from '../../../../../src/levels/L10/services';
/** Owns the level's QA input policy, built from the shared walker and combat helpers. */
import type { BotFactory } from '../botContract';
import { emptyInput, type InputFrame } from '../../../../../src/core/InputFrame';
import { coverBlocksSight } from '../../../../../src/sim/targeting/concealment';
import { cure } from '../../../../../src/levels/L10/district';
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../../../src/sim/world/types';
import { Walker } from '../../../../../src/sim/bot/Walker';
import { isMega } from '../../../../../src/data/megaPresentation';
import { finale as arena } from '../../../../../src/levels/L10/data/finale';
import { cureCorgiToy, cureEscapeGaps } from '../../../../../src/levels/L10/data/story';
import { cureWeaponPickups } from '../../../../../src/levels/L10/encounters';
import { l10EncountersOf } from '../../../../../src/levels/L10/services';
import { dHypot, dAtan2, dCos, dSin } from '../../../../../src/core/deterministicMath';

/** The existing L10 sim policy, available to browser diagnostics through bot.start. */
export class LevelTenBot {
  private readonly walker = new Walker(() => this.w.systems.missions?.def.anchors['cure-console']);
  // Ordinary exploration inputs: visit the six placed finds and the escape gaps,
  // taking the field crossings instead of every ninety-degree road bend.
  // The machete is the crash-site find on the river-exit leg, so
  // it is the first detour after the start; the barn stop is gone with the barn pickup.
  private readonly route = [
    ...cure.regions[0].route.slice(0, 1),
    cure.anchors['crash-machete'],
    ...cure.regions[0].route.slice(1, 4),
    cure.anchors['farmhouse-rifle'],
    [1042, 80],
    cure.anchors['shed-molotov'],
    cure.anchors['workshop-nailgun'],
    cure.anchors['cure-military'],
    cure.anchors['guard-tower-rifle'],
    cure.anchors['r4-r5-seam'],
    cure.anchors['cure-research-entry'],
    cure.anchors['cure-terminal'],
    cure.anchors['cure-canister'],
    cure.anchors['cure-research'],
    cure.anchors['cure-corridor'],
    // Approach the first roadblock along its open west lane. A direct diagonal
    // from the cure corridor clips the clinic annex at x≈3000,z≈65 and stalls
    // the long-wheelbase motorbike at its southwest corner.
    [2920, 95],
    [2980, 95],
    [3010, 95],
    [3076, 95],
    [3190, 95],
    [3260, 95],
    [cureEscapeGaps[2].x, cureEscapeGaps[2].z],
    [3370, 95],
    [3374, 95],
    [3370, 74],
    [3382, 74],
    [3406, 74],
    [3406, 95],
    [3502, 95],
    [3577, -25],
    cure.anchors['cure-complex'],
    ...cure.regions[6].route.slice(5),
  ];
  private waypoint = 0;
  private clearStairsUntil = 0;
  private coolingGun = false;
  private gateWait = 0;
  private gateWaitAt = -1;
  private lastPosition?: { x: number; z: number };
  private readonly startTick: number;
  finished = false;
  constructor(
    private readonly w: SimWorld,
    readonly profile = 'complete',
  ) {
    this.startTick = w.tick;
    if (profile === 'optional-toy')
      this.route.splice(this.route.indexOf(cure.anchors['shed-molotov']), 0, [cureCorgiToy.x, cureCorgiToy.z]);
  }
  sample(): InputFrame {
    const w = this.w,
      mission = w.systems.missions!,
      player = w.entities.get(1)!,
      f = emptyInput();
    this.finished = mission.state.phase === 'result' || mission.state.phase === 'progression';
    const active = mission.def.steps.find(s => mission.state.steps[s.id].status === 'active');
    if (this.finished || this.profile === 'idle' || !active || player.health.current <= 0 || mission.state.phase === 'retry') return f;
    const tick = w.tick - this.startTick,
      p = player.transform;
    // A roadblock retry can restore the bike south or west of its last position.
    // Rejoin the marked road instead of steering through the clinic annex.
    if (this.lastPosition && this.lastPosition.x > 3300 && p.x >= 3000 && p.x < 3150 && p.x < this.lastPosition.x - 100) this.rejoinRoad(p);
    this.lastPosition = { x: p.x, z: p.z };
    if (['install', 'hold', 'mega', 'release', 'epilogue', 'credits'].includes(active.id)) this.waypoint = this.route.length;
    const finale = active.id === 'hold' || active.id === 'mega';
    const anchor = mission.def.anchors[active.id === 'mega' ? 'cure-console' : active.anchor];
    const distance = (a: { x: number; z: number }) => dHypot(a.x - p.x, a.z - p.z);
    if (this.profile === 'threat-passive' && finale) return this.activateAssault(f, p);
    const released = !!mission.state.states['cure-released'];
    // G-10: story finds are taken on approach at <=1.5 m, inside the 2 m route tolerance, so a
    // weapon waypoint is passed only once its find is in the rack (or the bot stood on it).
    const pendingFind = (point: readonly number[]) => this.pendingFind(point, player);
    while (this.waypoint < this.route.length) {
      const point = this.route[this.waypoint],
        toy = point[0] === cureCorgiToy.x && point[1] === cureCorgiToy.z,
        find = pendingFind(point);
      if (distance(find ?? { x: point[0], z: point[1] }) >= (toy ? 1.2 : find ? 0.8 : 2)) break;
      this.waypoint++;
    }
    let goal = anchor;
    // Once the boss reaches the apron, follow its private pursuit anchor
    // around console cover. Waiting at the console cannot acquire a boss on
    // its far side; distant pursuit still stays anchored to the arena.
    const bossMarker = mission.def.anchors['cure-mega'];
    if (active.id === 'mega' && bossMarker && dHypot(bossMarker.x - anchor.x, bossMarker.z - anchor.z) <= arena.holdRadius)
      goal = bossMarker;
    if (!released && !finale && this.waypoint < this.route.length && this.route[this.waypoint][0] < anchor.x - 2) {
      const find = pendingFind(this.route[this.waypoint]);
      goal = find ? { ...find, radius: 0.5 } : { x: this.route[this.waypoint][0], z: this.route[this.waypoint][1], radius: 2 };
    }
    if (released) goal = { x: anchor.x + (tick % 600 < 300 ? 12 : -12), z: anchor.z, radius: 1 };
    f.move = this.walker.step(w, goal, 0.8, `${active.id}-${this.waypoint}`, active.id === 'release') ?? f.move;
    f.interact = !released && tick % 60 < 45 && distance(anchor) <= anchor.radius;
    // Bots share the documented camera + 5 m perception contract. A 30 m
    // omnidirectional scan shot unseen arrivals before they could enter view,
    // making the native route incomparable to real-input play.
    const threats = this.visibleThreats(p);
    const bike = w.systems.vehicles?.bicycle,
      bikeEntity = bike?.entity;
    let roadblockFight = false;
    // A player gets off the motorbike for the console fight: riding only allows the handgun,
    // which cannot hurt the Mega. Dismount once the install/hold/Mega/release steps begin.
    if (bike?.riding && ['install', 'hold', 'mega', 'release'].includes(active.id)) {
      f.interact = tick % 30 === 0;
      return f;
    }
    if (bike && bikeEntity?.bicycle?.motorbike && p.x >= 2780 && p.x < 3750 && !finale) {
      const run = this.motorbikeRun(f, bike, threats, tick);
      roadblockFight = run.roadblockFight;
      if (run.done) return f;
    }
    // A visible dog pounce has a short, committed windup. Face and hit that
    // dog while the ground telegraph is live instead of continuing to shoot
    // whichever ordinary infected happens to be a fraction closer.
    const pouncingDog = threats.find(e => e.archetype === 'infected.dog' && e.infected?.state === 'attack' && e.infected.until > w.tick);
    const gun = w.systems.mountedGun;
    const approachGun = active.id === 'hold' && mission.state.states['charge-active'] && gun && w.tick >= this.clearStairsUntil;
    if (approachGun && this.approachGun(f, gun!, threats, pouncingDog, tick)) return f;
    if (active.id !== 'hold' && gun?.mounted) {
      f.interact = true;
      return f;
    }
    // Clear an attacker in melee reach before focusing the finale Mega. An
    // uninterrupted boss target leaves the courier surrounded on the stairs.
    const closeAttacker = active.id === 'mega' ? threats.find(e => !isMega(e) && distance(e.transform) < 8) : undefined;
    const downedRoadblockThreat = roadblockFight
      ? w.systems.infected!.active.find(
          e =>
            e.health.current <= 0 &&
            (e.infected?.recoverAt ?? -1) >= 0 &&
            distance(e.transform) < 28 &&
            w.systems.infected!.director.inPlayerView(e.transform, 30, 1, 5) &&
            w.systems.infected!.nav.visible(p, e.transform, 0),
        )
      : undefined;
    const rack = player.weapons!.RIGHT.rack,
      target =
        pouncingDog ??
        closeAttacker ??
        (roadblockFight ? (threats.find(e => !isMega(e)) ?? downedRoadblockThreat) : undefined) ??
        (active.id === 'mega' ? (threats.find(isMega) ?? threats[0]) : threats[0]);
    // The console respawn (cure-disperse-ready) stands at y≈1.0 on its plinth; only the gun deck/ramp is above 1.5 m.
    if (['mega', 'release'].includes(active.id) && p.y > 1.5) this.descendRamp(f, p);

    const { side, index, weapon } = this.chooseWeapon(target, {
      p,
      rack,
      roadblockFight,
      finale,
      pouncingDog,
      riding: !!(bike?.riding && bikeEntity?.bicycle?.motorbike),
    });
    if (
      !released &&
      target &&
      this.profile !== 'evade-only' &&
      weapon &&
      (weapon !== 'weapon.fire-axe' || distance(target.transform) < 2.5)
    )
      this.aimAndKite(f, target, { side, index, finale, anchor, approachGun: !!approachGun, gunMounted: !!gun?.mounted });
    // Walk out of visible ground fire while fighting or returning to the bike.
    if (!bike?.riding && p.x >= 2780 && p.x < 3750 && !finale) this.leaveFire(f, p);
    if (this.profile === 'newbie') {
      f.move.x *= 0.8;
      f.move.z *= 0.8;
    }
    return f;
  }
  /** The motorbike leg between the corridor and the complex: roadblocks are fought on foot (dismount, fight, remount). */
  private motorbikeRun(
    f: InputFrame,
    bike: NonNullable<SimWorld['systems']['vehicles']>['bicycle'],
    threats: EntitySnapshot[],
    tick: number,
  ): { roadblockFight: boolean; done: boolean } {
    const w = this.w,
      p = w.entities.get(1)!.transform,
      bikeEntity = bike.entity!;
    const distance = (a: { x: number; z: number }) => dHypot(a.x - p.x, a.z - p.z);
    let roadblockFight = false;
    const gates = Object.entries(l10EncountersOf(w)?.state.roadblockGates ?? {})
      .map(([group, id]) => ({ group, entity: w.entities.get(id) }))
      .filter(g => !!g.entity?.interactable)
      .sort((a, b) => Math.abs(a.entity!.transform.x - p.x) - Math.abs(b.entity!.transform.x - p.x));
    const closedGate = gates.find(g => !g.entity!.interactable!.open && Math.abs(p.x - g.entity!.transform.x) < 24);
    roadblockFight = !!closedGate;
    // Each physical roadblock is a mounted approach followed by an on-foot
    // fight. E dismounts the rider; the device stays disabled until its
    // admitted cohort is cleared, so this press cannot toggle the barrier.
    if (bike.riding && closedGate && Math.abs(p.x - closedGate.entity!.transform.x) < 6) {
      f.interact = true;
      return { roadblockFight, done: true };
    }
    const fightingThisGate = !!closedGate && !!l10EncountersOf(w)?.state.roadblockDismounted?.[closedGate.group];
    if (!bike.riding && closedGate && fightingThisGate) {
      const side = Math.floor(tick / 180) % 2 ? -10 : 10;
      // A cohort member that hangs back (the nurse) beyond the 30 m scan keeps the barrier shut; a player walks up to it.
      // Only after 15 s with nothing within 25 m: the normal gate fight is unchanged.
      this.gateWait =
        this.gateWaitAt === tick - 1 &&
        !w.systems.infected!.active.some(e => e.health.current > 0 && !e.hidden && distance(e.transform) < 25)
          ? this.gateWait + 1
          : 0;
      this.gateWaitAt = tick;
      const straggler =
        this.gateWait < 900
          ? undefined
          : w.systems
              .infected!.active.filter(
                e =>
                  e.health.current > 0 &&
                  !e.hidden &&
                  !e.emerging &&
                  e.infected?.encounterRegion &&
                  e.transform.x < closedGate.entity!.transform.x &&
                  closedGate.entity!.transform.x - e.transform.x < 60 &&
                  distance(e.transform) < 60 &&
                  w.systems.infected!.nav.visible(p, e.transform, 0.35),
              )
              .sort((m, n) => distance(m.transform) - distance(n.transform))[0];
      const approach =
        straggler && distance(straggler.transform) >= 20
          ? { x: straggler.transform.x, z: straggler.transform.z, radius: 8 }
          : { x: closedGate.entity!.transform.x - 6, z: closedGate.entity!.transform.z + side, radius: 1.5 };
      f.move = this.walker.step(w, approach, 0.8, 'roadblock-fight') ?? f.move;
    } else if (!bike.riding && closedGate) {
      // If a prior knock-off happened between set pieces, recover the bike
      // before entering the next roadblock. Each barrier must start mounted.
      f.move =
        this.walker.step(
          w,
          bikeEntity.transform,
          this.profile === 'threat-passive' ? 0.5 : 1,
          'motorbike',
          this.profile === 'threat-passive',
        ) ?? f.move;
      f.interact = bike.canInteract() && tick % 30 === 0;
    }
    // Recover the same parked bike after a hard hit or a cleared roadblock.
    // Keep aiming and firing while walking back so the rider can create
    // space, then remount with the normal E interaction.
    else if (!closedGate && !bike.riding) {
      f.move =
        this.walker.step(
          w,
          bikeEntity.transform,
          this.profile === 'threat-passive' ? 0.5 : 1,
          'motorbike',
          this.profile === 'threat-passive',
        ) ?? f.move;
      f.interact = bike.canInteract() && tick % 30 === 0;
    }
    return { roadblockFight, done: false };
  }
  /** The hold: clear climbers off the gun deck, then walk to the stair foot and mount the gun (true ends the tick). */
  private approachGun(
    f: InputFrame,
    gun: NonNullable<SimWorld['systems']['mountedGun']>,
    threats: EntitySnapshot[],
    pouncingDog: EntitySnapshot | undefined,
    tick: number,
  ): boolean {
    const w = this.w,
      p = w.entities.get(1)!.transform;
    const distance = (a: { x: number; z: number }) => dHypot(a.x - p.x, a.z - p.z);
    if (gun.mounted && threats.some(e => e.transform.y > arena.gun.deckHeight && distance(e.transform) < 6)) {
      this.clearStairsUntil = w.tick + 240;
      f.interact = true;
      return true;
    }
    if (gun.mounted) {
      f.move = { x: 0, z: 0 };
      f.interact = false;
      const target = pouncingDog ?? threats[0];
      if (target) {
        const dx = target.transform.x - p.x,
          dz = target.transform.z - p.z,
          d = dHypot(dx, dz) || 1;
        f.aim = { x: dx / d, z: dz / d };
        f.aimSource = 'keyboard';
        if (gun.locked || gun.heat >= 0.92) this.coolingGun = true;
        if (gun.heat <= 0.35) this.coolingGun = false;
        f.right.held = !this.coolingGun;
      }
      return true;
    }
    const [footX, footZ] = cure.anchors['dispersal-stair-foot'];
    const foot = { x: footX, z: footZ };
    const pivot = gun.placement;
    if (p.y < arena.gun.deckHeight + 0.2) {
      // Walk onto the ramp after reaching its foot. Stopping here leaves
      // the courier below the gun; walking east while already raised sends
      // it back down the ramp before it can reach the deck.
      f.move =
        p.y > 0.9 || distance(foot) < 0.45
          ? { x: -1, z: Math.max(-1, Math.min(1, (foot.z - p.z) * 2)) }
          : (this.walker.step(w, foot, 0.25, 'gun-stair') ?? f.move);
    } else {
      const dx = pivot.x - p.x,
        dz = pivot.z - p.z,
        d = dHypot(dx, dz) || 1;
      f.move = { x: dx / d, z: dz / d };
    }
    f.interact = gun.canMount() && tick % 30 === 0;
    if (f.interact) return true;
    return false;
  }
  /** A roadblock retry can restore the bike behind its last position: rejoin the marked road at its nearest point. */
  private rejoinRoad(p: EntitySnapshot['transform']): void {
    let nearest = this.waypoint,
      best = Infinity;
    for (let i = 0; i < this.route.length; i++) {
      if (this.route[i][0] < (p.x < 3000 ? 2920 : 2980) || this.route[i][0] > 3260) continue;
      const d = dHypot(this.route[i][0] - p.x, this.route[i][1] - p.z);
      if (d < best) {
        best = d;
        nearest = i;
      }
    }
    this.waypoint = nearest;
  }
  /** Off the gun deck (or its ramp) down to the stair foot along the shipped stair anchors. */
  private descendRamp(f: InputFrame, p: EntitySnapshot['transform']): void {
    const w = this.w;
    // Interaction console is 2 m east of the assembly origin. Use the
    // shipped stair anchors, rather than translating them from that marker.
    const [topX, topZ] = cure.anchors['dispersal-stair-top'],
      [footX, footZ] = cure.anchors['dispersal-stair-foot'];
    const top = { x: topX, z: topZ },
      foot = { x: footX, z: footZ };
    // Once on the ramp, continue to its foot even after a lateral shove.
    // Asking the ground/deck grid for the top from mid-ramp can return a
    // zero move forever because neither grid owns that sloped support.
    if (p.x < top.x - 0.25 || (p.y >= arena.gun.deckHeight + 0.2 && Math.abs(p.z - top.z) > 0.25))
      f.move = this.walker.step(w, top, 0.2, 'descend-landing', true) ?? { x: 0, z: 0 };
    else {
      const dx = foot.x - p.x,
        dz = foot.z - p.z,
        d = dHypot(dx, dz) || 1;
      f.move = { x: dx / d, z: dz / d };
    }
  }
  /** The weapon for the target: the handgun on the motorbike, the shotgun for a pouncing dog, the flamethrower or rocket at
   * roadblocks, the travel weapon on the road, and at the finale the rocket at range, the shotgun close, else the MG. */
  private chooseWeapon(
    target: EntitySnapshot | undefined,
    c: {
      p: EntitySnapshot['transform'];
      rack: { id: string }[];
      roadblockFight: boolean;
      finale: boolean;
      pouncingDog: EntitySnapshot | undefined;
      riding: boolean;
    },
  ) {
    const w = this.w,
      player = w.entities.get(1)!;
    const { p, rack, roadblockFight, finale, pouncingDog, riding } = c;
    const distance = (a: { x: number; z: number }) => dHypot(a.x - p.x, a.z - p.z);
    // Moving targets need room for the rocket to arm before contact. Keep the
    // launcher for distant packs/Mega and the carried shotgun for close defence.
    // Prefer the long-range rifle to the quiet pinning tool while crossing open ground.
    const travelWeapon = [
      'weapon.army-mg',
      'weapon.assault-rifle',
      'weapon.hunting-rifle',
      'weapon.nail-gun',
      'weapon.machete',
      'weapon.fire-axe',
    ].find(id => rack.some(slot => slot.id === id));
    const targetDistance = target ? distance(target.transform) : 0;
    const mega = l10PursuitOf(w)?.entity();
    const rocket =
      target &&
      ((isMega(target) && targetDistance >= 18) || (roadblockFight && targetDistance >= 14)) &&
      (!mega || mega.health.current <= 0 || distance(mega.transform) >= 16) &&
      rack.some(slot => slot.id === 'weapon.rocket-launcher') &&
      w.systems.combat!.query.clearDistance(
        { ...p, y: p.y + 0.45 },
        { x: (target.transform.x - p.x) / targetDistance, z: (target.transform.z - p.z) / targetDistance },
        targetDistance,
      ) >= targetDistance;
    const wanted = riding
      ? 'weapon.handgun'
      : pouncingDog && distance(pouncingDog.transform) < 12 && rack.some(slot => slot.id === 'weapon.shotgun')
        ? 'weapon.shotgun'
        : roadblockFight && target && !isMega(target) && targetDistance < 8 && rack.some(slot => slot.id === 'weapon.flamethrower')
          ? 'weapon.flamethrower'
          : roadblockFight && rocket
            ? 'weapon.rocket-launcher'
            : !finale
              ? travelWeapon
              : rocket
                ? 'weapon.rocket-launcher'
                : targetDistance < 8
                  ? 'weapon.shotgun'
                  : 'weapon.army-mg';
    const handgunSide = riding
      ? (['LEFT', 'RIGHT'] as const).find(side => player.weapons![side].rack[player.weapons![side].index]?.id === 'weapon.handgun')
      : undefined;
    const side = handgunSide ?? 'RIGHT',
      selectedRack = player.weapons![side].rack;
    const choice = selectedRack.findIndex(slot => slot.id === wanted);
    const index = choice >= 0 ? choice : selectedRack.length - 1,
      weapon = selectedRack[index]?.id;
    return { side, index, weapon };
  }
  /** Walk out of visible ground fire while fighting or returning to the bike. */
  private leaveFire(f: InputFrame, p: EntitySnapshot['transform']): void {
    const w = this.w;
    const distance = (a: { x: number; z: number }) => dHypot(a.x - p.x, a.z - p.z);
    const fires = [...w.entities.iterate()].filter(
      e => e.hazard?.kind === 'fire' && w.tick < e.hazard.activeUntil && distance(e.transform) < e.hazard.radius + 1.5,
    );
    let dx = 0,
      dz = 0;
    for (const fire of fires) {
      const x = p.x - fire.transform.x,
        z = p.z - fire.transform.z,
        d = dHypot(x, z) || 1;
      dx += x / d;
      dz += z / d;
    }
    const d = dHypot(dx, dz);
    if (d > 0 && w.systems.infected!.nav.visible(p, { x: p.x + (dx / d) * 2, z: p.z + (dz / d) * 2 }, 0.35))
      f.move = { x: dx / d, z: dz / d };
  }
  /** Infected in the documented camera view (30 m plus the 5 m perception contract, corn blocks sight), nearest first. */
  private visibleThreats(p: EntitySnapshot['transform']): EntitySnapshot[] {
    const w = this.w;
    const distance = (a: { x: number; z: number }) => dHypot(a.x - p.x, a.z - p.z);
    return w.systems
      .infected!.active.filter(
        e =>
          e.health.current > 0 &&
          !e.hidden &&
          !e.emerging &&
          !e.infectionRise &&
          distance(e.transform) < 30 &&
          (isMega(e) || !coverBlocksSight(w, [p.x, p.z], [e.transform.x, e.transform.z])) &&
          w.systems.infected!.director.inPlayerView(e.transform, 30, 1, 5) &&
          (p.y > 2
            ? w.systems.combat!.query.visible({ ...p, y: p.y + 0.45 }, e.transform)
            : w.systems.infected!.nav.visible(p, e.transform, 0)),
      )
      .sort((a, b) => distance(a.transform) - distance(b.transform));
  }
  /** Aim and fire at the target; in the finale (once the console is active) kite around the console, backing off when close. */
  private aimAndKite(
    f: InputFrame,
    target: EntitySnapshot,
    c: {
      side: 'LEFT' | 'RIGHT';
      index: number;
      finale: boolean;
      anchor: { x: number; z: number };
      approachGun: boolean;
      gunMounted: boolean;
    },
  ): void {
    const w = this.w,
      mission = w.systems.missions!,
      p = w.entities.get(1)!.transform,
      active = mission.def.steps.find(s => mission.state.steps[s.id].status === 'active')!;
    const { side, index, finale, anchor, approachGun, gunMounted } = c;
    f.selectedSlot = { side, index };
    f.aimSource = 'keyboard';
    const dx = target.transform.x - p.x,
      dz = target.transform.z - p.z,
      d = dHypot(dx, dz) || 1;
    f.aim = { x: dx / d, z: dz / d };
    f.aimPoint = { x: target.transform.x, z: target.transform.z };
    (side === 'LEFT' ? f.left : f.right).held = true;
    // The hold objective starts with E on the console: walk to it before kiting the assault crowd, as the HUD tells a player.
    const activating = active.id === 'hold' && !mission.state.states['charge-active'];
    if (finale && !activating && d < 10 && p.y <= 0.9 && !gunMounted && !approachGun) {
      const angle = dAtan2(p.z - anchor.z, p.x - anchor.x) + Math.PI / 4;
      f.move = this.walker.step(w, { x: anchor.x + dCos(angle) * 18, z: anchor.z + dSin(angle) * 18 }, 1, 'dodge') ?? f.move;
      if (d < 8) {
        const away = { x: p.x - (dx / d) * 3, z: p.z - (dz / d) * 3 };
        if (dHypot(away.x - anchor.x, away.z - anchor.z) < arena.holdRadius - 1 && w.systems.infected!.nav.visible(p, away, 0.35))
          f.move = { x: -dx / d, z: -dz / d };
      }
    }
  }
  /** A story weapon find still to collect at this route point (its live pickup, or the anchor), else null. */
  private pendingFind(point: readonly number[], player: EntitySnapshot): { x: number; z: number } | null {
    const w = this.w;
    const owned = (id: string) =>
      [...(player.weapons?.LEFT.rack ?? []), ...(player.weapons?.RIGHT.rack ?? [])].some(slot => slot.id === id);
    const find = cureWeaponPickups.find(pickup => cure.anchors[pickup.anchor] === point);
    if (!find || owned(find.action)) return null;
    const live = [...w.entities.iterate()].find(
      e =>
        e.pickup &&
        'actionId' in e.pickup &&
        e.pickup.actionId === find.action &&
        dHypot(e.transform.x - point[0], e.transform.z - point[1]) < 4,
    );
    return live ? { x: live.transform.x, z: live.transform.z } : { x: point[0], z: point[1] };
  }
  /** The passive finale profile activates the native console with E, then stands through the assault. */
  private activateAssault(f: InputFrame, p: EntitySnapshot['transform']): InputFrame {
    const w = this.w,
      mission = w.systems.missions!;
    const distance = (a: { x: number; z: number }) => dHypot(a.x - p.x, a.z - p.z);
    // Activate the native console with E before standing through the assault.
    if (mission.state.states['charge-active']) return f;
    const console = mission.def.anchors['cure-console'];
    f.move = this.walker.step(w, console, 0.8, 'activate-assault') ?? f.move;
    f.interact = distance(console) <= console.radius;
    return f;
  }
}

/** Browser/debug factory for this level's supported policies. */
export const qaBot = { id: 'L10', create: ((world, policy) => new LevelTenBot(world, policy)) as BotFactory };
