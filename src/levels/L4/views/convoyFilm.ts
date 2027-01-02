/**
 * The convoy into Fairhaven, filmed. Why it exists: after the worst day of her life a clean street goes by, people wave,
 * and for the first time she lets go. The shot for it is her face behind the window.
 */
import { coachSeat } from '../../../data/vehicles';
import type { LevelViewHost } from '../../../render/levelView';
import type { StagedPose } from '../../../render/npc/RoutineProps';
import { part } from '../../../render/acting';
import { ahead, FilmScene, type Take } from '../../../render/FilmScene';
import type { Shot } from '../../../render/shots';
import { ticks } from '../../../core/maths';
import type { EntitySnapshot } from '../../../sim/world/types';
import { playerBus } from '../war/convoy';

const corner: Shot = { size: 'wide', frame: [0, 1.75, 24, 8.5, -0.85, 38, 0, 0.5] };
const street: Shot = { size: 'shoulder', frame: [0, 1.55, -10, 6.6, 0.02, 36, -0.5, 0.5] };
const aisle: Shot = { size: 'two', inside: true, frame: [0, 2.24, -41, 1.75, 0.26, 34, -0.2, 0.62] };
const glass: Shot = { size: 'close', inside: true, frame: [0.12, 2.2, 90, 2.1, 0.08, 26, -0.12, 0.66] };
const square: Shot = { size: 'wide', frame: [0, 1.7, -72, 9.5, -0.5, 36, 0, 0.5] };
const down: Shot = { size: 'two', frame: [0.6, 1.25, 38, 4.6, 0.5, 36, -0.2, 0.6] };
/** Seconds in which she steps down and looks round: from above the coach would stand before her. */
const downS = 2.5;

/** Her seat at the right-hand window, in the coach's own frame. */
const seat = { forward: coachSeat.courierForward, right: coachSeat.window };
/** People on the pavement who see the coach coming, metres. */
const waving = 17;

