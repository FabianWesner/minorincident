import { Vector3 } from 'three/webgpu';
import { viewProbes } from '../../../presentation/ViewQa';
import { filmStage, type FilmStage } from '../../../render/filmStage';
import type { Acting } from '../../../render/shots';
import type { SimWorld } from '../../../sim/root/SimWorld';

type Point = { x: number; z: number };
/** Somebody in a picture of the wave, in metres on its stage. */
export interface Walker extends Point {
  /** What he is drawn from, healthy, and whether the wave finds him ill. */
  look: string;
  ill: boolean;
  yaw: number;
  /** Metres a second in the first five seconds, towards the picture. */
  walk: number;
}
/** After the light has reached him: he is himself again, and looks up from his hands. */
const healedS = 0.35,
  upS = 0.95;
/** How long a film figure may take to come into the picture. */
const lateS = 0.5;
const smooth = (k: number) => {
  const t = Math.max(0, Math.min(1, k));
  return t * t * (3 - 2 * t);
};

/** The people of the wave played by the film figures, where they are ready; whoever is not stays with the montage's own model. */
export class FilmedWave {
  private readonly stage: FilmStage;
  private readonly at = new Vector3();
  private readonly healed = new Set<number>();
  private shot = -1;
  private used = 0;
  /** Whose film figure did not come in time, and who is the simple one now. */
  private readonly late = new Set<string>();
  private readonly old = new Set<number>();
  /** What their faces do, for the lens. */
  readonly faces = new Map<number, Acting>();
  constructor(
    private readonly world: SimWorld,
    /** Where the stage stands in the world. */
    private readonly origin: Point,
  ) {
    this.stage = filmStage(world);
  }
  /** One frame of a picture: `since`, for each, how long the light has been with him, and `age` of the picture. `face` is whom it ends on. */
  play(shot: number, people: readonly Walker[], age: number, since: (p: Walker) => number, face: Point, lens: Point): void {
    if (shot !== this.shot) {
      this.clear();
      this.shot = shot;
    }
    this.used = people.length;
    const star = people.reduce((a, b) => (away(b, face) < away(a, face) ? b : a));
    for (const [n, p] of people.entries()) {
      // Her brother's film figure already stands in the montage itself.
      if (p.look === 'npc.brother') continue;
      const id = this.id(n),
        t = since(p),
        ill = p.ill && t < healedS,
        key = `${id}${ill ? ' ill' : ''}`,
        x = p.x + this.origin.x,
        z = p.z + this.origin.z + Math.min(5, age) * p.walk,
        yaw = p.walk ? -Math.PI / 2 : p.yaw;
      // A film figure that has not come by now stays away for this picture: nobody changes his looks before the lens.
      if (!this.late.has(key) && (ill || !p.ill ? age : t - healedS) > lateS && !this.here(id)) this.late.add(key);
      this.old.delete(id);
      if (this.late.has(key)) {
        this.old.add(id);
        this.stage.play(id, undefined);
        this.stage.extras.delete(id);
        this.faces.delete(id);
        continue;
      }
      if (ill) {
        if (!this.stage.extras.has(id)) this.stage.extra(id, p.look, [x, z, yaw], true);
        continue;
      }
      if (!this.healed.has(id)) {
        this.healed.add(id);
        this.stage.extra(id, p.look, [x, z, yaw]);
      }
      const up = Number.isFinite(t) ? smooth((t - upS) / 0.5) : 1,
        // The one the picture ends on looks into the light; the others look for each other.
        to = p !== star ? [star.x + this.origin.x, 1.35, star.z + this.origin.z] : [lens.x + this.origin.x - 1.2, 2.1, lens.z + this.origin.z];
      this.stage.play(id, {
        at: [x, z, yaw],
        does: 'stand',
        since: 0,
        watch: up < 0.5 ? [x + 0.45 * Math.cos(yaw), 0.75, z - 0.45 * Math.sin(yaw)] : to,
        mood: { grief: 0.5 * (1 - up), relief: 0.25 + 0.7 * up },
      });
      this.faces.set(id, { smile: 0.55 * up, browUp: 0.45 * up, open: 0.12 * up });
    }
  }
  /** Whether the film figure of this one is in the picture. */
  drawn(n: number): boolean {
    return !this.old.has(this.id(n)) && this.here(this.id(n));
  }
  private here(id: number): boolean {
    return !!viewProbes.figures?.head?.(id, this.at);
  }
  private id(n: number): number {
    return 900000 + this.shot * 20 + n;
  }
  clear(): void {
    for (let n = 0; n < this.used; n++) {
      this.stage.play(this.id(n), undefined);
      this.stage.extras.delete(this.id(n));
    }
    this.used = 0;
    this.healed.clear();
    this.late.clear();
    this.old.clear();
    this.faces.clear();
    this.shot = -1;
  }
}
const away = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
