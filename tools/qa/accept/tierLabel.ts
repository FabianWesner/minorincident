/**
 * Tier labels on acceptance receipts. LOW and HIGH run the same simulation (PO rule; tests/shared/tier-accessor.test.ts),
 * so qa:accept runs each native route and checkpoint probe once (low) and writes the high receipt as a relabelled copy
 * (`--tier-runs each` runs both). Checked on 12-07 receipts of all ten levels: a relabelled low receipt equals the
 * separately run high receipt except generatedAt and the state hashes, which include the campaign's quality setting.
 */
import type { Tier } from './probe';

const labelKeys = new Set(['tier', 'threatQuality', 'quality']);

/** A copy of `receipt` (measured at `from`) labelled `to`: tier-valued label fields and the level's receipt paths. */
export function relabelTier<T>(receipt: T, level: string, from: Tier, to: Tier): T & { derivedFrom: Tier } {
  const walk = (value: unknown, key?: string): unknown => {
    if (Array.isArray(value)) return value.map(item => walk(item));
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, walk(v, k)]));
    if (typeof value === 'string') {
      if (key && labelKeys.has(key) && value === from) return to;
      return value.replaceAll(`${level}-${from}-`, `${level}-${to}-`);
    }
    return value;
  };
  return { ...(walk(receipt) as T), derivedFrom: from };
}
