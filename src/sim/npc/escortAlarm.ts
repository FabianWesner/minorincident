import type { EntitySnapshot } from '../world/types';
import type { GameEvent } from '../world/types';

export interface EscortAlarmState {
  key: string;
  id: number;
  x: number;
  z: number;
  text: string;
  until: number;
  kind: 'wait' | 'attack' | 'lost';
}

/** Shared escort alarm timing and precedence. Levels provide their authored text and kinds. */
export function raiseEscortAlarm(
  current: EscortAlarmState | undefined,
  entity: EntitySnapshot,
  tick: number,
  level: string,
  kind: EscortAlarmState['kind'],
  text: string,
): { state: EscortAlarmState; event: GameEvent } | undefined {
  if (current && tick < current.until && (current.kind === 'lost' || current.kind === kind)) return;
  if (kind === 'wait' && current && tick < current.until) return;
  const state = {
    key: `${level}-${entity.id}-${tick}`,
    id: entity.id,
    x: entity.transform.x,
    z: entity.transform.z,
    text,
    until: tick + 300,
    kind,
  } satisfies EscortAlarmState;
  return {
    state,
    event: {
      type: 'follower.alarm',
      tick,
      id: entity.id,
      kind,
      position: { x: entity.transform.x, z: entity.transform.z },
    },
  };
}
