import { routeAt, routeLength } from '../../core/polyline';
import type { Mission } from '../../sim/missions/Mission';
import type { L1State } from './state';
import type { EntitySnapshot } from '../../sim/world/types';
import type { CivilianProp } from '../../sim/npc/types';
import { doorLaneOf, doorRoute, findDoorway } from './doorRoute';
import { allyState } from '../../sim/npc/types';
import { civicAllies } from '../../data/allyRoster';
import { TICKS_PER_SECOND as TICKS } from '../../core/maths';
import { deriveStoryLock } from '../../sim/level/worldFlags';
import { dAtan2, dHypot } from '../../core/deterministicMath';
import { readingTicks, speechBubble } from '../../sim/missions/kit/speechBubble';

type BeatId = NonNullable<L1State['beat']>['id'];
/** One speech line per beat (PO UAT: short in-world bubbles, no cut-scenes). A recording of one is called `L1.<beat>`. */
export const storyLines: Record<string, string> = {
  'pickup.clerk': 'Morning! Cold-chain, handle with care.',
  'handover.tech': '…The sample. They have been waiting for this. Thanks. Don’t hang around.',
  'garage.courier': 'This’ll do.',
  'firestation.firefighter': 'Get in!',
  'firestation.caption': 'Delivery complete. Outbreak: not contained.',
};
/** PO: reading time per bubble, max(2.5 s, 1 s + 70 ms per character), in ticks. */
/** Beat timing in ticks (deterministic; all from the mission tick). */
/** Minimum courier-to-clerk distance at the hand-over (body radii 0.35 + 0.35 plus reach). */
const handoverGapM = 0.95;
const beat = { clerkWalkMs: 1.6, giveTicks: 54, contactTicks: 26, byeTicks: 40, garageTicks: 120, fireTriggerM: 14 };

/**
 * PO UAT story beats for L1 (in-engine, no hard cuts): the depot clerk hands over the parcel, the technician signs
 * for it and the courier grabs the bat off the garage rack. These three beats lock
 * player input for 2–5 s (any press skips), frames the camera (render reads `l1.beat`) and says one line. The beats
 * are mission state driven by the tick, so bots and checkpoints stay deterministic.
 */
export class L1Story {
  constructor(private readonly mission: Mission) {}
  private get l1(): L1State {
    return this.mission.state.l1!;
  }
  private anchor(name: string) {
    return this.mission.def.anchors[name];
  }
  private get world() {
    return this.mission.world;
  }

