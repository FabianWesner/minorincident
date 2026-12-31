import type { EventBus } from '../../../core/EventBus';
import { infectedTraits } from '../../../data/infected';
import type { EntitySnapshot, GameEvent } from '../../../sim/world/types';
import { Emotion, type EmotionCues, type Face } from './model';
import { InfectedMoods, bareEyed, dyingFace } from './infected';
import { FaceBudget, FaceTick } from './faceBudget';

interface Scannable {
  readonly tick: number;
  readonly entities: { iterate(): Iterable<EntitySnapshot>; get?(id: number): EntitySnapshot | undefined };
  readonly events?: EventBus<GameEvent>;
}
interface Mark {
  x: number;
  z: number;
  tick: number;
  reach: number;
}

const lossReach = 10;
const memoryTicks = 600;

function livingThreat(e: EntitySnapshot) {
  return e.faction === 'infected' && !e.hidden && !e.infected?.hidden && !e.corpse && e.health.current > 0;
}
function person(e: EntitySnapshot) {
  return e.faction !== 'infected' && (e.id === 1 || !!e.civilian || !!e.escort || !!e.survivor);
}

/** Per-world presentation memory: one Emotion per figure, plus a once-per-
 * tick scan of threats and recent deaths every face shares. Read-only
 * towards the sim; deterministic in the snapshot sequence. */
export class EmotionField {
  private tick = -1;
  private xs = new Float32Array(256);
  private zs = new Float32Array(256);
  private count = 0;
  private readonly alive = new Map<number, boolean>();
  private readonly marks: { loss: Mark[]; blast: Mark[] } = { loss: [], blast: [] };
  private readonly book = new Map<number, Emotion>();
  private readonly used = new Map<number, number>();
  private pruned = 0;
  /** The infected repertoire, written into their portrait code. */
  readonly infected = new InfectedMoods();
  /** Whoever speaks in the running film scene looks at the courier, not into the camera. */
  speakingToCourier = false;
  /** Whose recorded voice is heard now, and how far it opens the mouth (0 to 1). */
  readonly voices = new Map<number, number>();
  /** Every picture, before the faces are made. */
  listen(mouths: readonly ({ speaker: number; open: number } | undefined)[]): void {
    this.voices.clear();
    for (const mouth of mouths) if (mouth) this.voices.set(mouth.speaker, mouth.open);
  }
  /** Faces of people (story figures, crowd) and of infected, gated per frame. */
  readonly people = new FaceBudget({ cap: 24, minPx: 7, fullPx: 28 });
  readonly bodies = new FaceBudget({ cap: 40, minPx: 9, fullPx: 30 });
  /** `?faceBudget=0` (A/B): every candidate updates every frame, as before the budget. */
  static unbudgeted = typeof location !== 'undefined' && /[?&]faceBudget=0\b/.test(location.search);
  private readonly codes = new Map<number, number>();
  constructor(private readonly world: Scannable) {
    // Presentation-only listeners: they read the event and never answer it.
    const blast = (event: GameEvent) => {
      if ((event.type === 'explosion' || event.type === 'combat.exploded') && event.radius > 0)
        this.blast(event.position.x, event.position.z, event.radius, event.tick);
    };
    world.events?.on('explosion', blast);
    world.events?.on('combat.exploded', blast);
  }

  /** The portrait code (above bit 9) one figure shows this frame. `Update`
   * runs `compute` (timed); `Hold` repeats the last code; `Rest` keeps the
   * last expression with the eyes open and nothing animating. */
  portrait(budget: FaceBudget, tick: FaceTick, id: number, compute: () => number): number {
    if (tick === FaceTick.Update || EmotionField.unbudgeted) {
      const started = performance.now();
      // The portrait shares a packed attribute with the whole body material.
      const sample = compute();
      const code = Number.isFinite(sample) ? sample : 0;
      budget.ms += performance.now() - started;
      this.codes.set(id, code);
      return code;
    }
    const last = this.codes.get(id) ?? 0;
    if (tick === FaceTick.Hold) return last;
    return restingCode(last);
  }

  /** Zero skips the face shader. A missed contact or a blink must not freeze on a resting body. */
  infectedFace(e: EntitySnapshot, yaw = e.transform.yaw): number {
    const b = e.infected;
    if (!b) return 0;
    if (b.state === 'dead' && bareEyed(e)) return dyingFace(e, this.world.tick);
    const traits = infectedTraits(e.archetype);
    const low = b.legLost || traits?.view?.crawls || (b.state === 'dead' && this.world.tick - b.deadAt > 20);
    // Crowd roots are 0.7 m below the snapshot origin. Aiming 1.5 m
    // above that origin culls the face in a tight portrait.
    const striking = b.state === 'attack' || b.state === 'bite' || !!b.specialAttack;
    const height = low ? 0.55 : b.alphaType || traits?.alpha ? 1.43 : striking ? 0.98 : 1.14;
    const urgent = striking || this.world.tick - (b.strike?.endedAt ?? -100) < 7;
    const tick = this.bodies.admit(e.id, e.transform.x, e.transform.y - 0.7 + height, e.transform.z, yaw, urgent, false, 0.32);
    // The eyes of the dead go out at any distance.
    if (tick !== FaceTick.Update && !EmotionField.unbudgeted && b.state === 'dead') return dyingFace(e, this.world.tick);
    if (tick === FaceTick.Rest && !EmotionField.unbudgeted) return 0;
    return this.portrait(this.bodies, tick, e.id, () => {
      this.used.set(e.id, this.world.tick);
      const target = this.world.entities.get?.(b.heardTargetId || b.human?.targetId || b.lockedTargetId || 1);
      return this.infected.code(e, this.world.tick, target?.transform);
    });
  }

