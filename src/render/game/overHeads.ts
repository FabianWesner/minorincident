import type { SimWorld } from '../../sim/root/SimWorld';

/** Metres from her shoulder to the lens above a group, and how far down it looks at her (radians). */
export const aboveLength = 4.6;
export const abovePitch = 0.61;
/** People at her back: from the first number on the lens rises, from the second down it sinks again, after so many seconds. */
const many = 1.9;
const few = 0.9;
const rest = 1.4;
/** The place the lens would have without them, metres behind her. */
const place = 1.55;

/** In a tight group heads stand between the lens and her. Then it looks over them, as it does over a fence, and stays up until the group has thinned out. */
export class OverHeads {
  /** 0: at her shoulder, 1: above the heads. */
  share = 0;
  private raised = false;
  private thin = 0;
  /** `room`: whether the lens can stand up there. */
  update(world: Pick<SimWorld, 'entities'>, her: { x: number; z: number }, heading: number, seconds: number, fresh: boolean, room: () => boolean): number {
    const n = this.behind(world, her.x - Math.cos(heading) * place, her.z - Math.sin(heading) * place);
    this.thin = n > few ? 0 : this.thin + seconds;
    if (!this.raised) this.raised = n > many && room();
    else if (this.thin > rest || !room()) this.raised = false;
    const to = this.raised ? 1 : 0;
    this.share = fresh ? to : this.share + (to - this.share) * (1 - Math.exp(-(this.raised ? 4.1 : 2) * seconds));
    if (Math.abs(to - this.share) < 0.002) this.share = to;
    return this.share;
  }
  /** How many stand there; who is further off counts less. */
  private behind(world: Pick<SimWorld, 'entities'>, x: number, z: number): number {
    let n = 0;
    for (const e of world.entities.iterate()) {
      if (e.id === 1 || e.hidden || !(e.civilian || e.infected) || e.health.current <= 0) continue;
      const away = Math.hypot(e.transform.x - x, e.transform.z - z);
      // Two approaching heads need about half a second of lead. One companion
      // still never raises the lens, even directly on its path.
      n += Math.min(1, Math.max(0, (3.05 - away) / 1.35));
    }
    return n;
  }
}
