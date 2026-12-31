import type { EntitySnapshot } from '../../sim/world/types';

export function attackingPlayer(e: EntitySnapshot, tick: number) {
  const b = e.infected;
  if (!b) return false;
  if (b.specialAttack?.grabbedId === 1) return true;
  if (b.state === 'bite') return b.human?.biteTargetId === 1;
  if (b.state !== 'attack' && !(b.grabUntil > tick)) return false;
  if (b.pressureTarget && b.pressureTarget.until > tick) return b.pressureTarget.id === 1;
  return (b.human?.targetId || b.heardTargetId || b.targetId || 1) === 1;
}

export function endangered(e: EntitySnapshot) {
  return e.health.current < e.health.max || e.civilian?.state === 'grabbed' || e.civilian?.state === 'bitten';
}

type Row = {
  e: EntitySnapshot;
  slot: { x: number; y: number; displaySize: { width: number; height: number }; opacity?: number; priority?: boolean };
};
type State = { shown: boolean; opacity: number; tick: number; clearSince: number };

/** Resolve at the natural head anchors, before the layout moves bars apart. */
export class BarPriority {
  private hits = new Map<number, number>();
  private states = new Map<number, State>();
  private epoch = -1;
  private last = -1;

  begin(epoch: number, tick: number) {
    if (epoch !== this.epoch || tick < this.last) {
      this.hits.clear();
      this.states.clear();
      this.epoch = epoch;
    }
    this.last = tick;
    for (const [id, until] of this.hits) if (tick >= until) this.hits.delete(id);
    for (const [id, state] of this.states) if (tick - state.tick > 120) this.states.delete(id);
  }

  hit(source: number, target: number, tick: number) {
    if (source === 1) this.hits.set(target, tick + 120);
    if (target === 1) this.hits.set(source, Math.max(this.hits.get(source) ?? 0, tick + 18));
  }

  important(e: EntitySnapshot, aim: number | undefined, tick: number) {
    return e.id === aim || (this.hits.get(e.id) ?? -1) > tick || attackingPlayer(e, tick);
  }

  filter<T extends Row>(rows: T[], tick: number) {
    const kept: T[] = [];
    const rank = (r: T) => r.slot.priority ? 2 : Number(this.states.get(r.e.id)?.shown ?? false);
    rows.sort((a, b) => rank(b) - rank(a) || a.e.id - b.e.id);
    for (const row of rows) {
      const { slot: s, e } = row;
      const state = this.states.get(e.id);
      const margin = state && !state.shown ? 12 : 5;
      const blocked = !s.priority && kept.some(({ slot: b }) =>
        Math.abs(s.x - b.x) < (s.displaySize.width + b.displaySize.width) / 2 + margin &&
        Math.abs(s.y - b.y) < (s.displaySize.height + b.displaySize.height) / 2 + margin);
      const clearSince = blocked ? Infinity : Math.min(tick, state?.clearSince ?? tick);
      const shown = !!s.priority || (!blocked && (!state || state.shown || tick - clearSince >= 8));
      const step = state ? Math.min(1, (tick - state.tick) / 8) : 1;
      const opacity = s.priority ? 1 : shown ? Math.min(1, (state?.opacity ?? 0) + step) : Math.max(0, (state?.opacity ?? 0) - step);
      this.states.set(e.id, { shown, tick, clearSince, opacity });
      s.opacity = opacity;
      if (shown) kept.push(row);
    }
    return rows.filter(r => r.slot.opacity);
  }
}
