/**
 * The L1 aftermath record of the campaign save (`CampaignSave.world.L1`, src/sim/district/continuity.ts): captured when L1
 * completes (the package's `campaign.recordCompletion`) and validated with the save (`campaign.saveRecord`).
 */
import { heldByLaterSetPiece, MAX_BODIES, type TownAftermath } from '../../sim/district/continuity';
import type { CampaignSave } from '../../sim/progression/Campaign';
import type { SimWorld } from '../../sim/root/SimWorld';

declare module '../../sim/progression/Campaign' {
  interface CampaignWorldRecords {
    /** What this run's L1 left behind in the town. */
    L1?: TownAftermath;
  }
}

/** Rounded, and -0 folded to 0 so a JSON round trip of the save reproduces the record exactly. */
const r2 = (v: number) => Math.round(v * 100) / 100 + 0,
  r4 = (v: number) => Math.round(v * 1e4) / 1e4 + 0;
/**
 * The player-caused part of the L1 world at the moment L1 completes (src/sim/district/continuity.ts). Sim state only, in a
 * stable order and rounded, so the same run always stores the same record. Scripted canon is never stored: L2 always
 * applies it.
 */
export function captureL1Aftermath(world: SimWorld): TownAftermath {
  const props = (world.systems.props?.snapshot() ?? [])
    .filter(p => p.id.startsWith('D-GROVE/'))
    .map(p => ({ id: p.id, p: p.p.map(r4) as [number, number, number], q: p.q.map(r4) as [number, number, number, number] }));
  const toys = world.systems.toys?.carried() ?? { dumpsters: [], gatesClosed: [] };
  const bodies: TownAftermath['bodies'] = [];
  for (const e of [...world.entities.iterate()].sort((a, b) => a.id - b.id)) {
    if (bodies.length >= MAX_BODIES) break;
    if (!e.civilian?.panic || e.civilian.state !== 'finished' || e.infection || e.hidden || !e.appearance) continue;
    // The next level in the town clears its set pieces; record only bodies it can actually restore, before the body cap.
    if (heldByLaterSetPiece(e.transform)) continue;
    bodies.push({
      x: r2(e.transform.x),
      z: r2(e.transform.z),
      yaw: r2(e.transform.yaw),
      model: e.appearance.asset,
      tint: e.appearance.tint,
    });
  }
  const bike = world.systems.vehicles?.bicycle.entity?.transform;
  return {
    version: 1,
    props,
    dumpsters: toys.dumpsters,
    gatesClosed: toys.gatesClosed,
    bodies,
    bike: bike ? { x: r2(bike.x), z: r2(bike.z), yaw: r2(bike.yaw) } : null,
  };
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** Save-file validation of a stored aftermath (bounded sizes, known anchor names, finite numbers). */
function validAftermath(raw: unknown): raw is TownAftermath {
  if (!record(raw) || raw.version !== 1) return false;
  const { props, dumpsters, gatesClosed, bodies, bike } = raw;
  if (
    !Array.isArray(props) ||
    props.length > 400 ||
    !props.every(
      p =>
        record(p) &&
        typeof p.id === 'string' &&
        p.id.startsWith('D-GROVE/') &&
        Array.isArray(p.p) &&
        p.p.length === 3 &&
        p.p.every(finite) &&
        Array.isArray(p.q) &&
        p.q.length === 4 &&
        p.q.every(finite),
    )
  )
    return false;
  const names = (v: unknown, prefix: string) =>
    Array.isArray(v) &&
    v.length <= 16 &&
    v.every(n => typeof n === 'string' && new RegExp(`^${prefix}-\\d+$`).test(n)) &&
    new Set(v).size === v.length;
  if (!names(dumpsters, 'dumpster') || !names(gatesClosed, 'gate')) return false;
  if (
    !Array.isArray(bodies) ||
    bodies.length > MAX_BODIES ||
    !bodies.every(
      b =>
        record(b) &&
        finite(b.x) &&
        finite(b.z) &&
        finite(b.yaw) &&
        typeof b.model === 'string' &&
        /^npc\.[a-z0-9-]+$/.test(b.model) &&
        typeof b.tint === 'string' &&
        /^#[0-9a-fA-F]{6}$/.test(b.tint),
    )
  )
    return false;
  return bike === null || (record(bike) && finite(bike.x) && finite(bike.z) && finite(bike.yaw));
}

/** The stored aftermath, if any, is well formed. */
export const l1AftermathRecord = {
  valid: (save: CampaignSave): boolean => save.world?.L1 === undefined || validAftermath(save.world.L1),
};
