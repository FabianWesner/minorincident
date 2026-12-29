/** Shared rate value and floor verdict for native acceptance and threat views. */
export function evaluateRate(value: number | null | undefined, floor: number, ceiling = Infinity): { value: number | null; pass: boolean | undefined } {
  return value == null ? { value: null, pass: undefined } : { value, pass: value >= floor && value <= ceiling };
}
