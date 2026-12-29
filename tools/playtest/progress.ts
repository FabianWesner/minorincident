interface Point {
  x: number;
  z: number;
}
export interface ProgressSample {
  context: string;
  text: string;
  distance: number | null;
  player: Point | null;
  marker: Point | null;
  tick: number;
  nowMs: number;
  enemies?: { id: number; hp: number }[];
  megaBand?: 'distant' | 'approaching' | 'near' | null;
}
/** Metres the HUD distance must grow beyond the courier's own movement between samples to count as a new target. */
const retargetJump = 15;
/** Progress comes only from the visible HUD, courier and marker. */
export class PlaytestProgress {
  private context = '';
  private text = '';
  private best = Infinity;
  private nearestBand = -1;
  private tick = 0;
  private wall = 0;
  private playerOrigin: Point | null = null;
  private markerOrigin: Point | null = null;
  private playerFar = 0;
  private markerFar = 0;
  private previousPlayer: Point | null = null;
  private previousTick = 0;
  private previousDistance: number | null = null;
  private countdown: number | null = null;
  private detourOrigin: Point | null = null;
  private detourTarget: Point | null = null;
  private detourFar = 0;
  private enemyHealth = new Map<number, number>();
  /** The HUD can retarget under the same line (L10: the ring leaves a weapon find she walked past for the step's far
   *  destination, or comes back to a nearer one): the distance changes by far more than she moved. "Nearer" is measured
   *  from the current target from then on; a jump in either direction earns nothing, so a HUD flip-flopping between two
   *  targets never resets the stall clock (pd-L10 2026-12-15: two false 'stuck-navigating' while she walked straight at it). */
  private retarget(s: ProgressSample): void {
    const step = s.player && this.previousPlayer ? Math.hypot(s.player.x - this.previousPlayer.x, s.player.z - this.previousPlayer.z) : 0;
    if (s.distance !== null && this.previousDistance !== null && Math.abs(s.distance - this.previousDistance) > step + retargetJump)
      this.best = s.distance;
    this.previousDistance = s.distance;
  }
  /** A visible ' · m:ss' countdown that ticks down is progress (the HUD says what she waits for and that it is running);
   *  the countdown is not part of the line's identity (same strip as session.ts's progress key). */
  private countdownTicked(raw: string): boolean {
    const match = / · (\d+):(\d\d)\b/.exec(raw),
      seconds = match ? Number(match[1]) * 60 + Number(match[2]) : null;
    const ticked = seconds !== null && this.countdown !== null && seconds < this.countdown;
    this.countdown = seconds;
    return ticked;
  }
  update(s: ProgressSample): { seconds: number; reason: string | null } {
    const band = ['distant', 'approaching', 'near'].indexOf(s.megaBand ?? '');
    const text = s.text.replace(/ · [\d.]+\s?m\b/g, '').replace(/ · \d+:\d\d/g, '');
    const counted = this.countdownTicked(s.text);
    let reason: string | null = null;
    // The first playable frames can legitimately have no objective in the HUD.
    // Do not age a stall clock against an objective the game has not shown yet.
    if (!text.trim()) {
      this.context = s.context;
      this.text = '';
      this.tick = s.tick;
      this.wall = s.nowMs;
      this.best = Infinity;
      this.nearestBand = band;
      this.playerOrigin = s.player ? { ...s.player } : null;
      this.markerOrigin = null;
      this.playerFar = this.markerFar = 0;
      this.detourOrigin = null;
      this.detourTarget = null;
      this.enemyHealth.clear();
      this.previousPlayer = s.player ? { ...s.player } : null;
      this.previousTick = s.tick;
      this.previousDistance = s.distance;
      return { seconds: 0, reason: 'empty-objective' };
    }
    // Ring reads are cached between frames. A respawn can leave the old gate's
    // ring paired with the new HUD distance; wait for a matching visible sample.
    const marker =
      s.marker && s.player && s.distance !== null && Math.abs(Math.hypot(s.marker.x - s.player.x, s.marker.z - s.player.z) - s.distance) > 5
        ? null
        : s.marker;
    const shifted = !!(
      s.player &&
      this.previousPlayer &&
      Math.hypot(s.player.x - this.previousPlayer.x, s.player.z - this.previousPlayer.z) >
        Math.max(5, ((s.tick - this.previousTick) / 60) * 40)
    );
    this.retarget(s);
    this.previousPlayer = s.player ? { ...s.player } : null;
    this.previousTick = s.tick;
    if (s.context !== this.context || text !== this.text || shifted) {
      this.context = s.context;
      this.text = text;
      this.best = s.distance ?? Infinity;
      reason = shifted ? 'view-change' : 'hud-change';
      this.playerOrigin = s.player ? { ...s.player } : null;
      this.markerOrigin = marker ? { ...marker } : null;
      this.playerFar = this.markerFar = 0;
      this.enemyHealth.clear();
      this.nearestBand = band;
    } else if (s.distance !== null && s.distance < this.best - 2) {
      this.best = s.distance;
      reason = 'nearer';
    }
    // The Mega deliberately has no directional waypoint. Its visible band
    // closing is progress; repeated labels or retreating across a band are not.
    if (!reason && band > this.nearestBand) reason = 'nearer-band';
    if (!reason && counted) reason = 'countdown';
    this.nearestBand = Math.max(this.nearestBand, band);
    if (reason) {
      this.detourOrigin = s.player ? { ...s.player } : null;
      this.detourTarget = marker ? { ...marker } : null;
      this.detourFar = 0;
    }
    if (!reason && s.player && marker && s.distance !== null && s.distance > 25 && this.detourOrigin && this.detourTarget) {
      const dx = this.detourTarget.x - this.detourOrigin.x,
        dz = this.detourTarget.z - this.detourOrigin.z,
        length = Math.hypot(dx, dz);
      const px = s.player.x - this.detourOrigin.x,
        pz = s.player.z - this.detourOrigin.z;
      const lateral = length ? Math.abs(px * dz - pz * dx) / length : 0,
        along = length ? (px * dx + pz * dz) / length : 0;
      // A roadside barrier may require lateral travel before HUD distance falls.
      // Credit only a new frontier, within 80 m and without retreating along the
      // approach. Parked actors and repeated trips over the same ground still stall.
      if (lateral > this.detourFar + 4 && lateral <= 80 && along >= -5) {
        this.detourFar = lateral;
        reason = 'detour';
      }
    }
    this.playerOrigin ??= s.player ? { ...s.player } : null;
    this.markerOrigin ??= marker ? { ...marker } : null;
    if (!reason && this.playerOrigin && this.markerOrigin && s.player && marker) {
      const px = s.player.x - this.playerOrigin.x,
        pz = s.player.z - this.playerOrigin.z;
      const mx = marker.x - this.markerOrigin.x,
        mz = marker.z - this.markerOrigin.z;
      const playerTravel = Math.hypot(px, pz),
        markerTravel = Math.hypot(mx, mz);
      // Both must advance beyond their furthest observed positions in the same direction.
      // A moving ring alone, or repeated motion over the same ground, earns no progress.
      if (playerTravel > this.playerFar + 2 && markerTravel > this.markerFar + 2 && px * mx + pz * mz > 0) {
        this.playerFar = playerTravel;
        this.markerFar = markerTravel;
        this.best = s.distance ?? this.best;
        reason = 'moving-marker';
      }
    }
    let damaged = false;
    for (const enemy of s.enemies ?? []) {
      const previous = this.enemyHealth.get(enemy.id);
      if (previous !== undefined && enemy.hp < previous) damaged = true;
      this.enemyHealth.set(enemy.id, Math.min(previous ?? Infinity, enemy.hp));
    }
    if (!reason && damaged) reason = 'damage';
    if (reason) {
      this.tick = s.tick;
      this.wall = s.nowMs;
    }
    return { seconds: Math.max(0, Math.min((s.tick - this.tick) / 60, (s.nowMs - this.wall) / 1000)), reason };
  }
}

export interface ResolvedAttackEvidence {
  attackId: number;
  tick: number;
  queryIds: number[];
  hitIds: number[];
  damage: { targetId: number; amount: number }[];
}
/** Observation time and misses never count as evidence against a named target. */
export function qualifyingUnhittableAttacks(
  rows: readonly ResolvedAttackEvidence[],
  targetId: number,
  tick: number,
): ResolvedAttackEvidence[] {
  const recent = rows.filter(row => row.tick >= tick - 480 && row.tick <= tick);
  if (recent.some(row => row.damage.some(hit => hit.targetId === targetId && hit.amount > 0))) return [];
  return [...new Map(recent.filter(row => row.queryIds.includes(targetId)).map(row => [row.attackId, row])).values()];
}
