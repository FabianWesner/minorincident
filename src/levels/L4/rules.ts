/** Level 4 values for the shared systems (src/sim/missions/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/missions/levelRules';
import { l4, l4InfectedArchetypes } from './data';

export const level4Rules = levelRules({
  director: { lowTierCap: l4.war.caps.infected.low, characterCaps: l4.war.caps.characters, frameMarginM: 6 },
  world: { npcTableLevel: 4 },
  contact: { emergingSolid: true },
  props: { wireGroup: 'l4-wall', wireClimbers: l4InfectedArchetypes },
});
