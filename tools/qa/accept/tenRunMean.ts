export interface TenRunValue {
  seed: number;
  valid: boolean;
  value: number | null;
}

export interface TenRunMean {
  mean: number | null;
  valid: number;
  pass: boolean | undefined;
}

/** Shared mean verdict for a ten-seed acceptance measurement. Invalid/incomplete runs never contribute. */
export function tenRunMean(rows: readonly TenRunValue[], target: number, direction: 'at-least' | 'at-most' = 'at-least', minimumValidRuns = 8): TenRunMean {
  const seeds = Array.from({ length: 10 }, (_, index) => index + 1);
  const values = seeds.flatMap(seed => {
    const matches = rows.filter(row => row.seed === seed);
    if (matches.length !== 1) return [];
    const row = matches[0];
    return row.valid && row.value !== null && Number.isFinite(row.value) ? [row.value] : [];
  });
  const mean = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  return {
    mean,
    valid: values.length,
    pass: values.length < minimumValidRuns ? undefined : direction === 'at-least' ? mean! >= target : mean! <= target,
  };
}
