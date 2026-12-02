/**
 * Checkpoint seams: the world systems, level world services and level controller state a checkpoint snapshots and
 * restores, in one fixed order (the Mission captures and restores them).
 */
import type { SimWorld } from '../root/SimWorld';
import { cloneData } from '../../core/clone';
import { rebaseTicks, type TickFields } from '../../core/ticks';
import { levelIds, type SnapshotSeam } from '../level/level';

const headNames = ['outbreak', 'infected', 'props', 'destruction', 'chunks'] as const;
const tailNames = ['megaPursuit', 'mountedGun'] as const;
const outbreakTicks = { started: 'tick' } as const;
/** The world systems a checkpoint carries (infected: speed tiers and route queue; the outbreak layer is `world.npcs.civilians.outbreak`, its state snapshot()/load()). */
function resolve(world: SimWorld, name: (typeof headNames)[number] | (typeof tailNames)[number]): SnapshotSeam | undefined {
  if (name === 'destruction') return world.systems.destruction ?? undefined;
  if (name === 'chunks') return world.systems.chunks ?? undefined;
  if (name === 'megaPursuit') return world.systems.megaPursuit ?? undefined;
  if (name === 'mountedGun') return world.systems.mountedGun ?? undefined;
  if (name === 'props') return world.systems.props ?? undefined;
  if (name === 'infected') {
    // The route queue: requests of the discarded timeline are dropped.
    const ai = world.systems.infected;
    return ai ? { snapshot: () => ({}), restore: () => ai.paths.clear() } : undefined;
  }
  const o = world.systems.npcs?.civilians.outbreak;
  return o ? { snapshot: () => o.snapshot(), restore: s => o.load(s as ReturnType<typeof o.snapshot>), ticks: outbreakTicks } : undefined;
}
/** Every seam in checkpoint order: world systems, the level's world services (in level order), the level controller, then the pursuit and the minigun. */
export function checkpointSeams(world: SimWorld): [string, SnapshotSeam][] {
  const out: [string, SnapshotSeam][] = [];
  const add = (name: string, seam: SnapshotSeam | undefined) => {
    if (seam) out.push([name, seam]);
  };
  for (const name of headNames) add(name, resolve(world, name));
  for (const id of levelIds) for (const [name, seam] of Object.entries(world.levelServices[id]?.seams() ?? {})) add(name, seam);
  for (const [name, seam] of Object.entries(world.systems.missions?.controller?.seams?.() ?? {})) add(name, seam);
  for (const name of tailNames) add(name, resolve(world, name));
  return out;
}
export function captureSeams(world: SimWorld): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [name, seam] of checkpointSeams(world)) out[name] = cloneData(seam.snapshot());
  return out;
}
/** Restores every seam saved `delta` ticks ago (tick fields rebased first). Live save resume retains the Mega position;
 * checkpoint retries apply its respawn fairness gap. */
export function restoreSeams(world: SimWorld, saved: Record<string, unknown> | undefined, delta: number, respawn = true): void {
  for (const [name, seam] of checkpointSeams(world)) {
    if (!saved || !(name in saved)) continue;
    const snapshot = seam.migrate ? seam.migrate(structuredClone(saved[name])) : structuredClone(saved[name]);
    if (seam.ticks) rebaseTicks(snapshot, seam.ticks as TickFields<unknown>, delta);
    if (name === 'megaPursuit') {
      const ready = world.rules.mega.retainedCheckpoints.includes(world.systems.missions?.state.checkpoint ?? '');
      // A level restores the Mega's exact checkpoint alive/dead state. Other
      // pursuits keep their existing post-checkpoint kill persistence rule.
      world.systems.megaPursuit!.restore(snapshot, respawn && !ready, world.rules.mega.profile.killSurvivesRetry && (respawn || !ready));
    } else seam.restore(snapshot);
  }
}
