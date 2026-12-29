import { createThreatObserver } from './threatObserver';
/** Owns the level's session setup, audit sampling and report lifecycle. */
import { threatCapture } from './playtest';
import { ordinaryLifecyclePolicy, type LifecyclePolicy } from '../../../../playtest/lifecycle-policy';
export const lifecyclePolicy: LifecyclePolicy = {
  ...ordinaryLifecyclePolicy,
  settings() {
    return { ...ordinaryLifecyclePolicy.settings(), threatObservers: [createThreatObserver], markerAliases: { 'l3-route': 'l3-zone' } };
  },
  describe(eyes) {
    return { ...ordinaryLifecyclePolicy.describe(eyes), threatCapture: threatCapture(eyes) };
  },
};
