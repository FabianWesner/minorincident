/** Owns the level's playtest setup, observations and artifact reporting at shared session boundaries. */
import { createSoftlock } from './softlock';
import { ordinaryLifecyclePolicy, type LifecyclePolicy } from '../../../../playtest/lifecycle-policy';
export const lifecyclePolicy: LifecyclePolicy = {
  ...ordinaryLifecyclePolicy,
  settings() {
    return { ...ordinaryLifecyclePolicy.settings(), softlocks: [createSoftlock] };
  },
};
