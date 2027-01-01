/** When the lines of the gates may be said: each only while the gate it is about is in that state. */
import type { StoryLineRule } from '../../presentation/levelPresentation';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { L6State } from './state';

const gate = (still: (g: L6State['gates'][number]) => boolean) => (world: SimWorld) => !!world.systems.missions?.state.l6?.gates.some(still);

export const lineRules: Readonly<Record<string, StoryLineRule>> = {
  'l6-gate-wait': { waitsS: 1 },
  'l6-gate-blocked': { waitsS: 1 },
  'l6-gate-buckling': { urgent: true, waitsS: 3, holds: gate(g => !!g.buckling && !g.brokenAt) },
  'l6-gate-broken': { urgent: true, waitsS: 3 },
  'l6-survivors-safe': { waitsS: 2 },
};
