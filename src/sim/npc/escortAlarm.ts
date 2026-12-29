import type { EntitySnapshot } from '../world/types';
import type { GameEvent } from '../world/types';
import type { SimWorld } from '../root/SimWorld';

export interface EscortAlarmState {
  key: string;
  id: number;
  x: number;
  z: number;
  text: string;
  until: number;
  kind: 'wait' | 'attack' | 'lost';
}

export interface EscortAlarmRow { id: number; status: string }
export interface EscortAlarmRows {
  readonly survivors: readonly EscortAlarmRow[];
  alarm?: EscortAlarmState;
  setAlarm(state: EscortAlarmState): void;
}
export interface EscortAlarmTexts { wait: string; attack: string; lost: string }

/** Install the common attack/grab listeners and checkpointed alarm update for an escort roster. */
export function installEscortAlarm(
  world: SimWorld,
  rows: () => EscortAlarmRows | undefined,
  texts: EscortAlarmTexts,
): (entity: EntitySnapshot, kind: EscortAlarmState['kind']) => void {
  const alarm = (entity: EntitySnapshot, kind: EscortAlarmState['kind']) => {
    const roster = rows();
    if (!roster) return;
    const result = raiseEscortAlarm(roster.alarm, entity, world.tick, world.level?.id.toLowerCase() ?? 'escort', kind, texts[kind]);
    if (!result) return;
    roster.setAlarm(result.state);
    world.events.emit(result.event);
  };
  for (const type of ['infected.attack', 'civilian.grabbed'] as const)
    world.events.on(type, event => {
      if (event.type !== 'infected.attack' && event.type !== 'civilian.grabbed') return;
      const target = world.entities.get(event.targetId);
      const roster = rows();
      if (target && roster?.survivors.some(row => row.id === target.id && (row.status === 'following' || row.status === 'shelter')))
        alarm(target, 'attack');
    });
  return alarm;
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
