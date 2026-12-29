/** Common companion-trace observations; levels project their own mission state into this browser-safe shape. */
import type { SimWorld } from '../../src/sim/root/SimWorld';
export interface CompanionObservation {
  roster?: readonly { id: number; status: string }[];
  boarded?: readonly number[];
  alarm: { key: string; id: number; x: number; z: number; text: string; until: number; kind: 'wait' | 'attack' | 'lost' } | undefined;
  survivors: readonly { id: number; status: string }[] | undefined;
}
export type CompanionProbe = (world: SimWorld) => CompanionObservation | null;
export function ordinaryCompanion(): null {
  return null;
}
declare global {
  interface Window {
    __playtestCompanion(world: SimWorld): CompanionObservation;
  }
}
/** Installs serialized level-owned projections without importing level state into browser instrumentation. */
export function companionProbeInitScript(probes: readonly CompanionProbe[]): string {
  return `(() => {const readers=[${probes.map(read => read.toString()).join(',')}];window.__playtestCompanion = world => {const rows=readers.map(read=>read(world));return {roster:rows.map(row=>row?.roster).find(value=>value!=null),boarded:rows.map(row=>row?.boarded).find(value=>value!=null),alarm:rows.map(row=>row?.alarm).find(value=>value!=null),survivors:rows.map(row=>row?.survivors).find(value=>value!=null)};};})();`;
}
