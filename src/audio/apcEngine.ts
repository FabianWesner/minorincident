/** L9 damage variants of the E16 licensed engine-low/high and sputter sprites.
 * One pair of persistent engine voices, plus one roughness voice; no new recording or fire cue. */
export const apcEngineStages = [
  { rate: 1, lowpass: 20000, roughness: 0, roughRate: 1 },
  { rate: 0.96, lowpass: 4800, roughness: 0.12, roughRate: 1.12 },
  { rate: 0.89, lowpass: 3100, roughness: 0.28, roughRate: 0.98 },
  { rate: 0.78, lowpass: 1900, roughness: 0.5, roughRate: 0.84 },
  { rate: 0.64, lowpass: 1100, roughness: 0.8, roughRate: 0.65 },
] as const;
export const apcDamageCaptions = [
  '',
  'Armor dented, engine straining',
  'Glass cracked, engine running rough',
  'Engine smoking, lights failing',
  'Barely functional: heavy smoke, engine sputtering',
] as const;
