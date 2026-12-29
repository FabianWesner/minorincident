/** Owns this level's threat verdict evidence and exceptions. */
import { ordinaryVerdict, type VerdictPolicy } from '../verdictPolicy';
/** G-13 follower pace votes over seeds 1–3 (stages.ts), as on L5/L7. */
export const verdictPolicy: VerdictPolicy = { ...ordinaryVerdict, multiSeedPace: true };
