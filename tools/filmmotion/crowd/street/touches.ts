// Who is struck, held or bitten just now, for the body of the one it happens to: filled from the game's own events in the tick of the hit (core/touch.ts).
import type { SimWorld } from '../../../../src/sim/root/SimWorld';
import type { Figure } from '../../core/figure';
import { B } from '../../core/skeleton';
import type { Touch } from '../../core/touch';
import { assaultOf } from './assault';
import { type Assault, follow, preyOf, touchOf } from './attacks';

type Held = Touch & { on: number; says: Assault };
export class Touches {
  private readonly all: Held[] = [];
  private readonly stop: (() => void)[];
  constructor(private readonly world: Pick<SimWorld, 'tick' | 'entities' | 'events'>, private readonly figure: (id: number) => Figure | undefined) {
    this.stop = [
      world.events.on('infected.attack', s => { if (s.type === 'infected.attack') this.add(s.sourceId, s.targetId, s.special); }),
      world.events.on('outbreak.bite', s => { if (s.type === 'outbreak.bite') this.add(s.sourceId, s.targetId, 'bite'); }),
    ];
  }
  private add(by: number, on: number, special: string) {
    const e = this.world.entities.get(by), her = this.figure(on), him = this.figure(by);
    // The Alpha's great blows are not laid on anybody: they throw whoever is near.
    if (!e?.infected || !her || !him || her.sheet.unharmed || special.startsWith('alpha.')) return;
    const said = assaultOf(this.world, e, true) ?? { on, count: e.infected.attackId, side: 1, ended: -1, last: 0, reach: 2, pace: 0, held: 0 }, says = { ...said, on, ...(special === 'bite' && !e.infected.strike ? { move: 'bite' as const } : {}) };
    this.all.push({ ...touchOf(by, says, this.has(him), him.sheet.heavy, this.from(him), preyOf(her), this.world.tick), on, says });
    if (this.all.length > 24) this.all.shift();
  }
  private has(f: Figure): [boolean, boolean] { return [!!f.body.alive[B.hand[0]], !!f.body.alive[B.hand[1]]]; }
  private from(f: Figure) { return [f.skin.hip[0], f.skin.hip[2]]; }
  recent(id: number): Touch[] {
    return this.all.filter(t => t.on === id && !t.says.blocked && this.world.tick - t.from <= 1);
  }
  /** Those touching her on this picture. Follow held hands only once. */
  of(id: number): Touch[] {
    const { tick } = this.world;
    // A strike on the first tick of a pair still belongs to this picture.
    // Answers consumes each touch once, even when it spans both pictures.
    for (let n = this.all.length; n--;) if (this.all[n].until < tick - 1) this.all.splice(n, 1);
    const her = this.figure(id), mine = this.all.filter(t => t.on === id);
    if (her) for (const t of mine) if (t.from < tick && tick <= t.until) { const him = this.figure(t.by); if (him) follow(t, t.says, this.has(him), him.sheet.heavy, this.from(him), preyOf(her)); else t.until = tick; }
    return mine;
  }
  dispose() { for (const f of this.stop) f(); }
}
