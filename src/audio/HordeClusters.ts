import { infectedSound, type AudioCue } from '../data/audioCues';
import type { SoundPosition } from '../data/audioEvents';
import type { PlayOptions } from './AudioGraph';

export interface HordePoint {
  id: number;
  x: number;
  z: number;
}
export interface HordeCluster {
  id: number;
  x: number;
  z: number;
  count: number;
}
/** Six bounded Lloyd iterations at 5 Hz; called with reused sim records, never from render frames. */
export class HordeClusters {
  readonly clusters: HordeCluster[] = [];
  readonly nearby: HordePoint[] = [];
  private readonly points: HordePoint[] = [];
  private readonly sums = Array.from({ length: 6 }, () => ({ x: 0, z: 0, count: 0 }));
  assignment(p: { x: number; z: number }): number {
    let best = 0,
      distance = Infinity;
    for (const c of this.clusters) {
      const d = (p.x - c.x) ** 2 + (p.z - c.z) ** 2;
      if (d < distance) {
        distance = d;
        best = c.id;
      }
    }
    return best;
  }
  /** Cull before variation and anti-spam so a distant fight cannot consume the next nearby notice. */
  voiceGain(cue: AudioCue | undefined, options: PlayOptions, listener: SoundPosition): number {
    if (!options.position || !cue || !infectedSound(cue)) return 1;
    const playerWarningPriority = 112;
    if ((options.priority ?? cue.priority) >= playerWarningPriority || cue.shape === 'bed') return 1;
    const distance = Math.hypot(options.position.x - listener.x, options.position.z - listener.z);
    const warning = cue.bus === 'telegraph';
    const radius = warning ? 25 : 16;
    const near = 5;
    const fade = Math.max(0, Math.min(1, (radius - distance) / (radius - near)));
    return warning ? fade * .65 : fade;
  }
  /** Alternate the direction of distant voices, leaving the close four individually localised. */
  swell(time: number): HordeCluster | undefined {
    const minCrowd = 9;
    if (this.points.length < minCrowd) return;
    const index = Math.floor(time / 2.2) % this.clusters.length;
    return this.clusters[index];
  }
  /** Constant power for overlapping breaths. Directional attack
   * warnings retain their full solo level. */
  breathGain(): number {
    return 1 / Math.sqrt(Math.max(1, this.nearby.length));
  }
  gain(count = this.points.length): number {
    return 0.08 + Math.min(1, Math.log2(count + 1) / 8) * 0.42;
  }
  update(
    input: Iterable<HordePoint>,
    listener: {
      x: number;
      z: number;
    },
  ): void {
    this.points.length = 0;
    this.nearby.length = 0;
    for (const p of input) {
      const d = (p.x - listener.x) ** 2 + (p.z - listener.z) ** 2;
      if (d <= 900) this.points.push(p);
      if (d <= 36 && this.nearby.length < 4) this.nearby.push(p);
    }
    const k = this.points.length ? Math.min(this.points.length, Math.max(3, Math.min(6, Math.ceil(this.points.length / 30)))) : 0;
    this.clusters.length = 0;
    if (!k) return;
    // Farthest-point seeding prevents coincident initial centroids in ordered horde records.
    this.clusters.push({ id: 0, x: this.points[0].x, z: this.points[0].z, count: 0 });
    for (let i = 1; i < k; i++) {
      let best = this.points[0],
        far = -1;
      for (const p of this.points) {
        const c = this.clusters[this.assignment(p)],
          d = (p.x - c.x) ** 2 + (p.z - c.z) ** 2;
        if (d > far) {
          far = d;
          best = p;
        }
      }
      this.clusters.push({ id: i, x: best.x, z: best.z, count: 0 });
    }
    for (let step = 0; step < 6; step++) {
      for (const s of this.sums) {
        s.x = 0;
        s.z = 0;
        s.count = 0;
      }
      for (const p of this.points) {
        const s = this.sums[this.assignment(p)];
        s.x += p.x;
        s.z += p.z;
        s.count++;
      }
      for (const c of this.clusters) {
        const s = this.sums[c.id];
        if (s.count) {
          c.x = s.x / s.count;
          c.z = s.z / s.count;
        }
        c.count = s.count;
      }
    }
    for (let i = this.clusters.length - 1; i >= 0; i--) if (!this.clusters[i].count) this.clusters.splice(i, 1);
    // IDs index sums; empty clusters are rare but assignment is always a stable cluster ID.
  }
}