export class ConvoyFilm {
  private readonly poses = new Map<number, StagedPose>();
  private readonly film: FilmScene;
  constructor(private readonly host: LevelViewHost) {
    this.film = new FilmScene(host);
  }
  private get state() {
    return this.host.world.systems.missions?.state.l4;
  }
  private bus(): EntitySnapshot | undefined {
    const s = this.state;
    return s && this.host.world.entities.get(s.convoyIds[playerBus()]);
  }
  private along(forward: number, right: number) {
    const bus = this.bus();
    return bus && ahead(bus.transform, 0, forward, right);
  }
  private readonly takes: readonly Take[] = [
    // The kerb of Plaza Way as the coach comes round the corner.
    { seconds: 2, shot: corner, line: () => ({ a: { x: 12.8, z: -31 }, b: { x: 12.8, z: -30 }, floor: 0 }) },
    // Past two neighbours on the pavement, who wave at it.
    { seconds: 2.4, shot: street, line: () => ({ a: { x: 16.4, z: -23 }, b: { x: 16.4, z: -22 }, floor: 0 }) },
    { seconds: 2.7, shot: aisle, line: () => this.along(seat.forward, seat.right) },
    { seconds: 3.6, shot: glass, line: () => this.along(seat.forward, seat.right) },
    { seconds: Infinity, shot: square, line: () => ({ a: { x: -11, z: -3 }, b: { x: -11, z: -4 }, floor: 0 }) },
  ];
  /** From the square, looking at the door she comes out of. */
  private readonly stepsDown: readonly Take[] = [
    {
      seconds: downS,
      shot: down,
      line: () => {
        const bus = this.bus(),
          she = this.host.world.entities.get(1)!.transform;
        if (!bus) return undefined;
        // Between the door and where the game sets her down.
        const { x, yaw } = bus.transform,
          z = she.z - 1.1 * Math.sin(yaw);
        return { a: { x: (x + she.x) / 2, z }, b: { x: she.x, z }, floor: 0 };
      },
    },
  ];
  /** The ride has just been watched to its end, and she does not run yet. */
  private getsOff(): number | undefined {
    const s = this.state,
      { tick, inputFrame } = this.host.world;
    if (!s?.arrivedAt || s.seated || tick - s.arrivedAt >= ticks(downS) || inputFrame.move.x || inputFrame.move.z) return undefined;
    return this.film.running || !this.film.skipped ? s.arrivedAt : undefined;
  }
  update(): void {
    const s = this.state;
    if (s && !s.seated) return this.arrived();
    const t = this.film.follow(s?.rideAt, this.takes);
    if (t === undefined && !this.poses.size) return;
    this.wave(t !== undefined);
    if (t === undefined) return;
    // Worn out, she looks at her knees; the street makes her look up; then the breath she has held all day goes.
    this.film.shots.cast.set(
      1,
      part(t, [
        [4.4, { nod: 0.3, browUp: 0.25, frown: 0.35, shut: 0.3 }],
        [5.2, { nod: -0.2, turn: 0.42, glance: 0.2, browUp: 0.8 }],
        [7, { nod: -0.22, turn: 0.2, glance: 0.18, browUp: 0.75, smile: 0.6 }],
        [7.7, { nod: -0.2, turn: -0.68, glance: -0.12, browUp: 0.7, smile: 0.4, open: 0.1 }],
        [8.5, { nod: -0.04, turn: -0.5, browUp: 0.5, smile: 0.5, shut: 1 }],
        [9.3, { nod: -0.04, turn: -0.5, browUp: 0.5, smile: 0.9, shut: 1 }],
        [9.9, { nod: -0.2, turn: -0.72, glance: -0.1, browUp: 0.6, smile: 1.15 }],
      ]),
    );
  }
  private arrived(): void {
    const t = this.film.follow(this.getsOff(), this.stepsDown);
    // The tents, the people, the town hall: she takes it in before she goes anywhere.
    if (t !== undefined)
      this.film.shots.cast.set(
        1,
        part(t, [
          [1, { nod: 0.12, browUp: 0.2 }],
          [1.5, { nod: -0.08, turn: 0.45, glance: 0.15, browUp: 0.6 }],
          [1.9, { nod: -0.08, turn: 0.4, glance: 0.1, browUp: 0.6 }],
          [2.45, { nod: -0.1, turn: -0.35, glance: -0.1, browUp: 0.7, smile: 0.35 }],
        ]),
      );
    this.atEase();
    if (this.poses.size) this.wave(false);
  }
  /** In the peaceful camp her pistol stays away, unless she wants it. */
  private atEase(): void {
    const { world } = this.host,
      s = this.state!,
      pose = world.entities.get(1)!.survivor,
      { left, right, aim } = world.inputFrame,
      calm = s.phase === 'plaza' && !s.issueAt && !!pose && !pose.attack && !left.held && !right.held && !aim;
    if (calm) this.host.presentCourierStage({ pose, stowed: true, atEase: true });
    else if (this.eased) this.host.presentCourierStage(undefined);
    this.eased = calm;
  }
  private eased = false;
  /** Whoever stands about on the pavement turns to the coach once and waves. */
  private wave(filmed: boolean): void {
    const { world } = this.host,
      bus = this.bus()?.transform;
    for (const id of filmed && bus ? this.state!.residentIds : []) {
      const e = world.entities.get(id),
        at = e?.transform,
        before = this.poses.get(id);
      if (!e || !at || e.hidden || e.civilian?.state !== 'calm' || Math.hypot(at.x - bus!.x, at.z - bus!.z) > waving) {
        this.poses.delete(id);
        continue;
      }
      // One hand after the other goes up; whoever kept turning with the coach would never get to it.
      const yaw = before?.yaw ?? -Math.atan2(bus!.z - at.z, bus!.x - at.x);
      this.poses.set(id, { ...at, yaw, waveAt: world.tick - (world.tick % 44) });
    }
    if (!filmed) this.poses.clear();
    this.host.npcs()?.setStagedPoses(this.poses);
  }
  dispose(): void {
    this.film.stop();
    if (this.eased) this.host.presentCourierStage(undefined);
  }
}
