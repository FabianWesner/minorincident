import { prepareSeam } from '../../../filmlab/cut';
import type { Stock } from '../../page/stock';
import type { Doll } from '../../page/doll';
import { limbs } from '../../page/limbs';

// The first cut plans are shared. Fill their buffers a mesh at a time
// as opponents approach. A hit can always ask for the same buffer first.
function* parts(stock: Stock) {
  for (const name of Object.keys(limbs)) {
    const cut = stock.cuts.done.get(name);
    if (!cut) continue;
    for (const [, part] of cut.away ?? []) if (part.pattern) {
      part.get();
      yield;
    }
    for (const [, part] of cut.stay) if (part?.pattern) {
      const geometry = part.get();
      yield;
      if (name !== 'head') {
        prepareSeam(geometry);
        yield;
      }
    }
  }
}

export class CutAhead {
  private readonly pending = new WeakMap<Stock, ReturnType<typeof parts> | null>();

  step(actors: Iterable<{ d: Doll; who: string }>, stocks: Map<string, Stock>, player: Doll) {
    const at = player.figure.intent;
    let distance = 15 * 15, nearest: Stock | undefined;
    for (const { d, who } of actors) {
      if (!d.asked || !d.figure.sheet.undead || d.lost.length) continue;
      const stock = stocks.get(who);
      if (!stock || this.pending.get(stock) === null) continue;
      const { x, z } = d.figure.intent;
      const r = (x - at.x) ** 2 + (z - at.z) ** 2;
      if (r >= distance) continue;
      distance = r;
      nearest = stock;
    }
    if (!nearest) return;
    const queue = this.pending.get(nearest) ?? parts(nearest);
    const start = performance.now();
    do {
      const part = queue.next();
      if (part.done) {
        this.pending.set(nearest, null);
        return;
      }
    } while (performance.now() - start < 0.6);
    this.pending.set(nearest, queue);
  }
}