  /** The story holds the courier's input while a beat runs, until the pickup clerk turns to walk back in. */
  get locked(): boolean {
    const b = this.l1.beat;
    if (!b) return false;
    if (b.id !== 'pickup') return true;
    return this.world.tick - b.start < this.pickupTimes(b).back;
  }
  /** The pickup beat's clerk timeline (ticks since the beat started): walk out, give, wave, walk back. */
  private pickupTimes(b: NonNullable<L1State['beat']>) {
    const route = this.l1.clerkRoute ?? [
        { x: b.ax, z: b.az },
        { x: b.mx, z: b.mz },
      ],
      length = routeLength(route);
    const walk = Math.max(1, Math.round((length / beat.clerkWalkMs) * TICKS));
    const give = walk,
      bye = give + beat.giveTicks,
      back = bye + beat.byeTicks;
    return { route, length, walk, give, contact: give + beat.contactTicks, bye, back, gone: back + walk };
  }
  /** Starts a beat; the previous one (if any) is finished first. */
  start(id: BeatId, actor = 0, focus?: { x: number; z: number }): void {
    const l1 = this.l1,
      world = this.world,
      player = world.entities.get(1)!;
    if (l1.beatsDone?.includes(id)) return;
    if (l1.beat) this.finish();
    const f = focus ?? player.transform;
    l1.beat = {
      id,
      start: world.tick,
      until: world.tick + 5 * TICKS,
      actor,
      fx: (player.transform.x + f.x) / 2,
      fz: (player.transform.z + f.z) / 2,
      ax: f.x,
      az: f.z,
      mx: f.x,
      mz: f.z,
    };
    deriveStoryLock(world);
    // A pending routed movement command must not resume after the beat.
    world.controls.reset();
    world.systems.player?.locomotion.reset();
  }
  /** Speaker 0 is the narration caption. The bubble stays up for its reading time and the beat holds meanwhile. */
  say(id: number, key: string): void {
    const speaker = id || 1;
    const text = storyLines[key],
      tick = this.world.tick;
    const bubble = speechBubble(this.world, speaker, text, tick, tick + readingTicks(text), undefined, id);
    if (bubble) {
      this.l1.say = bubble.bubble;
      this.world.events.emit(bubble.event);
    }
  }
  /** True while the current bubble still needs reading time. */
  get reading(): boolean {
    const s = this.l1.say;
    return !!s && this.world.tick < s.until;
  }
  private finish(): void {
    const l1 = this.l1,
      b = l1.beat;
    if (!b) return;
    (l1.beatsDone ??= []).push(b.id);
    l1.beat = null;
    deriveStoryLock(this.world);
  }
  /** Gives control back while the beat's actor finishes walking off (camera returns to follow). */
  private release(): void {
    deriveStoryLock(this.world);
  }
  private pedestrian(at: { x: number; z: number }, model: string, role: string, tint: string, range = 0): number {
    const outbreak = this.world.systems.npcs?.civilians.outbreak;
    if (!outbreak) return 0;
    // Story actors appear from doorways/interiors that are off the walk grid: spawn on the nearest walkable cell, then place.
    const nav = this.world.systems.infected?.nav,
      p = this.world.entities.get(1)!.transform;
    let spot = { x: p.x, z: p.z };
    if (nav) {
      const cell = nav.nearestCell(at.x, at.z) >= 0 ? nav.nearestCell(at.x, at.z) : nav.nearestCell(p.x, p.z);
      if (cell >= 0) spot = { x: nav.x(cell), z: nav.z(cell) };
    }
    let id = 0;
    try {
      id = outbreak.spawnPedestrian(spot, { role, model, tint, tier: 'average' });
    } catch {
      return 0;
    }
    const e = this.world.entities.get(id)!,
      c = e.civilian!;
    c.ambient = false;
    c.pauseUntil = Number.MAX_SAFE_INTEGER;
    c.routine = 'staff';
    c.state = 'calm';
    Object.assign(e.transform, { x: at.x, z: at.z });
    this.world.spatial.set(id, at.x, at.z);
    this.world.solids.admit(e, 'l1.story.spawn', range, false);
    return id;
  }
  private place(e: EntitySnapshot, x: number, z: number, face: { x: number; z: number }): void {
    e.transform.x = x;
    e.transform.z = z;
    e.transform.yaw = -dAtan2(face.z - z, face.x - x);
    this.world.spatial.set(e.id, x, z);
    if (!e.hidden || e.pendingAdmission) this.world.solids.admit(e, 'l1.story.walk', 0, false);
  }
  private present(e: EntitySnapshot | undefined, clip: string, prop?: CivilianProp): void {
    if (!e?.civilian) return;
    if (e.civilian.story?.clip !== clip || e.civilian.story.prop !== prop)
      e.civilian.story = { clip, start: this.world.tick, ...(prop ? { prop } : {}) };
    e.civilian.state = 'calm';
    e.civilian.pauseUntil = Number.MAX_SAFE_INTEGER;
  }

