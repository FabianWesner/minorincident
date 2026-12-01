import type { Anchor, FailReason, MissionResult } from './types';
/**
 * Events of a level's own story beats. Each level package declares its events by augmenting this map
 * (`declare module '../../sim/missions/events' { interface LevelEventMap { L4: ... } }` in `src/levels/LN/events.ts`), so
 * the shared bus carries them without shared code naming them.
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface LevelEventMap {}

export type MissionEvent =
  | LevelEventMap[keyof LevelEventMap]
  | { tick: number; type: 'power.off'; group: string }
  | { tick: number; type: 'mission.briefing'; id: string; text: string }
  | {
      tick: number;
      type:
        | 'objective.started'
        | 'objective.completed'
        | 'checkpoint.set'
        | 'checkpoint.restored'
        | 'cinematic.started'
        | 'cinematic.completed'
        | 'progression.requested'
        | 'mission.spawned'
        | 'item.granted';
      id: string;
    }
  | { tick: number; type: 'mission.failed'; reason: FailReason }
  | { tick: number; type: 'dialogue.line'; id: string; text: string }
  | { tick: number; type: 'level.completed'; id: string; result: MissionResult }
  | { tick: number; type: 'escort.rescued'; id: number }
  | { tick: number; type: 'mission.signal'; name: string; actorId?: number }
  | { tick: number; type: 'migration.started'; id: string; to: Anchor }
  | { tick: number; type: 'world.tier-requested'; tier: number }
  | { tick: number; type: 'gate.changed'; id: string; open: boolean }
  /** E20 §5.2 allied fighter strike (firefighter melee, officer shot); the hit itself is an ordinary `combat.hit`. */
  | { tick: number; type: 'survivor.wait'; id: number }
  | { tick: number; type: 'hmg.burst'; sourceId: number }
  /** ally-combat-feel: a fighter's call-out (speech bubble and a voice bark). */
  | {
      tick: number;
      type: 'ally.callout';
      id: number;
      text: 'Reloading!' | "They're inside!" | 'Behind us!';
      position: { x: number; z: number };
    }
  | {
      tick: number;
      type: 'ally.attack';
      sourceId: number;
      targetId: number;
      role: 'firefighter' | 'officer' | 'soldier' | 'civilian' | 'heli' | 'tank';
      weapon?: 'hmg' | 'rifle' | 'pistol' | 'shotgun' | 'hunting-rifle' | 'door-gun';
      hit?: boolean;
      from?: { x: number; z: number };
      to?: { x: number; z: number };
    };
