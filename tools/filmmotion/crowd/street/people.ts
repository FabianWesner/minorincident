// The game's list of who is drawn as a townsman, without those the film figures stand for.
import type { EntitySnapshot } from '../../../../src/sim/world/types';
import { crowdModelOf as own } from '../../../../src/render/npc/civilian/shared';
import { filmed } from './who';
export * from '../../../../src/render/npc/civilian/shared';
export const crowdModelOf = (e: EntitySnapshot) => (filmed(e) ? null : own(e));