  /** Beat 1: the clerk walks out of the depot door with the parcel, hands it over, waves and goes back in the same way. */
  pickup(): void {
    const world = this.world,
      player = world.entities.get(1)!,
      counter = this.anchor('parcel-counter');
    const nav = world.systems.infected?.nav,
      way = findDoorway(world, 'bld.courier-depot', counter);
    let route: { x: number; z: number }[];
    if (nav && way) {
      // PO 2026-10-08 "the woman walks through the walls instead of door": out through the door aperture, around the
      // apron props on the walk grid, to arm's length in front of the courier.
      const dx = way.door.x - player.transform.x,
        dz = way.door.z - player.transform.z,
        d = dHypot(dx, dz) || 1;
      route = doorRoute(nav, way, { x: player.transform.x + (dx / d) * 1.05, z: player.transform.z + (dz / d) * 1.05 });
      // PO 10-22 (clerk vanished at the hand-over): a courier hugging the shopfront is met at the apron edge, often closer
      // than arm's length. Meet her beside the door instead when that keeps the hand-over gap.
      const gap = (r: { x: number; z: number }[]) => {
        const m = r[r.length - 1];
        return dHypot(m.x - player.transform.x, m.z - player.transform.z);
      };
      // The corgi can be waiting in the chosen hand-over spot. Navigation alone
      // does not see that body; admission would hide the clerk for the whole beat.
      const clear = (r: typeof route) => {
        const m = r[r.length - 1];
        return world.solids.clear({ ...m, y: player.transform.y }, 0.35, player.id);
      };
      if (gap(route) < handoverGapM || !clear(route)) {
        // Closest to arm's length wins; a meeting point beyond reach (> 1.6 m) is no hand-over.
        let best: typeof route | null = null;
        for (const side of [1, -1]) {
          const beside = doorRoute(nav, way, {
              x: player.transform.x - way.out.z * side * 1.05,
              z: player.transform.z + way.out.x * side * 1.05,
            }),
            g = gap(beside);
          if (g >= handoverGapM && g <= 1.6 && clear(beside) && (!best || Math.abs(g - 1.05) < Math.abs(gap(best) - 1.05))) best = beside;
        }
        if (best) route = best;
      }
    } else {
      // No depot placement (synthetic worlds): the old straight walk from behind the counter.
      const dx = counter.x - player.transform.x,
        dz = counter.z - player.transform.z,
        d = dHypot(dx, dz) || 1;
      const behind = {
        x: player.transform.x + (dx / d) * Math.max(2.6, d + 1.4),
        z: player.transform.z + (dz / d) * Math.max(2.6, d + 1.4),
      };
      const mdx = player.transform.x - behind.x,
        mdz = player.transform.z - behind.z,
        md = dHypot(mdx, mdz) || 1;
      route = [behind, { x: player.transform.x - (mdx / md) * 1.05, z: player.transform.z - (mdz / md) * 1.05 }];
    }
    const home = route[0],
      meet = route[route.length - 1];
    const id = this.pedestrian(home, 'npc.depot-clerk', 'cashier', '#3f7f9a');
    this.l1.clerkId = id;
    this.l1.carrying = false;
    this.l1.clerkRoute = route;
    // The scripted walk and the locked courier must never hide each other: contact admission ignores this one pair
    // (before, a courier at the door kept the clerk pending, i.e. invisible, from the hand-over until half way back).
    const clerk = this.world.entities.get(id);
    if (clerk) {
      clerk.contactExempt = 1;
      if (nav && way) clerk.doorLane = doorLaneOf(way, route);
    }
    this.start('pickup', id, way?.door ?? home);
    if (way) world.doors.open('l1-depot-clerk', { x: way.door.x, z: way.door.z, nx: way.out.x, nz: way.out.z });
    const b = this.l1.beat!;
    b.ax = home.x;
    b.az = home.z;
    b.mx = meet.x;
    b.mz = meet.z;
    this.say(id, 'pickup.clerk');
  }
  /** Beat 3: reach up to the wall rack, lift the bat off, test swing. */
  garage(): void {
    this.start('garage', 1, this.anchor('garage-bat'));
    this.world.systems.player?.act('rack-grab', this.world.tick);
    this.say(1, 'garage.courier');
  }

