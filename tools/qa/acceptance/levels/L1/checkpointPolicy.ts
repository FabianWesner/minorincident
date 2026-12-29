/** Owns the level's checkpoint preservation, deliberate dirtiness and receipt checks. */
import { ordinaryCheckpoint, type CheckpointPolicy } from '../checkpointPolicy';
export const checkpointPolicy: CheckpointPolicy = { ...ordinaryCheckpoint, preservesWorld: () => true };
