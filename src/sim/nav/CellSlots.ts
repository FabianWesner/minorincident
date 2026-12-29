/** perf: cell -> position table of one PathSearch (non-negative integer cells), open addressing on typed arrays. */
export class CellSlots {
  private keys = new Int32Array(64); // cell + 1; 0 marks an empty slot
  private values = new Int32Array(64);
  private shift = 26; // 32 - log2(capacity)
  private size = 0;

  /** The position of `cell`, or -1. */
  get(cell: number): number {
    const keys = this.keys,
      key = cell + 1,
      mask = keys.length - 1;
    for (let i = Math.imul(key, 0x9e3779b1) >>> this.shift; ; i = (i + 1) & mask) {
      const found = keys[i];
      if (found === key) return this.values[i];
      if (found === 0) return -1;
    }
  }
  has(cell: number): boolean {
    return this.get(cell) >= 0;
  }
  set(cell: number, position: number): void {
    const keys = this.keys,
      key = cell + 1,
      mask = keys.length - 1;
    for (let i = Math.imul(key, 0x9e3779b1) >>> this.shift; ; i = (i + 1) & mask) {
      const found = keys[i];
      if (found === key || found === 0) {
        this.values[i] = position;
        if (found === 0) {
          keys[i] = key;
          if (++this.size * 2 > keys.length) this.grow();
        }
        return;
      }
    }
  }
  clear(): void {
    if (!this.size) return;
    this.keys.fill(0);
    this.size = 0;
  }
  private grow(): void {
    const keys = this.keys,
      values = this.values;
    this.keys = new Int32Array(keys.length * 2);
    this.values = new Int32Array(keys.length * 2);
    this.shift--;
    this.size = 0;
    for (let i = 0; i < keys.length; i++) if (keys[i]) this.set(keys[i] - 1, values[i]);
  }
}
