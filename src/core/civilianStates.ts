/** Shared state groups for civilian targeting, movement and incapacitation. */
export const activeCivilianStates: ReadonlySet<string> = new Set(['calm', 'alarmed', 'flee']);
export const visibleCivilianStates: ReadonlySet<string> = new Set([...activeCivilianStates, 'hide']);
export const defensiveCivilianStates: ReadonlySet<string> = new Set([...visibleCivilianStates, 'annoyed']);
export const incapacitatedCivilianStates: ReadonlySet<string> = new Set(['grabbed', 'down', 'rising']);