  /** Update one figure from its own snapshot and the shared scan; `cues`
   * add what only its presenter knows (pose, speech, panic flags). */
  face(e: EntitySnapshot, time: number, x: number, z: number, cues: Partial<EmotionCues>): Face {
    const near = this.threat(x, z);
    return this.of(e.id).update({
      time,
      health: e.health.current / Math.max(1, e.health.max),
      threat: near.distance,
      threats: near.count,
      loss: this.lossAge(x, z),
      blast: this.blastAge(x, z),
      ...cues,
      dead: cues.dead || e.health.current <= 0,
    });
  }

  of(id: number): Emotion {
    let emotion = this.book.get(id);
    if (!emotion) this.book.set(id, (emotion = new Emotion(id)));
    this.used.set(id, this.world.tick);
    return emotion;
  }

  /** Nearest living threat and the count within 4 m. */
  threat(x: number, z: number): { distance: number; count: number } {
    this.scan();
    let best = Infinity,
      count = 0;
    for (let i = 0; i < this.count; i++) {
      const d = (this.xs[i] - x) ** 2 + (this.zs[i] - z) ** 2;
      if (d < best) best = d;
      if (d < 16) count++;
    }
    return { distance: Math.sqrt(best), count };
  }

  /** Seconds since the latest ally death within reach (Infinity: none). */
  lossAge(x: number, z: number) {
    this.scan();
    return this.age(this.marks.loss, x, z);
  }
  blastAge(x: number, z: number) {
    this.scan();
    return this.age(this.marks.blast, x, z);
  }

  /** Called by the effects layer for every explosion it plays. */
  blast(x: number, z: number, radius: number, tick: number) {
    this.marks.blast.push({ x, z, tick, reach: Math.max(8, radius * 3) });
  }

  private age(marks: Mark[], x: number, z: number) {
    let best = Infinity;
    for (const m of marks) {
      if ((m.x - x) ** 2 + (m.z - z) ** 2 > m.reach * m.reach) continue;
      const age = (this.world.tick - m.tick) / 60;
      if (age >= 0 && age < best) best = age;
    }
    return best;
  }

  private scan() {
    const tick = this.world.tick;
    if (tick === this.tick) return;
    // A checkpoint restore rewinds the clock: forget marks from the future.
    if (tick < this.tick) {
      this.marks.loss.length = this.marks.blast.length = 0;
      this.alive.clear();
    }
    this.tick = tick;
    this.count = 0;
    for (const e of this.world.entities.iterate()) {
      if (livingThreat(e)) {
        if (this.count === this.xs.length) this.grow();
        this.xs[this.count] = e.transform.x;
        this.zs[this.count++] = e.transform.z;
      } else if (person(e)) {
        const living = e.health.current > 0 && !e.corpse;
        if (this.alive.get(e.id) && !living) this.marks.loss.push({ x: e.transform.x, z: e.transform.z, tick, reach: lossReach });
        this.alive.set(e.id, living);
      }
    }
    for (const list of [this.marks.loss, this.marks.blast]) {
      while (list.length && tick - list[0].tick > memoryTicks) list.shift();
    }
    if (tick - this.pruned > memoryTicks) {
      this.pruned = tick;
      for (const [id, at] of this.used)
        if (tick - at > memoryTicks) {
          this.used.delete(id);
          this.book.delete(id);
          this.infected.forget(id);
          this.codes.delete(id);
        }
    }
  }
  private grow() {
    const xs = new Float32Array(this.xs.length * 2),
      zs = new Float32Array(this.zs.length * 2);
    xs.set(this.xs);
    zs.set(this.zs);
    this.xs = xs;
    this.zs = zs;
  }
}

/** A resting face: eyes forward and open (closed only when dead: blink 15),
 * mouth shut, brows kept, so a frozen face never shows a half blink. */
export function restingCode(code: number) {
  const c = Math.floor(code / 512);
  const blink = c % 16 === 15 ? 15 : 0;
  return 512 * (blink + 16 * 8 + 4096 * Math.floor(c / 4096));
}

/** Running totals of face work (people + infected) for Scene Lab: animated faces, candidates and CPU ms. */
export function faceStats(world: object) {
  const field = fields.get(world);
  if (!field) return { faceMs: 0, faces: 0, faceCandidates: 0 };
  const { people, bodies } = field;
  return {
    faceMs: people.totals.ms + bodies.totals.ms,
    faces: people.totals.animated + bodies.totals.animated,
    faceCandidates: people.totals.considered + bodies.totals.considered,
  };
}

const fields = new WeakMap<object, EmotionField>();
export function emotionField(world: Scannable): EmotionField {
  let field = fields.get(world);
  if (!field) fields.set(world, (field = new EmotionField(world)));
  return field;
}
