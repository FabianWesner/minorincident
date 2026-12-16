import type { EntitySnapshot } from '../../sim/world/types';
import { tickFields } from '../../core/ticks';
import { gateLeg } from './gateActorState';

interface BossDetails {
  scattered?: boolean;
  enraged?: boolean;
  displayHp?: number;
  ledgeThrow?: boolean;
  leaderEntered?: boolean;
  followUpThrow?: boolean;
  smashId?: string;
  scavengeId?: number;
  scavengeProgress?: { x: number; z: number; at: number };
  motionProgress?: { x: number; z: number; at: number };
  approachProgress?: { x: number; z: number; at: number };
  approach?: 'gorilla.roar' | 'gorilla.pound';
  pace?: { x: number; z: number };
  cover?: { x: number; z: number; until: number; hold?: number };
  coverAt?: number;
  hpMark?: { hp: number; at: number };
  retaliateAt?: number;
  mateLunge?: boolean;
  throwAt?: { id: number; x: number; z: number };
  shakeHits?: number;
  /** Monkey side hop after a hit (g-l8-uat): the point, its end tick and the earliest next hop. */
  hop?: { x: number; z: number; until: number };
  hopAt?: number;
  /** Gorilla follow-up slam after a pound (g-l8-uat). */
  combo?: boolean;
  /** PO 2026-12-16 (no beaming): a stray walks back to this point inside its enclosure instead of being relocated. */
  homeward?: { x: number; z: number; at: number };
}
export interface L8ArenaBoss {
  arena: string;
  slot: number;
  engaged: boolean;
  exposedUntil: number;
  readyAt: number;
  roof?: boolean;
  barrage?: number;
  /** `hopped`: this stalk already used its one unwedge hop (g-l8-lions). */
  hunt?: { x: number; z: number; until: number; flank: boolean; mate?: boolean; hopped?: boolean };
  traversal?: {
    start: number;
    from: { x: number; y: number; z: number };
    to: { x: number; y: number; z: number };
    roof: boolean;
    /** A flight (flamingo fly-home): its length in ticks and peak height, eased so the bird climbs before it travels.
     * Without it, the fixed 90-tick, 2 m linear arc of the monkey and gorilla climbs and vaults. */
    flight?: { ticks: number; height: number };
  };
}
const bossDetailKeys = [
  'scattered',
  'enraged',
  'displayHp',
  'ledgeThrow',
  'leaderEntered',
  'followUpThrow',
  'smashId',
  'scavengeId',
  'scavengeProgress',
  'motionProgress',
  'approachProgress',
  'approach',
  'pace',
  'cover',
  'coverAt',
  'hpMark',
  'retaliateAt',
  'mateLunge',
  'throwAt',
  'shakeHits',
  'hop',
  'hopAt',
  'combo',
  'homeward',
] as const;

declare module '../../sim/world/types' {
  interface LevelActorState {
    l8Arena?: { carrierTarget?: number; boss?: BossDetails; encounter?: L8ArenaBoss };
  }
}

export const l8ActorTicks = tickFields<import('../../sim/world/types').LevelActorState>({
  l8Arena: {
    obj: {
      boss: {
        obj: {
          scavengeProgress: { obj: { at: 'tick' } },
          motionProgress: { obj: { at: 'tick' } },
          approachProgress: { obj: { at: 'tick' } },
          cover: { obj: { until: 'tick' } },
          coverAt: 'tick',
          hpMark: { obj: { at: 'tick' } },
          retaliateAt: 'tick',
          hop: { obj: { until: 'tick' } },
          hopAt: 'tick',
          homeward: { obj: { at: 'tick' } },
        },
      },
      encounter: {
        obj: { hunt: { obj: { until: 'tick' } }, traversal: { obj: { start: 'tick' } }, exposedUntil: 'tick', readyAt: 'tick' },
      },
    },
  },
});

export function prepareActorRestore(entity: EntitySnapshot): void {
  gateLeg(entity);
  carrierTarget(entity);
  bossDetails(entity);
  arenaBoss(entity);
}

/** Upgrade the old infected component on first access, preserving the actor-owned record. */
export function arenaBoss(entity: EntitySnapshot | null | undefined): L8ArenaBoss | undefined {
  if (!entity) return undefined;
  const legacy = entity.infected as (NonNullable<EntitySnapshot['infected']> & { arenaBoss?: L8ArenaBoss }) | undefined;
  if (legacy?.arenaBoss) {
    bossDetails(entity);
    ((entity.levelActor ??= {}).l8Arena ??= {}).encounter = legacy.arenaBoss;
    delete legacy.arenaBoss;
  }
  return entity.levelActor?.l8Arena?.encounter;
}

export function setArenaBoss(entity: EntitySnapshot, boss: L8ArenaBoss): void {
  ((entity.levelActor ??= {}).l8Arena ??= {}).encounter = boss;
}

/** Read the encounter retreat state, upgrading older boss records on first use. */
export function bossScattered(entity: EntitySnapshot): boolean {
  return !!bossDetails(entity).scattered;
}

export function setBossScattered(entity: EntitySnapshot, scattered: boolean): void {
  editBossDetails(entity).scattered = scattered;
}

const emptyBossDetails: Readonly<BossDetails> = {};

/** Old snapshots kept these details inside the infected component. */
export function bossDetails(entity: EntitySnapshot): Readonly<BossDetails> {
  const legacy = (entity.infected as (NonNullable<EntitySnapshot['infected']> & { arenaBoss?: BossDetails }) | undefined)?.arenaBoss;
  if (legacy && bossDetailKeys.some(key => legacy[key] !== undefined)) {
    const details = ensureBossDetails(entity);
    for (const key of bossDetailKeys) {
      if (legacy[key] !== undefined) Object.assign(details, { [key]: legacy[key] });
      delete legacy[key];
    }
  }
  return entity.levelActor?.l8Arena?.boss ?? emptyBossDetails;
}

export function editBossDetails(entity: EntitySnapshot): BossDetails {
  bossDetails(entity);
  return ensureBossDetails(entity);
}

function ensureBossDetails(entity: EntitySnapshot): BossDetails {
  return (((entity.levelActor ??= {}).l8Arena ??= {}).boss ??= {});
}

/** Preserve carrier orders from saves made before the level actor component existed. */
export function carrierTarget(entity: EntitySnapshot | null | undefined): number | undefined {
  if (!entity) return undefined;
  const legacy = entity.infected as (NonNullable<EntitySnapshot['infected']> & { arenaCarrier?: number }) | undefined;
  if (legacy?.arenaCarrier !== undefined) {
    setCarrierTarget(entity, legacy.arenaCarrier);
    delete legacy.arenaCarrier;
  }
  return entity.levelActor?.l8Arena?.carrierTarget;
}

export function setCarrierTarget(entity: EntitySnapshot, id: number): void {
  ((entity.levelActor ??= {}).l8Arena ??= {}).carrierTarget = id;
}

export function clearCarrierTarget(entity: EntitySnapshot): void {
  carrierTarget(entity);
  if (!entity.levelActor?.l8Arena) return;
  delete entity.levelActor.l8Arena.carrierTarget;
  if (!Object.keys(entity.levelActor.l8Arena).length) delete entity.levelActor.l8Arena;
  if (!Object.keys(entity.levelActor).length) delete entity.levelActor;
}