  update(): void {
    const l1 = this.l1,
      world = this.world,
      tick = world.tick;
    const fire = this.mission.state.steps.firestation,
      player = world.entities.get(1)!;
    if (!l1.beat && fire?.status === 'active' && player.health.current > 0) this.firestation();
    const b = l1.beat;
    if (!b) return;
    const lock = world.storyLock;
    // A press while a bubble still reads completes the bubble; the next press skips the beat.
    if (lock?.skip && this.reading) {
      l1.say!.until = tick;
      lock.skip = false;
    }
    // The beat holds its pose until the bubble has been read (the hold points pause the beat clock).
    const t = tick - b.start;
    if (b.id === 'pickup') this.updatePickup(t, !!lock?.skip);
    else if (b.id === 'garage') {
      if ((t >= beat.garageTicks && !this.reading) || lock?.skip) this.finish();
    } else if (b.id === 'handover') {
      if (lock?.skip) this.finish();
    }
    // The pickup ends itself once the clerk is back inside (a long walk round the apron props outlasts the 5 s frame).
    if (l1.beat && l1.beat.id !== 'pickup' && tick >= l1.beat.until && !this.reading) this.finish();
  }

  private updatePickup(t: number, skip: boolean): void {
    const l1 = this.l1,
      b = l1.beat!,
      world = this.world,
      clerk = world.entities.get(l1.clerkId ?? 0),
      player = world.entities.get(1)!;
    if (!clerk) {
      l1.carrying = true;
      world.doors.close('l1-depot-clerk');
      this.finish();
      return;
    }
    const home = { x: b.ax, z: b.az },
      meet = { x: b.mx, z: b.mz },
      { route, length, walk, give, contact, bye, back, gone } = this.pickupTimes(b);
    if (skip && t < back) {
      b.start -= back - t;
      t = back;
    }
    // Keep waving until the clerk's line has been read.
    if (t === back && this.reading) {
      b.start++;
      t--;
    }
    const walkTo = (m: number, forward: boolean) => {
      const p = routeAt(route, m),
        s = forward ? 1 : -1;
      this.place(clerk, p.x, p.z, dHypot(p.dx, p.dz) > 1e-6 ? { x: p.x + p.dx * s, z: p.z + p.dz * s } : forward ? meet : home);
    };
    if (t < give) {
      walkTo((t / walk) * length, true);
      this.present(clerk, 'npc-carry', 'parcel');
    } else if (t < bye) {
      this.place(clerk, meet.x, meet.z, player.transform);
      if (t === give) world.systems.player?.act('receive', world.tick);
      this.present(clerk, 'npc-give', t < contact ? 'parcel' : undefined);
      if (t >= contact) l1.carrying = true;
    } else if (t < back) {
      l1.carrying = true;
      this.place(clerk, meet.x, meet.z, player.transform);
      this.present(clerk, 'npc-wave');
    } else if (t < gone) {
      l1.carrying = true;
      this.release();
      walkTo(length - ((t - back) / walk) * length, false);
      this.present(clerk, 'npc-walk');
    } else {
      delete clerk.contactExempt;
      delete clerk.doorLane;
      clerk.hidden = true;
      delete clerk.pendingAdmission;
      if (clerk.civilian) clerk.civilian.story = null;
      this.place(clerk, home.x, home.z, home);
      l1.clerkId = 0;
      l1.clerkRoute = null;
      world.doors.close('l1-depot-clerk');
      this.finish();
    }
  }

