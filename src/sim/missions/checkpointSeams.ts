import type { SimWorld } from '../world/SimWorld';
import { cloneData } from '../../core/clone';
import { levelIds, type SnapshotSeam } from './level';
import { worldRules } from './levelRules';

/**
 * Optional interfaces of the L1 v2 systems that other lanes own (F: bicycle and toys, D: outbreak overlay).
 * The mission only needs them to snapshot/restore through checkpoints and to infect the technician in place;
 * every member is optional, so the mission runs with any of them missing (mocks in tests, absent before the merge).
 * Lanes attach their object to the world under these names (`world.bicycle`, `world.toys`, `world.outbreak`).
 */
interface OutbreakSeam extends SnapshotSeam {
  /** Turns a living civilian entity into an infected one in place (same entity id, model, tint, accessories). */
  infect?(entityId: number, options?: { tier?: 'frail' | 'average' | 'athletic'; instant?: boolean }): boolean;
}
interface L1Seams {
  bicycle?: SnapshotSeam;
  toys?: SnapshotSeam;
  outbreak?: OutbreakSeam;
}

const headNames = ['bicycle', 'toys', 'outbreak', 'props', 'destruction', 'chunks'] as const;
const tailNames = ['megaPursuit', 'mountedGun'] as const;
/** The real outbreak layer (lane D) is `world.npcs.civilians.outbreak`; its state is snapshot()/load(). */
function resolve(world: SimWorld, name: (typeof headNames)[number] | (typeof tailNames)[number]): SnapshotSeam | undefined {
  if (name === 'destruction') return world.destruction ?? undefined;
  if (name === 'chunks') return world.chunks ?? undefined;
  if (name === 'megaPursuit') return world.megaPursuit ?? undefined;
  if (name === 'mountedGun') return world.mountedGun ?? undefined;
  if (name === 'props') return world.props ?? undefined;
  if (name === 'outbreak') {
    const o = world.npcs?.civilians.outbreak;
    return o ? { snapshot: () => o.snapshot(), restore: s => o.load(s as ReturnType<typeof o.snapshot>) } : undefined;
  }
  // Real lane objects (e.g. world.toys) without snapshot() are persisted through entities; only duck-typed seams count here.
  const seam = l1Seams(world)[name as keyof L1Seams];
  return typeof seam?.snapshot === 'function' ? seam : undefined;
}
/** Every seam in checkpoint order: world systems, the level's world services (in level order), the level controller, then the pursuit and the minigun. */
function seams(world: SimWorld): [string, SnapshotSeam][] {
  const out: [string, SnapshotSeam][] = [];
  const add = (name: string, seam: SnapshotSeam | undefined) => {
    if (seam) out.push([name, seam]);
  };
  for (const name of headNames) add(name, resolve(world, name));
  for (const id of levelIds) for (const [name, seam] of Object.entries(world.levelServices[id]?.seams() ?? {})) add(name, seam);
  for (const [name, seam] of Object.entries(world.missions?.controller?.seams?.() ?? {})) add(name, seam);
  for (const name of tailNames) add(name, resolve(world, name));
  return out;
}
export function l1Seams(world: SimWorld): L1Seams {
  return world as unknown as L1Seams;
}
export function captureSeams(world: SimWorld): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [name, seam] of seams(world)) out[name] = cloneData(seam.snapshot());
  return out;
}
/** Live save resume retains the Mega position; checkpoint retries apply its respawn fairness gap. */
export function restoreSeams(world: SimWorld, saved: Record<string, unknown> | undefined, respawn = true): void {
  for (const [name, seam] of seams(world)) {
    if (!saved || !(name in saved)) continue;
    const snapshot = structuredClone(saved[name]);
    if (name === 'megaPursuit') {
      const ready = world.missions?.state.checkpoint === 'cure-disperse-ready';
      // L10 restores the Mega's exact checkpoint alive/dead state. Other
      // pursuits keep their existing post-checkpoint kill persistence rule.
      world.megaPursuit!.restore(snapshot, respawn && !ready, worldRules(world).respawn.megaKillPersistsAcrossRetry && (respawn || !ready));
    } else seam.restore(snapshot);
  }
}
