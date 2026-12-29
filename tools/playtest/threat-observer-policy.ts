/** Serializable level-owned read-only browser observations. */
export type ThreatObserverFactory = (
  frameTiming: boolean,
  windows: Record<string, { steps: string[]; phases: string[] }>,
  options: { threat: boolean; hold?: boolean; holdPhases?: string[]; scream: boolean },
) => FrameRequestCallback | null;

export type ThreatSample = (ctx: {
  g: import('../../src/game/Game').Game;
  w: import('../../src/game/Game').Game['world'];
  m: NonNullable<import('../../src/game/Game').Game['world']['systems']['missions']>;
  p: import('../../src/sim/world/types').EntitySnapshot;
  api: NonNullable<Window['__SS__']>;
}) => object;
