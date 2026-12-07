declare const sandboxMissionBrand: unique symbol;
/** A non-campaign scenario or mission identity. */
export type SandboxMissionId = string & { readonly [sandboxMissionBrand]: true };
const sandboxIds = new Set<string>();
/** Remember sandbox authorship so simulation boundaries can validate the erased string brand. */
export function sandboxMissionId(id: string): SandboxMissionId {
  sandboxIds.add(id);
  return id as SandboxMissionId;
}
export function isAuthoredSandboxId(id: unknown): id is SandboxMissionId {
  return typeof id === 'string' && sandboxIds.has(id);
}
