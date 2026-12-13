/**
 * perf: an insert-only open-addressing table from numeric cell keys to values, standing in for `Map<number, V>` on the
 * spatial hash's per-query cell lookups. Keys compare like Map keys (SameValueZero: -0 equals 0, NaN equals NaN); there is
 * no iteration and no single-key delete, only `clear`.
 */
export class CellTable<V> {
  private keys = new Float64Array(64);
  private values: (V | undefined)[] = new Array(64);
  private mask = 63;
  private shift = 26; // 32 - log2(capacity): the slot is the product's high bits
  private count = 0;
  private nan: V | undefined;

  private slot(key: number): number {
    // Integral keys up to 2^53: mix the low and high 32-bit words; ±Infinity hash like 0 and compare exactly.
    const low = key | 0,
      high = (key / 4294967296) | 0;
    return Math.imul(low ^ Math.imul(high, 0x27d4eb2d), 0x9e3779b1) >>> this.shift;
  }
  get(key: number): V | undefined {
    if (key !== key) return this.nan;
    const keys = this.keys,
      values = this.values,
      mask = this.mask;
    for (let i = this.slot(key); ; i = (i + 1) & mask) {
      const value = values[i];
      if (value === undefined || keys[i] === key) return value;
    }
  }
  set(key: number, value: V): void {
    if (key !== key) {
      this.nan = value;
      return;
    }
    const mask = this.mask;
    for (let i = this.slot(key); ; i = (i + 1) & mask) {
      if (this.values[i] === undefined) {
        this.keys[i] = key;
        this.values[i] = value;
        if (++this.count * 2 > mask) this.grow();
        return;
      }
      if (this.keys[i] === key) {
        this.values[i] = value;
        return;
      }
    }
  }
  clear(): void {
    this.values.fill(undefined);
    this.count = 0;
    this.nan = undefined;
  }
  private grow(): void {
    const keys = this.keys,
      values = this.values,
      size = keys.length * 2;
    this.keys = new Float64Array(size);
    this.values = new Array(size);
    this.mask = size - 1;
    this.shift--;
    this.count = 0;
    for (let i = 0; i < keys.length; i++) if (values[i] !== undefined) this.set(keys[i], values[i]!);
  }
}
