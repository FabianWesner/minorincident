import { type PerspectiveCamera, Vector3 } from 'three';

interface Row {
  e: { id: number };
  slot: { displaySize: { width: number; height: number }; x: number; y: number };
  from: number;
}

type Bounds = { top: number; bottom: number; left: number; right: number };

/** Project the moving head once. Give the ears a little extra headroom.
 * The falloff keeps bars that pass alongside a cheek from jumping. */
export class BarClearance {
  private readonly point = new Vector3();
  private radius = 0;
  private lastTick = -Infinity;
  private release = 0;
  private previous = new Map<number, number>();
  private current = new Map<number, number>();
  private readonly people: Vector3[] = [];
  private count = 0;
  readonly body = { feet: new Vector3(), hip: new Vector3(), head: new Vector3() };
  update(camera: PerspectiveCamera, width: number, height: number, head: (out: Vector3) => boolean) {
    this.count = 0;
    this.radius = 0;
    if (!head(this.point)) return;
    const p = this.point.applyMatrix4(camera.matrixWorldInverse);
    if (-p.z <= camera.near) return;
    this.radius = (0.36 * height * camera.projectionMatrix.elements[5]) / (-2 * p.z);
    p.applyMatrix4(camera.projectionMatrix);
    p.set(((p.x + 1) * width) / 2, ((1 - p.y) * height) / 2, 0);
    // Keep the dog in the ordered pass too. A bar below the ears can
    // move into them from either direction as other bars are lifted.
    (this.people[0] ??= new Vector3()).set(p.x, p.y, this.radius);
    this.count = 1;
  }

  /** Reserve a circle over each living ally or civilian caught in a hold.
   * The point comes from the same blended frame used for picking. Process
   * the lowest head first so a lifted bar clears the people behind it too. */
  reserve(camera: PerspectiveCamera, width: number, height: number, center = this.body.head, radius = 0.373) {
    const p = this.people[this.count] ?? new Vector3();
    p.copy(center).applyMatrix4(camera.matrixWorldInverse);
    if (-p.z <= camera.near) return;
    const r = (radius * height * camera.projectionMatrix.elements[5]) / (-2 * p.z);
    p.applyMatrix4(camera.projectionMatrix);
    p.set(((p.x + 1) * width) / 2, ((1 - p.y) * height) / 2, r);
    let i = this.count++;
    while (i && p.y > this.people[i - 1].y) {
      this.people[i] = this.people[i - 1];
      i--;
    }
    this.people[i] = p;
  }
  lift(x: number, y: number, width: number, height: number) {
    const r = this.radius;
    if (!r) return y;
    const dx = Math.max(0, Math.abs(x - this.point.x) - width / 2);
    const clearance = r + height / 2 + 2;
    const dy = y - this.point.y;
    if (dx >= clearance || dy <= -clearance || dy >= 2 * clearance) return y;
    const offset = Math.sqrt(clearance ** 2 - dx ** 2);
    if (dy <= -offset || dy >= 2 * offset) return y;
    const release = Math.max(0, (dy / offset - 1.32) / 0.68);
    return Math.max(height / 2 + 2, y - (dy + offset) * (1 - release * release * (3 - 2 * release)));
  }

  // Start lifting a bar a short distance before its edge reaches a
  // face. At the silhouette itself the full circle must be clear.
  private headRoom(slot: Row['slot']) {
    const { width, height } = slot.displaySize;
    const margin = Math.min(18, width / 3);
    for (let j = 0; j < this.count; j++) {
      const head = this.people[j];
      const dx = Math.max(0, Math.abs(slot.x - head.x) - width / 2 - 2);
      // Start early when moving up from below. A fixed pixel margin
      // makes close views jump an entire head diameter in one tick.
      if (dx >= head.z + margin || slot.y - height / 2 > head.y + 1.75 * head.z) continue;
      const edge = Math.sqrt(Math.max(0, head.z ** 2 - dx ** 2));
      const weight = Math.min(1, (head.z + margin - dx) / margin);
      const above = head.y - edge - height / 2 - 2;
      slot.y -= Math.max(0, slot.y - above) * weight;
    }
  }

  /** Retain the order of close pairs while their heads bob past one another.
   * Keep the X anchor. Release only the extra lift, once per simulation tick. */
  arrange(rows: Row[], tick: number, hero: Bounds) {
    if (tick !== this.lastTick) {
      [this.previous, this.current] = [this.current, this.previous];
      this.release = tick > this.lastTick ? 4 * (tick - this.lastTick) : Infinity;
      this.lastTick = tick;
    }
    this.current.clear();
    for (const { e, slot, from } of rows) {
      // Follow the last visible height as a neighbour leaves. Discard
      // stale positions after a camera cut or large change of zoom.
      const last = this.previous.get(e.id) ?? from;
      slot.y = from - last > 2 * slot.displaySize.width ? from : Math.min(from, last + this.release);
      // Order by the position the player sees, after clearing nearby faces.
      this.headRoom(slot);
    }
    rows.sort((a, b) => b.slot.y - a.slot.y || a.e.id - b.e.id);
    for (let i = 0; i < rows.length; i++) {
      const { e, slot, from } = rows[i];
      const { width, height } = slot.displaySize;
      const before = slot.y;
      // Start separating nine pixels before the outlines would meet.
      for (let j = 0; j < i; j++) {
        const other = rows[j].slot;
        const gap = Math.abs(slot.x - other.x) - (width + other.displaySize.width) / 2;
        if (gap >= 14) continue;
        const limit = other.y - (height + other.displaySize.height) / 2 - 6;
        const weight = Math.min(1, (14 - gap) / 9);
        slot.y -= Math.max(0, slot.y - limit) * weight * weight * (3 - 2 * weight);
      }
      // A neighbouring bar can lift this one into another head.
      if (slot.y < before) this.headRoom(slot);
      if (slot.y < from) {
        const above = hero.top - height / 2 - 4;
        if (
          slot.x + width / 2 >= hero.left - 2 &&
          slot.x - width / 2 <= hero.right + 2 &&
          slot.y > above &&
          slot.y - height / 2 < hero.bottom + 2
        )
          slot.y = above;
        slot.y = Math.max(height / 2 + 2, slot.y);
        this.current.set(e.id, slot.y);
      }
    }
  }
}
