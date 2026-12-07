declare const sandboxMissionBrand: unique symbol;
/** A non-campaign scenario or mission identity. */
export type SandboxMissionId = string & { readonly [sandboxMissionBrand]: true };
export function sandboxMissionId(id: string): SandboxMissionId {
  if (/^L(?:[1-9]|10)$/.test(id)) throw new Error(`Campaign level is not a sandbox mission id: ${id}`);
  return id as SandboxMissionId;
}
