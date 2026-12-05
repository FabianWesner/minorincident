/**
 * Subtitle lines by stable line id (`'LN.name'`), read by the mission engine (dialogue actions), the level transition
 * card (`'<level>.briefing'`) and the graph schema. Level-specific lines are declared by each package
 * (`LevelPackage.dialogue`, src/levels/LN/dialogue.ts) and `registerLevels` copies them in here.
 */
// Shared confirmation reused at the opening and final delivery; retain the historical event ID.
// eslint-disable-next-line level/no-level-id-literal -- the established dialogue ID is emitted at both deliveries.
export const deliveryConfirmationId = 'L1.delivered';
export const dialogue: Record<string, string> = { [deliveryConfirmationId]: 'Delivered ✓' };