  /**
   * A doorway invitation, never a beat: controls and infected AI remain live until actual entry. PO 2026-10-08 ("there was a
   * firefighter standing here; bring him back. I also liked that Zombies can attack him."): the firefighter stands at the open bay
   * from the moment the objective starts (visible on the approach, not only within the 14 m bark range), as a real allied
   * pedestrian: infected target him, hurt him and can kill or turn him. If he falls before the courier arrives, the
   * invitation is skipped (no respawn); the bay objective and the station entry remain unchanged.
   */
  private firestation(): void {
    const door = this.anchor('fire-bay-door'),
      trigger = this.anchor('fire-bay-trigger'),
      world = this.world;
    const player = world.entities.get(1)!;
    const dx = trigger.x - door.x,
      dz = trigger.z - door.z,
      d = dHypot(dx, dz) || 1;
    // Beside the bay mouth, 0.6 m outside, on the side away from the game camera (it looks from +X +Z), so he never stands
    // between the camera and the floor ring, whichever way the station faces (east at the original south-west corner).
    const px = -dz / d,
      pz = dx / d,
      side = px + pz > 0 ? -1.1 : 1.1;
    const waving = { x: door.x + px * side - (dx / d) * 0.6, z: door.z + pz * side - (dz / d) * 0.6 };
    let ff = world.entities.get(this.l1.firefighterId ?? 0);
    const gone = !ff || ff.health.current <= 0 || !!ff.infected || !!ff.infection || !ff.civilian || ff.civilian.state === 'finished';
    if (gone) {
      // A spawned firefighter who died or turned is never replaced: the invitation beat is skipped and the objective stays.
      if (this.l1.firefighterId !== undefined) return;
      if (world.tick < (this.l1.firefighterNext ?? 0)) return;
      // The colleague comes out of the bay (spawned at the completion spot inside, then walks to the post).
      const id = this.pedestrian(waving, 'npc.firefighter-alive', 'firefighter', '#b5332b', 4);
      if (id) {
        const e = world.entities.get(id)!;
        e.civilian!.ally = { ...allyState('firefighter', waving, true), engaged: true };
        e.health = { current: civicAllies.firefighter.hp, max: civicAllies.firefighter.hp };
        this.l1.firefighterId = id;
        ff = e;
      } else this.l1.firefighterNext = world.tick + TICKS;
    }
    if (!ff || ff.health.current <= 0 || ff.infected || ff.infection || !ff.civilian || ff.civilian.state === 'finished') return;
    this.l1.firefighterNext = world.tick + 2 * TICKS;
    // "Get in!" every 4 s while the courier is within 14 m of the bay, also while he fights.
    const last = this.l1.say;
    if (
      dHypot(player.transform.x - door.x, player.transform.z - door.z) <= beat.fireTriggerM &&
      (last?.id !== ff.id || world.tick - last.at >= 4 * TICKS)
    ) {
      this.say(ff.id, 'firestation.firefighter');
      // The delivered human bark is available; no recorded "Get in!" voice exists yet.
      world.events.emit({
        type: 'civilian.bark',
        tick: world.tick,
        id: ff.id,
        text: 'Hey!',
        position: { x: ff.transform.x, z: ff.transform.z },
      });
    }
    // Fighting (target in sight or a swing under way): the ally layer drives him. Otherwise back to his spot and wave.
    const ally = ff.civilian.ally;
    if (ally && (ally.targetId || ally.strikeAt)) return;
    if (dHypot(ff.transform.x - waving.x, ff.transform.z - waving.z) > 0.4) {
      world.followers.move(ff, waving, 2.4, ff.civilian, 0.3);
      return;
    }
    this.place(ff, waving.x, waving.z, player.transform);
    this.present(ff, 'npc-wave-in');
  }

  /** Beat 2 presentation hooks, called from the existing technician choreography. */
  handoverStart(techId: number, focus: { x: number; z: number }): void {
    this.start('handover', techId, focus);
  }
  handoverPose(tech: EntitySnapshot, stage: 'out' | 'glance' | 'sign' | 'in', carrying = stage === 'in'): void {
    this.present(
      tech,
      stage === 'out' ? 'npc-walk' : stage === 'glance' ? 'npc-glance' : stage === 'sign' ? 'npc-sign' : 'npc-carry',
      carrying ? 'parcel' : undefined,
    );
  }
  handoverEnd(tech: EntitySnapshot | undefined): void {
    if (tech?.civilian) tech.civilian.story = null;
    if (this.l1.beat?.id === 'handover') this.finish();
  }
  get skipping(): boolean {
    return !!this.world.storyLock?.skip;
  }
}
