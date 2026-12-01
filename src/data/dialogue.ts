/**
 * Subtitle lines by stable line id (`'LN.name'`), read by the mission engine (dialogue actions), the level transition
 * card (`'<level>.briefing'`) and the graph schema. Every line belongs to a level: each package declares its lines
 * (`LevelPackage.dialogue`, src/levels/LN/dialogue.ts) and `registerLevels` copies them in here.
 */
export const dialogue: Record<string, string> = {};
